import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as db from "@licita/db";
import { normalizarPncp } from "@licita/sources";
import { dono, limparBanco, pncp, poolApp, poolWorker } from "./fixtures";

// DADOS FICTÍCIOS.
const owner = dono(), app = poolApp(), worker = poolWorker(), senha = "senha-de-teste-1";
type Conta = { tenantId: string; userId: string; token: string };
const em = <T>(c: Conta, fn: Parameters<typeof db.comTenant<T>>[2]) => db.comTenant(app, c.tenantId, fn, c.userId);
const conta = async (nome: string) => { const c = (await db.cadastrar(app, { email: `${nome}@teste.invalid`, nome, senha, empresa: `Empresa ${nome}` }))!; await owner.query("select app.aplicar_assinatura($1,'premium','ativa',null)", [c.tenantId]); return c; };
const entra = async (quem: Conta, email: string, papel: "owner" | "admin" | "analista" | "leitor") => { const t = db.novoToken(); expect(await em(quem, (d) => db.criarConvite(d, email, papel === "owner" ? "admin" : papel, t.hash, true))).toBe("ok"); const c = await db.aceitarConvite(app, t.token, { senha, nome: "Pessoa Nova" }) as Conta; if (papel === "owner") await em(quem, (d) => db.mudarPapel(d, c.userId, "owner")); return c; };
const existe = async (tabela: "users" | "tenants", id: string) => (await owner.query(`select 1 from ${tabela} where id=$1`, [id])).rowCount === 1;
let licitacao: string;
beforeAll(async () => { await limparBanco(owner); await owner.query("truncate exclusions"); await db.ingerir(worker, normalizarPncp(pncp(1), "/x")); licitacao = (await owner.query("select id from opportunities")).rows[0].id; });
afterAll(() => Promise.all([owner.end(), app.end(), worker.end()]));

describe("LGPD", () => {
  it("exporta os dados sem segredos nem dados de outra empresa", async () => {
    const a = await conta("ana"), b = await conta("bia"), l = await entra(a, "leo@teste.invalid", "leitor");
    const card = (await em(a, (d) => db.criarCartao(d, { tenant_id: a.tenantId, user_id: a.userId }, licitacao))) as { id: string };
    await owner.query("insert into crm_comments (tenant_id, card_id, user_id, texto) values ($1,$2,$3,'segredo da ana')", [a.tenantId, card.id, a.userId]);
    const pessoa = JSON.stringify(await em(a, db.exportarPessoa)), empresa = JSON.stringify(await em(a, db.exportarEmpresa));
    expect(pessoa).toContain("ana@teste.invalid"); expect(pessoa).toContain("segredo da ana"); expect(empresa).toContain("segredo da ana"); expect(empresa).toContain("leo@teste.invalid");
    for (const x of [pessoa, empresa]) { expect(x).not.toMatch(/scrypt|senha_hash|token|codigo_hash/); expect(x).not.toContain("bia@"); }
    expect(await em(l, db.exportarEmpresa)).toBeNull(); expect(JSON.stringify(await em(l, db.exportarPessoa))).not.toContain("segredo da ana");
    // fixar a empresa alheia não basta: o banco confere a participação
    expect(await db.comTenant(app, a.tenantId, db.exportarEmpresa, b.userId)).toBeNull();
    expect(await db.comTenant(app, a.tenantId, db.excluirEmpresa, b.userId)).toBe("sem_permissao"); expect(await em(l, db.excluirEmpresa)).toBe("sem_permissao");
  });
  it("excluir a pessoa sozinha apaga a empresa, as sessões e libera o e-mail", async () => {
    const c = await conta("caio");
    expect(await db.senhaConfere(app, "caio@teste.invalid", "errada")).toBe(false); expect(await db.senhaConfere(app, "caio@teste.invalid", senha)).toBe(true);
    expect(await em(c, db.excluirPessoa)).toBe("ok");
    expect(await existe("users", c.userId)).toBe(false); expect(await existe("tenants", c.tenantId)).toBe(false); expect(await db.lerSessao(app, c.token)).toBeNull();
    expect((await owner.query("select tipo from exclusions where alvo = any($1) order by 1", [[c.userId, c.tenantId]])).rows.map((r) => r.tipo)).toEqual(["empresa", "pessoa"]);
    expect(await conta("caio")).toBeTruthy();
  });
  it("único dono com equipe precisa passar a função; o trabalho da equipe fica sem o nome", async () => {
    const d = await conta("davi"), e = await entra(d, "eva@teste.invalid", "analista");
    const card = (await em(d, (x) => db.criarCartao(x, { tenant_id: d.tenantId, user_id: d.userId }, licitacao))) as { id: string };
    await owner.query("insert into crm_comments (tenant_id, card_id, user_id, texto) values ($1,$2,$3,'fica')", [d.tenantId, card.id, d.userId]);
    expect(await em(d, db.excluirPessoa)).toBe("ultimo_dono"); expect(await existe("users", d.userId)).toBe(true);
    expect(await em(d, (x) => db.mudarPapel(x, e.userId, "owner"))).toBe("ok"); expect(await em(d, db.excluirPessoa)).toBe("ok");
    expect(await existe("tenants", d.tenantId)).toBe(true); expect((await owner.query("select user_id, texto from crm_comments where card_id=$1", [card.id])).rows).toEqual([{ user_id: null, texto: "fica" }]);
  });
  it("excluir a empresa preserva quem participa de outra", async () => {
    const f = await conta("fabi"), g = await conta("gil"), t = db.novoToken();
    await em(f, (d) => db.criarConvite(d, "gil@teste.invalid", "analista", t.hash, true)); await db.aceitarConvite(app, t.token, { senha });
    const h = await entra(f, "hugo@teste.invalid", "leitor");
    expect(await em(f, db.excluirEmpresa)).toBe("ok");
    expect([await existe("tenants", f.tenantId), await existe("users", f.userId), await existe("users", h.userId), await existe("users", g.userId), await existe("tenants", g.tenantId)]).toEqual([false, false, false, true, true]);
  });
  it("demonstração e administrador da plataforma não são excluídos", async () => {
    const i = await conta("ines"), j = await conta("joao");
    await owner.query("update tenants set is_demo=true where id=$1", [i.tenantId]); await owner.query("update users set admin_plataforma=true where id=$1", [j.userId]);
    expect(await em(i, db.excluirPessoa)).toBe("demonstracao"); expect(await em(i, db.excluirEmpresa)).toBe("demonstracao"); expect(await em(j, db.excluirPessoa)).toBe("sem_permissao");
  });
  it("credenciais vencidas são descartadas, só pelo worker", async () => {
    const k = await conta("kai"); await owner.query("update sessions set expira_em = now() - interval '1 day' where tenant_id=$1", [k.tenantId]);
    expect(await db.limparVencidos(worker)).toBe(1); await expect(db.limparVencidos(app)).rejects.toThrow(/permission denied/);
    await expect(app.query("select app.apagar_empresa($1)", [k.tenantId])).rejects.toThrow(/permission denied/); await expect(app.query("select * from exclusions")).rejects.toThrow(/permission denied/);
  });
});
