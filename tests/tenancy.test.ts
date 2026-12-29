import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { filtrosSchema } from "@licita/core";
import { auditar, buscarOportunidades, cadastrar, comTenant, detalharOportunidade, entrar, ingerir, lerPerfil, lerSessao, painel, recalcular, sair, salvarPerfil } from "@licita/db";
import { normalizarPncp } from "@licita/sources";
import { perfilSchema } from "@licita/core";
import { dono, limparBanco, pncp, poolApp, poolWorker } from "./fixtures";

const owner = dono(), app = poolApp(), worker = poolWorker();
let a: { tenantId: string; userId: string; token: string }, b: typeof a;
const abertas = filtrosSchema.parse({});
beforeAll(async () => {
  await limparBanco(owner);
  a = (await cadastrar(app, { email: "a@teste.invalid", nome: "Ana", senha: "senha-de-teste-1", empresa: "Empresa A" }))!;
  b = (await cadastrar(app, { email: "b@teste.invalid", nome: "Bia", senha: "senha-de-teste-2", empresa: "Empresa B" }))!;
  for (let i = 1; i <= 3; i++) await ingerir(worker, normalizarPncp(pncp(i), "/x"));
  const demo = normalizarPncp(pncp(99, { numeroControlePNCP: "DEMO-99" }), "demo");
  await ingerir(worker, { ...demo, fonte: "DEMO" });
  await comTenant(app, a.tenantId, (db) => salvarPerfil(db, a.tenantId, 1, perfilSchema.parse({ servicos: ["transporte de cargas"], estados: ["SP"] })));
  await recalcular(worker);
});
afterAll(() => Promise.all([owner.end(), app.end(), worker.end()]));

describe("isolamento entre empresas (RLS no banco)", () => {
  it("sem tenant, a web não enxerga nada", async () => {
    for (const t of ["tenants", "memberships", "company_profiles", "opportunity_matches", "audit_logs", "opportunities", "opportunity_changes", "collection_runs"])
      expect((await app.query(`select * from ${t}`)).rows, t).toEqual([]);
  });
  it("empresa só vê os próprios registros, mesmo consultando sem filtro", async () => {
    await comTenant(app, a.tenantId, async (db) => {
      for (const t of ["company_profiles", "memberships", "opportunity_matches"]) {
        const ids = new Set((await db.query(`select tenant_id from ${t}`)).rows.map((r) => r.tenant_id));
        expect([...ids], t).toEqual([a.tenantId]);
      }
    });
  });
  it("não altera perfil nem grava auditoria de outra empresa", async () => {
    await comTenant(app, a.tenantId, async (db) => expect(await salvarPerfil(db, b.tenantId, 1, perfilSchema.parse({}))).toBeNull());
    await expect(comTenant(app, a.tenantId, (db) => auditar(db, b.tenantId, null, "x"))).rejects.toThrow(/row-level security/);
    expect((await comTenant(app, b.tenantId, (db) => lerPerfil(db, b.tenantId))).versao).toBe(1);
  });
  it("o tenant não vaza entre transações na mesma conexão", async () => {
    await comTenant(app, a.tenantId, (db) => db.query("select 1"));
    for (let i = 0; i < 5; i++) expect((await app.query("select * from company_profiles")).rows).toEqual([]);
  });
  it("web não lê senhas, sessões nem payloads, e não promove conta ou altera licitação", async () => {
    for (const q of ["select * from users", "select * from sessions", "select payload from opportunity_sources", "update tenants set plano='premium'", "update opportunities set objeto='x'", "delete from audit_logs", "update memberships set papel='owner'"])
      await expect(app.query(q), q).rejects.toThrow(/permission denied/);
  });
  it("worker não lê usuários, sessões nem auditoria", async () => {
    for (const t of ["users", "sessions", "audit_logs", "memberships"]) await expect(worker.query(`select * from ${t}`), t).rejects.toThrow(/permission denied/);
  });
  it("dados fictícios e reais nunca aparecem juntos", async () => {
    const real = await comTenant(app, a.tenantId, (db) => buscarOportunidades(db, abertas, true));
    expect(real.total).toBe(3);
    expect(real.itens.every((i) => !i.is_demo)).toBe(true);
    await owner.query("update tenants set is_demo=true where id=$1", [b.tenantId]);
    const demo = await comTenant(app, b.tenantId, (db) => buscarOportunidades(db, abertas, true));
    expect(demo.itens.map((i) => i.is_demo)).toEqual([true]);
    await owner.query("update tenants set is_demo=false where id=$1", [b.tenantId]);
    await expect(owner.query("update opportunities set is_demo=false where primary_source='DEMO'")).rejects.toThrow(/check constraint/);
  });
});

describe("autenticação", () => {
  it("entra, lê sessão e sai; senha errada e e-mail desconhecido falham igual", async () => {
    const s = (await entrar(app, "A@teste.invalid", "senha-de-teste-1")) as { token: string };
    expect(await lerSessao(app, s.token)).toMatchObject({ papel: "owner", empresa: "Empresa A", tenant_id: a.tenantId });
    await sair(app, s.token);
    expect(await lerSessao(app, s.token)).toBeNull();
    expect(await entrar(app, "a@teste.invalid", "errada")).toBeNull();
    expect(await entrar(app, "ninguem@teste.invalid", "errada")).toBeNull();
  });
  it("e-mail repetido é recusado; token e senha ficam só em hash; sessão expira", async () => {
    expect(await cadastrar(app, { email: "A@TESTE.invalid", nome: "x", senha: "senha-de-teste-9", empresa: "x" })).toBeNull();
    const guardado = JSON.stringify((await owner.query("select encode(token_hash,'escape') t from sessions")).rows) + JSON.stringify((await owner.query("select senha_hash from users")).rows);
    expect(guardado).not.toContain(a.token);
    expect(guardado).not.toContain("senha-de-teste");
    await owner.query("update sessions set expira_em=now()-interval '1 second' where user_id=$1", [b.userId]);
    expect(await lerSessao(app, b.token)).toBeNull();
  });
});

describe("consultas", () => {
  const buscar = (f: object) => comTenant(app, a.tenantId, (db) => buscarOportunidades(db, filtrosSchema.parse(f), true));
  it("aplica filtros e busca sem acento", async () => {
    expect((await buscar({ q: "rodoviario cargas" })).total).toBe(3);
    expect((await buscar({ q: "merenda" })).total).toBe(0);
    expect((await buscar({ uf: "RJ" })).total).toBe(0);
    expect((await buscar({ regiao: "Sudeste", municipio: "campinas", orgao: "FICTICIA", modalidade: "6", valorMin: "1", valorMax: "200000", srp: "false", scoreMin: "60", encerraAte: "2099-01-01" })).total).toBe(3);
    expect((await buscar({ municipio: "%" })).total).toBe(0);
    expect((await buscar({ q: "'); drop table opportunities;--" })).total).toBe(0);
    expect((await buscar({ porPagina: "2", pagina: "2" })).itens).toHaveLength(1);
  });
  it("detalhe traz proveniência e explicação; plano sem score não recebe score", async () => {
    const id = (await buscar({})).itens[0]!.id;
    const d = await comTenant(app, a.tenantId, (db) => detalharOportunidade(db, id, true));
    expect(d.fontes[0]).toMatchObject({ source: "PNCP", endpoint: "/x" });
    expect(d.detalhes.criterios).toHaveLength(6);
    expect((await comTenant(app, a.tenantId, (db) => detalharOportunidade(db, id, false))).score).toBeNull();
  });
  it("painel soma apenas o que a empresa pode ver", async () => {
    const p = await comTenant(app, a.tenantId, (db) => painel(db, true));
    expect(p.kpis).toMatchObject({ abertas: 3, compativeis: 3, valor_total: 300000 });
    expect(p.evolucao).toHaveLength(30);
    expect(p.evolucao.at(-1)!.total).toBe(3);
  });
  it("perfil salvo por outra pessoa no meio tempo é recusado", async () => {
    expect(await comTenant(app, a.tenantId, (db) => salvarPerfil(db, a.tenantId, 1, perfilSchema.parse({})))).toBeNull();
  });
});
