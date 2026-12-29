// Auditoria da API no ar: sessão, origem, isolamento, administração, limites e cabeçalhos. Requer a web de produção no ar.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
const base = process.env.APP_ORIGIN ?? "http://localhost:3000", ok = (t) => console.log("ok  ", t), raiz = path.resolve("apps/web/src/app/api"), id = crypto.randomUUID();
const chamar = (m, r, { cookie, origin = base, body, headers } = {}) => fetch(`${base}/api/v1/${r}`, { method: m, redirect: "manual", headers: { ...(origin && { origin }), ...(cookie && { cookie }), ...(body && { "content-type": "application/json" }), ...headers }, body: body && (typeof body === "string" ? body : JSON.stringify(body)) });
const st = async (...a) => (await chamar(...a)).status, senha = "senha-bem-longa-1";
const conta = async (n) => { const email = `seg-${n}-${Date.now()}@teste.invalid`, r = await chamar("POST", "auth/cadastro", { body: { nome: "Teste", empresa: `Empresa ${n}`, email, senha, termos: true } }); assert.equal(r.status, 201); const c = r.headers.get("set-cookie"); return { email, bruto: c, cookie: c.split(";")[0] }; };

const PUBLICAS = /^(auth\/(?!reenviar)|convite|saude|alertas\/cancelar|webhooks\/)/; let n = 0;
for (const f of readdirSync(raiz, { recursive: true, encoding: "utf8" }).filter((x) => x.endsWith("route.ts"))) {
  const rota = f.replace(/^v1\/|\/route\.ts$/g, "").replace(/\[id\]/g, id); if (PUBLICAS.test(rota)) continue;
  for (const [, m] of readFileSync(path.join(raiz, f), "utf8").matchAll(/export const (GET|POST|PUT|PATCH|DELETE)/g)) { assert.equal(await st(m, rota, { body: m === "GET" ? undefined : {} }), 401, `${m} ${rota}`); n++; }
}
ok(`${n} operações recusam quem não tem sessão`);

const a = await conta("a"), b = await conta("b");
assert.match(a.bruto, /HttpOnly/i); assert.match(a.bruto, /SameSite=lax/i); if (base.startsWith("https")) assert.match(a.bruto, /Secure/i); ok("cookie de sessão protegido");
for (const origin of ["https://golpe.invalid", null, `${base}.golpe.invalid`]) assert.equal(await st("PUT", "alertas/preferencias", { ...a, origin, body: {} }), 403); ok("recusa pedido vindo de outro site ou sem origem");
for (const cookie of ["licita_sessao=falso", "licita_sessao=", `licita_sessao=${"x".repeat(3000)}`]) assert.equal(await st("GET", "painel", { cookie }), 401); ok("recusa sessão inventada");

const lista = await (await chamar("GET", "oportunidades", a)).json(), op = (lista.itens ?? lista.oportunidades ?? lista.dados)[0]; assert.ok(op, "sem licitação para testar");
const criado = await chamar("POST", "crm", { ...a, body: { oportunidade: op.id, opportunity_id: op.id, oportunidadeId: op.id } }), cartao = (await criado.json()).id; assert.ok(cartao, `cartão não criado: ${criado.status}`);
for (const [m, r, body] of [["GET", `crm/${cartao}`], ["PATCH", `crm/${cartao}`, { etapa: "analise" }], ["PATCH", `crm/${cartao}`, { etapa: "em_analise" }], ["DELETE", `crm/${cartao}`], ["POST", `crm/${cartao}/comentarios`, { texto: "invasão" }], ["POST", `crm/${cartao}/tarefas`, { titulo: "invasão" }]]) { const s = await st(m, r, { ...b, body }); assert.ok([404, 422].includes(s), `${m} ${r}: ${s}`); }
assert.equal(await st("GET", `crm/${cartao}`, b), 404); assert.equal(await st("DELETE", `crm/${cartao}`, b), 404); assert.equal(await st("GET", `crm/${cartao}`, a), 200);
assert.ok(!(await (await chamar("GET", "crm", b)).text()).includes(cartao)); ok("empresa B não lê, altera nem apaga cartão da empresa A");
for (const [m, r, body] of [["GET", "admin/email"], ["DELETE", "admin/email", { email: "x@y.z" }], ["PUT", `admin/empresas/${id}`, { plano: "premium", status: "ativa", ate: null }], ["PUT", "admin/planos/pro", { preco: 0, usuarios: 1, analises: 1, cartoes: null }]]) assert.equal(await st(m, r, { ...a, body }), 404, `${m} ${r}`); ok("administração não existe para cliente comum, nem para dono de empresa");

for (const q of ["'; drop table users; --", "%' or 1=1 --", "\\", "<script>", "\u0000"]) { const s = await st("GET", `oportunidades?q=${encodeURIComponent(q)}`, a); assert.ok([200, 400, 422].includes(s), `busca ${JSON.stringify(q)}: ${s}`); }
assert.equal(await st("PUT", "perfil", { ...a, body: "{" }), 400); assert.equal(await st("PUT", "perfil", { ...a, body: JSON.stringify({ x: "x".repeat(200_000) }) }), 413); for (const x of ["../../etc/passwd", "..%2f..%2fetc%2fpasswd", id]) assert.equal(await st("GET", `documentos/${encodeURIComponent(x)}`, a), 404); ok("busca, corpo inválido ou gigante e caminho de arquivo tratados sem erro interno");

const h = (await fetch(`${base}/entrar`)).headers; for (const [k, v] of [["x-frame-options", /DENY/], ["x-content-type-options", /nosniff/], ["content-security-policy", /frame-ancestors 'none'.*object-src 'none'/], ["strict-transport-security", /max-age=31536000/], ["referrer-policy", /strict-origin/]]) assert.match(h.get(k) ?? "", v, k); assert.equal(h.get("x-powered-by"), null); ok("cabeçalhos de segurança presentes");
for (const w of ["resend", "whatsapp"]) assert.ok([401, 404].includes(await st("POST", `webhooks/${w}`, { origin: null, body: {} }))); assert.equal(await st("POST", "alertas/cancelar?t=1", { origin: null }), 404); ok("webhooks e descadastro recusam chamada sem prova");
const [x, y] = await Promise.all([a.email, `nada-${Date.now()}@teste.invalid`].map(async (email) => { const r = await chamar("POST", "auth/recuperar", { body: { email } }); return `${r.status}${await r.text()}`; })); assert.equal(x, y); ok("recuperação de senha não revela quem tem conta");

assert.equal(await st("POST", "auth/sair", a), 200); assert.equal(await st("GET", "painel", a), 401); ok("sair encerra a sessão no servidor");
const tentativas = []; for (let i = 0; i < 12; i++) tentativas.push(await st("POST", "auth/entrar", { body: { email: b.email, senha: "errada" } })); assert.equal(tentativas[0], 401); assert.equal(tentativas.at(-1), 429); assert.equal(await st("POST", "auth/entrar", { body: { email: b.email, senha } }), 429); ok("tentativas de senha limitadas por conta");
const c = await conta("c"), rajada = await Promise.all(Array.from({ length: 140 }, () => st("GET", "plano", c))); assert.ok(rajada.includes(429)); assert.ok(!rajada.some((s) => s >= 500)); ok("API limitada por pessoa");
for (const q of [b, c]) assert.ok([200, 429].includes(await st("DELETE", "conta", { ...q, body: { tipo: "pessoa", senha } })));
