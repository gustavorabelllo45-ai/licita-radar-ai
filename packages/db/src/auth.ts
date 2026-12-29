import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Pool } from "./pool";

const N = 2 ** 16, R = 8, P = 1;
const derivar = (senha: string, sal: Buffer, n = N) => new Promise<Buffer>((ok, erro) =>
  scrypt(senha.normalize("NFKC"), sal, 32, { N: n, r: R, p: P, maxmem: 256 * n * R }, (e, k) => (e ? erro(e) : ok(k))));

export async function gerarHash(senha: string) {
  const sal = randomBytes(16);
  return `scrypt$${N}$${sal.toString("base64")}$${(await derivar(senha, sal)).toString("base64")}`;
}
export async function conferirSenha(senha: string, guardado: string) {
  const [, n, sal, chave] = guardado.split("$");
  const esperado = Buffer.from(chave!, "base64");
  return timingSafeEqual(await derivar(senha, Buffer.from(sal!, "base64"), Number(n)), esperado);
}
const hashToken = (t: string) => createHash("sha256").update(t).digest();
let falso: Promise<string> | undefined;

export interface Sessao {
  user_id: string; tenant_id: string; papel: "owner" | "admin" | "analista" | "leitor"; nome: string; email: string;
  empresa: string; plano: string; is_demo: boolean; limites: { score: boolean; usuarios: number; analises_mes?: number };
}
export const DIAS_SESSAO = 14;

async function abrirSessao(pool: Pool, userId: string, tenantId: string) {
  const token = randomBytes(32).toString("base64url");
  await pool.query("select app.auth_create_session($1,$2,$3,$4)", [hashToken(token), userId, tenantId, DIAS_SESSAO]);
  return { token, userId, tenantId };
}
/** null se o e-mail já existir. */
export async function cadastrar(pool: Pool, d: { email: string; nome: string; senha: string; empresa: string }) {
  const h = await gerarHash(d.senha);
  try {
    const r = (await pool.query("select * from app.auth_signup($1,$2,$3,$4)", [d.email, d.nome, h, d.empresa])).rows[0];
    return abrirSessao(pool, r.user_id, r.tenant_id);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return null;
    throw e;
  }
}
export async function entrar(pool: Pool, email: string, senha: string) {
  const u = (await pool.query("select * from app.auth_user($1)", [email])).rows[0];
  // confere um hash mesmo sem usuário, para o tempo de resposta não revelar quais e-mails existem
  const ok = await conferirSenha(senha, u?.senha_hash ?? (await (falso ??= gerarHash("inexistente"))));
  return u && ok ? abrirSessao(pool, u.user_id, u.tenant_id) : null;
}
export const lerSessao = async (pool: Pool, token: string): Promise<Sessao | null> =>
  (await pool.query("select * from app.auth_session($1)", [hashToken(token)])).rows[0] ?? null;
export const sair = (pool: Pool, token: string) => pool.query("select app.auth_logout($1)", [hashToken(token)]);
