import { Queue, Worker, type Job } from "bullmq";
import { pedidosAbertos, recalcular } from "@licita/db";
import { Redis } from "ioredis";
import { alvos, coletar, detalhar, type Alvo } from "./collect";
import { analisar, lerPendentes } from "./documentos";
import { ctx, env } from "./config";

const u = new URL(env.REDIS_URL);
const connection = { host: u.hostname, port: Number(u.port || 6379), username: u.username || undefined, password: decodeURIComponent(u.password) || undefined, tls: u.protocol === "rediss:" ? {} : undefined, maxRetriesPerRequest: null };
const padrao = { removeOnComplete: 500, removeOnFail: 1000 };
const coleta = new Queue("coleta", { connection, defaultJobOptions: padrao });
const scores = new Queue("scores", { connection, defaultJobOptions: padrao });
const documentos = new Queue("documentos", { connection, defaultJobOptions: padrao });
const analises = new Queue("analises", { connection, defaultJobOptions: { ...padrao, attempts: 3, backoff: { type: "exponential", delay: 60_000 } } });
const redis = new Redis(connection);
redis.on("error", () => {});
const pedir = (oportunidade: string) => analises.add("analisar", { oportunidade }, { deduplication: { id: oportunidade } });
// a web só oferece a análise enquanto houver worker com IA configurada
const sinalizar = () => ctx.ia ? redis.set("licita:ia", env.IA_MODELO, "EX", 300).catch(() => {}) : redis.del("licita:ia").catch(() => {});
await sinalizar();
const batimento = setInterval(sinalizar, 60_000);

await coleta.upsertJobScheduler("agendar", { pattern: env.COLLECT_CRON, tz: "America/Sao_Paulo" }, { name: "agendar" });
await coleta.upsertJobScheduler("detalhar", { every: 15 * 60_000 }, { name: "detalhar" });
// o critério de prazo muda com o tempo, então os scores são refeitos todo dia
await scores.upsertJobScheduler("diario", { pattern: "10 4 * * *", tz: "America/Sao_Paulo" }, { name: "recalcular", data: {} });
await documentos.upsertJobScheduler("ler", { every: 10 * 60_000 }, { name: "ler" });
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
  // a última tentativa encerra o pedido com aviso ao cliente e devolve a cota
  new Worker("analises", (job: Job<{ oportunidade: string }>) => analisar(ctx, job.data.oportunidade, job.attemptsMade + 1 >= (job.opts.attempts ?? 1)), { connection, concurrency: 3, lockDuration: 120_000 }),
  new Worker("scores", (job: Job<{ tenantId?: string }>) => recalcular(ctx.pool, job.data), { connection, concurrency: 2 }),
];
for (const w of trabalhos) {
  w.on("failed", (job, e) => ctx.log.error({ fila: w.name, job: job?.name, dados: job?.data, erro: e.message }, "tarefa falhou"));
  w.on("error", (e) => ctx.log.error({ fila: w.name, erro: e.message }, "erro na fila"));
}
ctx.log.info({ cron: env.COLLECT_CRON, ufs: env.COLLECT_UFS.length ? env.COLLECT_UFS : "todas", ia: ctx.ia ? env.IA_MODELO : "desativada: defina IA_API_KEY" }, "worker iniciado");

for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, async () => {
  clearInterval(batimento);
  await Promise.all(trabalhos.map((w) => w.close()));
  await Promise.all([coleta, scores, documentos, analises].map((q) => q.close()));
  redis.disconnect();
  await ctx.pool.end();
  process.exit(0);
});
