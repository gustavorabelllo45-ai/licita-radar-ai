import { Queue, Worker, type Job } from "bullmq";
import { encerrarTestes, limparVencidos, pedidosAbertos, recalcular } from "@licita/db";
import { Redis } from "ioredis";
import { alvos, coletar, detalhar, type Alvo } from "./collect";
import { avisarFontesParadas, enviarMensagem, varrerAlertas } from "./alertas";
import { analisar, lerPendentes } from "./documentos";
import { coletarContratos, coletarResultados } from "./mercado";
import { ctx, env } from "./config";

const u = new URL(env.REDIS_URL);
const connection = { host: u.hostname, port: Number(u.port || 6379), username: u.username || undefined, password: decodeURIComponent(u.password) || undefined, tls: u.protocol === "rediss:" ? {} : undefined, maxRetriesPerRequest: null };
const padrao = { removeOnComplete: 500, removeOnFail: 1000 };
const coleta = new Queue("coleta", { connection, defaultJobOptions: padrao });
const scores = new Queue("scores", { connection, defaultJobOptions: padrao });
const documentos = new Queue("documentos", { connection, defaultJobOptions: padrao });
const analises = new Queue("analises", { connection, defaultJobOptions: { ...padrao, attempts: 3, backoff: { type: "exponential", delay: 60_000 } } });
const alertas = new Queue("alertas", { connection, defaultJobOptions: padrao });
const mercado = new Queue("mercado", { connection, defaultJobOptions: padrao });
const redis = new Redis(connection);
redis.on("error", () => {});
const pedir = (oportunidade: string) => analises.add("analisar", { oportunidade }, { deduplication: { id: oportunidade } });
// a web só oferece análise por IA e canais de envio enquanto houver worker com eles configurados
const sinalizar = () => Promise.all([["licita:ia", ctx.ia], ["licita:email", ctx.email], ["licita:whatsapp", ctx.whatsapp]].map(([k, ativo]) =>
  (ativo ? redis.set(k as string, "1", "EX", 300) : redis.del(k as string)).catch(() => {})));
await sinalizar();
const batimento = setInterval(sinalizar, 60_000);

await coleta.upsertJobScheduler("agendar", { pattern: env.COLLECT_CRON, tz: "America/Sao_Paulo" }, { name: "agendar" });
await coleta.upsertJobScheduler("detalhar", { every: 15 * 60_000 }, { name: "detalhar" });
// o critério de prazo muda com o tempo, então os scores são refeitos todo dia
await scores.upsertJobScheduler("diario", { pattern: "10 4 * * *", tz: "America/Sao_Paulo" }, { name: "recalcular", data: {} });
await documentos.upsertJobScheduler("ler", { every: 10 * 60_000 }, { name: "ler" });
if (env.CONTRATOS_DIAS) await mercado.upsertJobScheduler("ciclo", { every: 20 * 60_000 }, { name: "ciclo" });
else await mercado.removeJobScheduler("ciclo");
await alertas.upsertJobScheduler("varrer", { every: 5 * 60_000 }, { name: "varrer" });
await scores.upsertJobScheduler("testes", { every: 60 * 60_000 }, { name: "testes" });
await scores.upsertJobScheduler("limpeza", { pattern: "40 3 * * *", tz: "America/Sao_Paulo" }, { name: "limpeza" });
await alertas.upsertJobScheduler("fontes", { every: 60 * 60_000 }, { name: "fontes" });
await coleta.add("agendar", {}, { deduplication: { id: "agendar-inicial" } });

const trabalhos = [
  // concorrência baixa por respeito às fontes; cada cliente também espaça as chamadas
  new Worker("coleta", async (job: Job) => {
    if (job.name === "agendar") {
      for (const a of await alvos(ctx.pool, env.COLLECT_MODALIDADES, env.COLLECT_UFS))
        await coleta.add("coletar", a, { deduplication: { id: Object.values(a).join("|") }, attempts: 3, backoff: { type: "exponential", delay: 60_000 } });
    } else if (job.name === "coletar") return coletar(ctx, job.data as Alvo, env.COLLECT_LOOKBACK_DAYS);
    else if (job.name === "detalhar") return detalhar(ctx);
  }, { connection, concurrency: 2, lockDuration: 120_000 }),
  new Worker("documentos", async () => {
    const r = await lerPendentes(ctx);
    if (ctx.ia) for (const id of new Set([...r.reanalisar, ...await pedidosAbertos(ctx.pool)])) await pedir(id);
    return r;
  }, { connection, concurrency: 1, lockDuration: 120_000 }),
  // ciclos curtos: a carga inicial avança aos poucos sem atrasar a coleta de licitações
  new Worker("mercado", async () => { try { await coletarContratos(ctx, env.CONTRATOS_DIAS, 5); } finally { await coletarResultados(ctx, 40); } }, { connection, concurrency: 1, lockDuration: 120_000 }),
  // a última tentativa encerra o pedido com aviso ao cliente e devolve a cota
  new Worker("analises", (job: Job<{ oportunidade: string }>) => analisar(ctx, job.data.oportunidade, job.attemptsMade + 1 >= (job.opts.attempts ?? 1)), { connection, concurrency: 3, lockDuration: 120_000 }),
  new Worker("alertas", (job: Job) => job.name === "fontes"
    ? avisarFontesParadas(ctx, env.FONTE_PARADA_HORAS, env.OPERADOR_EMAIL, async (fonte) => (await redis.set(`licita:parada:${fonte}`, "1", "EX", 43_200, "NX")) === "OK")
    : varrerAlertas(ctx), { connection, concurrency: 1, lockDuration: 120_000 }),
  // códigos e links de acesso, pedidos pela web: não esperam a varredura
  new Worker("mensagens", (job: Job) => enviarMensagem(ctx, job.data, job.attemptsMade + 1 >= (job.opts.attempts ?? 1)), { connection, concurrency: 5 }),
  new Worker("scores", async (job: Job<{ tenantId?: string }>) => {
    if (job.name === "limpeza") return limparVencidos(ctx.pool);
    if (job.name !== "testes") return recalcular(ctx.pool, job.data);
    const n = await encerrarTestes(ctx.pool);
    if (n) ctx.log.info({ empresas: n }, "períodos de teste encerrados");
    return n;
  }, { connection, concurrency: 2 }),
];
for (const w of trabalhos) {
  w.on("failed", (job, e) => ctx.log.error({ fila: w.name, job: job?.name, dados: w.name === "mensagens" ? undefined : job?.data, erro: e.message }, "tarefa falhou"));
  w.on("error", (e) => ctx.log.error({ fila: w.name, erro: e.message }, "erro na fila"));
}
ctx.log.info({ cron: env.COLLECT_CRON, ufs: env.COLLECT_UFS.length ? env.COLLECT_UFS : "todas", ia: ctx.ia ? env.IA_MODELO : "desativada: defina IA_API_KEY", email: !!ctx.email, whatsapp: !!ctx.whatsapp }, "worker iniciado");

for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, async () => {
  clearInterval(batimento);
  await Promise.all(trabalhos.map((w) => w.close()));
  await Promise.all([coleta, scores, documentos, analises, alertas, mercado].map((q) => q.close()));
  redis.disconnect();
  await ctx.pool.end();
  process.exit(0);
});
