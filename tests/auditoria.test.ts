import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as db from "@licita/db";
import { normalizarPncp } from "@licita/sources";
import { dono, limparBanco, pncp, poolApp, poolWorker } from "./fixtures";

// Auditoria permanente: varre o banco e o código inteiros, então tabela, função ou rota nova também é conferida.
const owner = dono(), app = poolApp(), worker = poolWorker();
const nomes = async (sql: string) => (await owner.query(sql)).rows.map((r) => r.n as string);
afterAll(() => Promise.all([owner.end(), app.end(), worker.end()]));

describe("banco", () => {
  it("RLS ligado em todas as tabelas e papéis sem poder de ignorá-lo", async () => {
    expect(await nomes("select relname n from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p') and not relrowsecurity")).toEqual([]);
    expect(await nomes("select rolname n from pg_roles where rolname in ('licita_app','licita_worker') and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb)")).toEqual([]);
    expect(await nomes("select relname n from pg_class c join pg_roles r on r.oid=c.relowner where relnamespace='public'::regnamespace and rolname in ('licita_app','licita_worker')")).toEqual([]);
    // visão roda com os direitos do dono e contornaria o RLS
    expect(await nomes("select relname n from pg_class where relnamespace='public'::regnamespace and relkind in ('v','m')")).toEqual([]);
  });
  it("funções privilegiadas fixam search_path e nenhuma é aberta a todos", async () => {
    expect(await nomes("select proname n from pg_proc where pronamespace='app'::regnamespace and prosecdef and not coalesce(array_to_string(proconfig,','),'') like '%search_path=%'")).toEqual([]);
    expect(await nomes("select proname n from pg_proc p where pronamespace='app'::regnamespace and (proacl is null or exists (select 1 from aclexplode(proacl) where grantee=0))")).toEqual([]);
  });
  it("segredos fora do alcance direto da web e do worker", async () => {
    for (const t of ["users", "sessions", "auth_tokens", "consents", "daily_access", "email_events", "email_blocks", "exclusions", "schema_migrations"])
      for (const p of [app, worker]) await expect(p.query(`select * from ${t}`), t).rejects.toThrow(/permission denied/);
    await expect(app.query("select token_cancelamento from notification_preferences")).rejects.toThrow(/permission denied/); await expect(app.query("select codigo_hash from user_whatsapp")).rejects.toThrow(/permission denied/);
    for (const p of [app, worker]) await expect(p.query("create table public.x (i int)")).rejects.toThrow(/permission denied/);
  });
});

describe("isolamento entre empresas, em todas as tabelas de cliente", () => {
  type C = { tenantId: string; userId: string }; let a: C, b: C, tabelas: string[], cartao: string, id: string;
  const em = <T>(c: C, fn: Parameters<typeof db.comTenant<T>>[2]) => db.comTenant(app, c.tenantId, fn, c.userId);
  beforeAll(async () => {
    await limparBanco(owner);
    id = (await db.ingerir(worker, normalizarPncp(pncp(1), "/x"))).id;
    [a, b] = await Promise.all(["a", "b"].map(async (n) => (await db.cadastrar(app, { email: `${n}@aud.invalid`, nome: n, senha: "senha-de-teste-1", empresa: `Empresa ${n}` }))!)) as unknown as [C, C];
    for (const c of [a, b]) {
      await owner.query("select app.aplicar_assinatura($1,'premium','ativa',null)", [c.tenantId]);
      const k = (await em(c, (d) => db.criarCartao(d, { tenant_id: c.tenantId, user_id: c.userId }, id))) as { id: string }; if (c === a) cartao = k.id;
      const v = [c.tenantId, c.userId], q = (s: string, x: unknown[]) => owner.query(s, x);
      await q("insert into crm_comments (tenant_id, card_id, user_id, texto) values ($1,$3,$2,'x')", [...v, k.id]); await q("insert into crm_tasks (tenant_id, card_id, responsavel_id, titulo) values ($1,$3,$2,'x')", [...v, k.id]);
      await q("insert into audit_logs (tenant_id, user_id, acao) values ($1,$2,'x')", v); await q("insert into plan_requests (tenant_id, user_id, plano) values ($1,$2,'pro')", v);
      await q("insert into invites (tenant_id, email, papel, token_hash, expira_em, criado_por, por_email) values ($1,'c@aud.invalid','leitor',sha256(convert_to($3,'UTF8')),now()+interval '1 day',$2,true)", [...v, c.userId]);
      await q("insert into user_whatsapp (tenant_id, user_id, telefone, texto_versao) values ($1,$2,'5511999999999','v')", v); await q("insert into deliveries (tenant_id, user_id, canal, chave, resumo, quantidade) values ($1,$2,'email','x',true,1)", v);
      await q("insert into notifications (tenant_id, user_id, opportunity_id, tipo, chave) values ($1,$2,$3,'nova','x')", [...v, id]); await q("insert into analysis_requests (tenant_id, user_id, opportunity_id) values ($1,$2,$3)", [...v, id]);
    }
    await db.recalcular(worker, { ids: [id] });
    tabelas = await nomes("select c.relname n from pg_class c join pg_attribute t on t.attrelid=c.oid and t.attname='tenant_id' where c.relnamespace='public'::regnamespace and c.relkind='r' and has_any_column_privilege('licita_app', c.oid, 'select') order by 1");
  });
  it("cada tabela legível pela web tem dados das duas empresas e mostra só os da própria", async () => {
    expect(tabelas.length).toBeGreaterThanOrEqual(15);
    for (const t of tabelas) {
      expect((await owner.query(`select count(distinct tenant_id) n from ${t}`)).rows[0].n, `${t}: faltam dados para o teste valer`).toBe(2);
      for (const c of [a, b]) { const r = (await em(c, (d) => d.query(`select tenant_id from ${t}`))).rows; expect(r.length, t).toBeGreaterThan(0); expect(r.every((x) => x.tenant_id === c.tenantId), t).toBe(true); }
      expect((await app.query(`select tenant_id from ${t}`)).rowCount, `${t} sem empresa fixada`).toBe(0);
    }
    expect((await em(a, (d) => d.query("select id from tenants"))).rows).toEqual([{ id: a.tenantId }]);
  });
  it("gravar, alterar ou apagar dado de outra empresa não tem efeito", async () => {
    const antes = (await owner.query("select etapa from crm_cards where id=$1", [cartao])).rows;
    for (const t of tabelas) for (const [priv, sql] of [["update", `update ${t} set tenant_id=tenant_id where tenant_id=$1`], ["delete", `delete from ${t} where tenant_id=$1`]] as const)
      if ((await owner.query(`select has_table_privilege('licita_app','${t}','${priv}') r`)).rows[0].r) expect((await em(b, (d) => d.query(sql, [a.tenantId]))).rowCount, `${priv} ${t}`).toBe(0);
    expect((await em(b, (d) => d.query("update crm_cards set etapa='descartada' where id=$1", [cartao]))).rowCount).toBe(0);
    await expect(em(b, (d) => d.query("insert into audit_logs (tenant_id, user_id, acao) values ($1,$2,'falso')", [a.tenantId, b.userId]))).rejects.toThrow(/row-level security/);
    await expect(em(b, (d) => d.query("insert into crm_comments (tenant_id, card_id, user_id, texto) values ($1,$2,$3,'x')", [b.tenantId, cartao, b.userId]))).rejects.toThrow();
    expect((await owner.query("select etapa from crm_cards where id=$1", [cartao])).rows).toEqual(antes);
  });
});

describe("código", () => {
  const raiz = path.resolve("apps/web/src/app/api"), rotas = readdirSync(raiz, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("route.ts")).map((f) => [f, readFileSync(path.join(raiz, f), "utf8")] as const);
  // sem sessão de propósito; as três últimas têm segredo ou assinatura próprios
  const PUBLICAS = ["auth/cadastro", "auth/confirmar-email", "auth/entrar", "auth/recuperar", "auth/redefinir", "auth/sair", "convite", "saude", "alertas/cancelar", "webhooks/resend", "webhooks/whatsapp"];
  it("toda rota exige sessão, salvo as públicas conhecidas; administração exige administrador", () => {
    const abertas = rotas.filter(([, s]) => [...s.matchAll(/export (?:const|async function) (?:GET|POST|PUT|PATCH|DELETE)[^\n]*/g)].some((m) => !/rotaPrivada\(|rotaAdmin\(/.test(m[0]))).map(([f]) => f.replace(/^v1\/|\/route\.ts$/g, ""));
    expect(abertas.sort()).toEqual([...PUBLICAS].sort());
    for (const [f, s] of rotas) if (f.startsWith("v1/admin")) expect(s, f).not.toMatch(/rotaPrivada\(/);
  });
  it("o navegador não recebe variável de ambiente nem acesso ao banco", () => {
    const src = path.resolve("apps/web/src");
    for (const f of readdirSync(src, { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x))) { const s = readFileSync(path.join(src, f), "utf8"); expect(s, f).not.toMatch(/NEXT_PUBLIC_/); if (/^["']use client["']/.test(s)) { expect(s, f).not.toMatch(/process\.env/); expect(s, f).not.toMatch(/import (?!type)[^\n]*(@licita\/db|lib\/server)/); } }
  });
  it("toda variável usada está no .env.example e chega ao container certo", () => {
    const exemplo = readFileSync(".env.example", "utf8"), compose = readFileSync("docker-compose.yml", "utf8"), bloco = (de: string, ate: string) => compose.slice(compose.indexOf(de), compose.indexOf(ate));
    const usa = (pasta: string) => new Set(readdirSync(pasta, { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x)).flatMap((x) => [...readFileSync(path.join(pasta, x), "utf8").matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1]!)));
    const worker = [...readFileSync("apps/worker/src/config.ts", "utf8").matchAll(/\b([A-Z][A-Z_]{4,}): (?:z\.|opcional|lista)/g)].map((m) => m[1]!), web = [...usa("apps/web/src")];
    const IMAGEM = ["NODE_ENV", "ARQUIVOS_DIR"], TESTE = ["IA_BASE_URL"];
    for (const v of [...worker, ...web]) if (![...IMAGEM, ...TESTE].includes(v)) expect(exemplo, v).toMatch(new RegExp(`^${v}=`, "m"));
    for (const v of worker) if (![...IMAGEM, ...TESTE].includes(v)) expect(bloco("x-worker", "services:"), `worker: ${v}`).toContain(` ${v}:`);
    for (const v of web) if (!IMAGEM.includes(v)) expect(bloco("  web:", "volumes: { db"), `web: ${v}`).toContain(` ${v}:`);
    expect(bloco("x-worker", "services:")).not.toMatch(/OWNER_URL|DB_APP_PASSWORD/); expect(bloco("  web:", "volumes: { db")).not.toMatch(/OWNER_URL|DB_WORKER_PASSWORD|SMTP_URL|IA_API_KEY|WHATSAPP_TOKEN/);
  });
});
