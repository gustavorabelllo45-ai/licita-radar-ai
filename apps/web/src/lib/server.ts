import "server-only";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { comTenant, criarPool, criarToken, DIAS_SESSAO, lerSessao, type ResultadoEquipe, type Sessao } from "@licita/db";
import { z } from "zod";

function criar() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida");
  const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: 1, enableOfflineQueue: true, commandTimeout: 2000 });
  redis.on("error", (e: Error) => console.error(JSON.stringify({ level: "error", msg: "redis", erro: e.message })));
  const u = new URL(process.env.REDIS_URL ?? "redis://localhost:6379");
  const scores = new Queue("scores", { connection: { host: u.hostname, port: Number(u.port || 6379), username: u.username || undefined, password: decodeURIComponent(u.password) || undefined, tls: u.protocol === "rediss:" ? {} : undefined, enableOfflineQueue: false } });
  scores.on("error", () => {});
  const analises = new Queue("analises", { connection: scores.opts.connection, defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 60_000 }, removeOnComplete: 500, removeOnFail: 1000 } });
  analises.on("error", () => {});
  // guardam códigos e links de acesso: somem do Redis assim que processadas
  const mensagens = new Queue("mensagens", { connection: scores.opts.connection, defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 20_000 }, removeOnComplete: true, removeOnFail: true } });
  mensagens.on("error", () => {});
  return { pool: criarPool(url), redis, scores, analises, mensagens };
}
const g = globalThis as { __licita?: ReturnType<typeof criar> };
export const infra = () => (g.__licita ??= criar());

export const COOKIE = "licita_sessao";
export async function gravarCookie(token: string) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: (process.env.APP_ORIGIN ?? "").startsWith("https:"), sameSite: "lax", path: "/", maxAge: DIAS_SESSAO * 86400 });
}
export const sessao = cache(async (): Promise<Sessao | null> => {
  const t = (await cookies()).get(COOKIE)?.value;
  return t ? lerSessao(infra().pool, t) : null;
});
export async function exigirSessao() { return (await sessao()) ?? redirect("/entrar"); }
export const comSessao = <T>(s: Sessao, fn: Parameters<typeof comTenant<T>>[2]) => comTenant(infra().pool, s.tenant_id, fn, s.user_id);

export class ErroApi extends Error { constructor(readonly status: number, message: string, readonly campos?: Record<string, string>) { super(message); } }

/** Janela fixa por minuto. Se o Redis cair, deixa passar e registra: indisponibilidade não pode bloquear clientes. */
export async function limitar(chave: string, max: number, segundos = 60) {
  const k = `rl:${chave}:${Math.floor(Date.now() / (segundos * 1000))}`;
  try {
    const r = await infra().redis.multi().incr(k).expire(k, segundos).exec();
    if (Number(r?.[0]?.[1]) > max) throw new ErroApi(429, "Muitas tentativas. Aguarde um pouco e tente de novo.");
  } catch (e) {
    if (e instanceof ErroApi) throw e;
    console.error(JSON.stringify({ level: "error", msg: "rate limit indisponível", erro: (e as Error).message }));
  }
}
/** O worker renova este sinal enquanto tiver IA configurada; a web nunca recebe a chave. */
export const iaAtiva = async () => (await infra().redis.exists("licita:ia").catch(() => 0)) === 1;
export async function canaisAtivos() {
  const [email, whatsapp] = await infra().redis.mget("licita:email", "licita:whatsapp").catch(() => [null, null]);
  return { email: !!email, whatsapp: !!whatsapp };
}
/** Cria e envia o link depois da resposta, para o tempo não revelar se o e-mail tem conta. */
export const enviarLink = (email: string, tipo: "senha" | "email") => after(async () => {
  try {
    if (!(await canaisAtivos()).email) return console.error(JSON.stringify({ level: "error", msg: "link de acesso não enviado: e-mail não configurado", tipo }));
    const t = await criarToken(infra().pool, email, tipo);
    if (t) await infra().mensagens.add("link", { tipo, para: t.email, nome: t.nome, token: t.token });
  } catch (e) { console.error(JSON.stringify({ level: "error", msg: "link de acesso não enviado", tipo, erro: (e as Error).message })); }
});
export async function ip() {
  // X-Forwarded-For é forjável; só vale o trecho escrito pelos proxies confiáveis
  const n = Number(process.env.TRUSTED_PROXIES ?? 0);
  return (n > 0 && (await headers()).get("x-forwarded-for")?.split(",").at(-n)?.trim()) || "direto";
}

type Ctx = { params: Promise<Record<string, string>> };
/** Envolve as rotas: origem (CSRF), erros padronizados e log sem dados sensíveis. */
export const rota = (fn: (req: Request, params: Record<string, string>) => Promise<Response>) => async (req: Request, ctx: Ctx) => {
  try {
    if (req.method !== "GET") {
      const origem = req.headers.get("origin");
      if (origem !== (process.env.APP_ORIGIN ?? "http://localhost:3000")) throw new ErroApi(403, "Origem não permitida.");
    }
    return await fn(req, await ctx.params);
  } catch (e) {
    if (e instanceof ErroApi) return Response.json({ erro: e.message, campos: e.campos }, { status: e.status });
    if (e instanceof z.ZodError) return Response.json({ erro: "Revise os campos destacados.", campos: Object.fromEntries(e.issues.map((i) => [i.path.join("."), i.message])) }, { status: 422 });
    // caractere nulo não existe em texto do Postgres: é entrada inválida, não falha nossa
    if (["22021", "22P05"].includes((e as { code?: string }).code ?? "")) return Response.json({ erro: "O texto enviado tem caracteres inválidos." }, { status: 400 });
    const id = crypto.randomUUID();
    console.error(JSON.stringify({ level: "error", id, rota: new URL(req.url).pathname, erro: (e as Error).stack }));
    return Response.json({ erro: "Erro interno. Tente novamente.", id }, { status: 500 });
  }
};
/** Rota que exige sessão, com limite por usuário. */
export const rotaPrivada = (fn: (s: Sessao, req: Request, params: Record<string, string>) => Promise<Response>) => rota(async (req, params) => {
  const s = await sessao();
  if (!s) throw new ErroApi(401, "Entre para continuar.");
  await limitar(`api:${s.user_id}`, 120);
  return fn(s, req, params);
});
export async function corpo(req: Request, max = 100_000): Promise<unknown> {
  const t = await req.text();
  if (t.length > max) throw new ErroApi(413, "Conteúdo grande demais.");
  try { return JSON.parse(t); } catch { throw new ErroApi(400, "JSON inválido."); }
}
export const gestor = (s: Sessao) => s.papel === "owner" || s.papel === "admin";
export const LIMITE_CRM = "Seu plano chegou ao limite de licitações ativas no CRM. Encerre uma delas ou mude de plano.";
export function podeEditar(s: Sessao) { if (s.papel === "leitor") throw new ErroApi(403, "Seu usuário só pode consultar. Peça acesso de analista ao administrador."); }
export const idValido = (id: string | undefined, msg: string) => { if (!z.uuid().safeParse(id).success) throw new ErroApi(404, msg); return id!; };
/** Cartão de outra empresa ou responsável fora da equipe: o banco recusa a referência. */
export const erroDeReferencia = <T>(p: Promise<T>) => p.catch((e: { code?: string }) => { throw e.code === "23503" ? new ErroApi(404, "Cartão ou responsável não encontrado.") : e; });
const EQUIPE: Record<Exclude<ResultadoEquipe, "ok">, [number, string]> = {
  sem_permissao: [403, "Seu usuário não pode fazer esta alteração na equipe."], demonstracao: [403, "A conta de demonstração não convida pessoas."], membro: [409, "Esta pessoa já faz parte da equipe."],
  limite: [403, "Seu plano não tem mais vagas de usuário."], inexistente: [404, "Pessoa não encontrada."], ultimo_dono: [409, "A conta precisa de ao menos um dono. Passe a função a outra pessoa antes."],
};
export function conferirEquipe(r: ResultadoEquipe) { if (r !== "ok") throw new ErroApi(...EQUIPE[r]); }
/** 404 em vez de 403 para não revelar que a área existe. O banco confere de novo. */
export const rotaAdmin = (fn: Parameters<typeof rotaPrivada>[0]) => rotaPrivada((s, req, p) => { if (!s.admin) throw new ErroApi(404, "Não encontrado."); return fn(s, req, p); });
