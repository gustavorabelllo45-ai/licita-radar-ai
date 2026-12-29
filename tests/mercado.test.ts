import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pino from "pino";
import { lerControle, linkControle, mercadoSchema, perfilSchema, termosDoObjeto } from "@licita/core";
import * as db from "@licita/db";
import { normalizarContrato, PncpClient } from "@licita/sources";
import { coletarContratos, coletarResultados, diasPendentes } from "../apps/worker/src/mercado";
import { csv } from "../apps/web/src/lib/csv";
import { contrato, dono, emDias, limparBanco, pagina, poolApp, poolWorker, rapido, servidor } from "./fixtures";

// DADOS FICTÍCIOS.
const owner = dono(), app = poolApp(), worker = poolWorker(), log = pino({ level: "silent" });
type Conta = { tenantId: string; userId: string };
const em = <T>(c: Conta, fn: Parameters<typeof db.comTenant<T>>[2]) => db.comTenant(app, c.tenantId, fn, c.userId);
const conta = async (email: string, plano: string) => { const c = (await db.cadastrar(app, { email, nome: "Teste", senha: "senha-de-teste-1", empresa: email }))!; await owner.query("select app.aplicar_assinatura($1,$2,'ativa',null)", [c.tenantId, plano]); return c as Conta; };
const gravar = (...l: Record<string, unknown>[]) => db.gravarContratos(worker, l.map((x) => normalizarContrato(x)!));
let premium: Conta, pro: Conta, demo: Conta;

beforeAll(async () => {
  await limparBanco(owner);
  [premium, pro, demo] = [await conta("m1@teste.invalid", "premium"), await conta("m2@teste.invalid", "pro"), await conta("m3@teste.invalid", "premium")];
  await owner.query("update tenants set is_demo=true where id=$1", [demo.tenantId]);
  await owner.query("update company_profiles set dados=$2 where tenant_id=$1", [premium.tenantId, perfilSchema.parse({ servicos: ["Transporte de cargas"], termosExcluidos: ["escolar"] })]);
});
afterAll(() => Promise.all([owner.end(), app.end(), worker.end()]));

describe("leitura da fonte", () => {
  it("contrato: valor, datas e vínculo com a compra", () => {
    expect(normalizarContrato(contrato(7))).toMatchObject({ valor: 7000, fornecedorNi: "11222333000181", compraControle: "00000000000191-1-000007/2026", uf: "SP" });
    expect(normalizarContrato(contrato(7, { valorGlobal: 0, valorInicial: 0 }))!.valor).toBeNull();
    expect(normalizarContrato(contrato(7, { receita: true }))).toBeNull(); expect(() => normalizarContrato(contrato(7, { objetoContrato: "" }))).toThrow();
  });
  it("pessoa física entra sem nome nem documento", () => {
    for (const x of [{ tipoPessoa: "PF", niFornecedor: "12345678909" }, { tipoPessoa: "PJ", niFornecedor: "123.456.789-09" }]) { const c = JSON.stringify(normalizarContrato(contrato(1, { ...x, nomeRazaoSocialFornecedor: "FULANO FICTÍCIO" }))); expect(c).not.toMatch(/FULANO|123/); expect(c).toContain("Pessoa física"); }
    for (const n of ["MARIA FICTÍCIA 12345678909", "MARIA FICTÍCIA - 123.456.789-09"]) expect(normalizarContrato(contrato(1, { nomeRazaoSocialFornecedor: n }))!.fornecedorNome).toBe("MARIA FICTÍCIA");
  });
  it("número de controle só vira link quando é válido", () => {
    expect(linkControle("00000000000191-1-000094/2026")).toBe("https://pncp.gov.br/app/editais/00000000000191/2026/94"); expect(linkControle("00000000000191-2-000003/2026")).toBe("https://pncp.gov.br/app/contratos/00000000000191/2026/3");
    for (const x of ["DEMO-1", null, "javascript:alert(1)", "00000000000191-1-1/2026/../x"]) expect(lerControle(x)).toBeNull();
    expect(mercadoSchema.parse({ orgao: "00.000.000/0001-91", q: "" })).toMatchObject({ orgao: "00000000000191", meses: 12, pagina: 1 }); expect(mercadoSchema.safeParse({ orgao: "x" }).success).toBe(false);
  });
});

describe("coleta", () => {
  it("retoma da página em que falhou, não duplica e não refaz dia completo", async () => {
    const todos = Array.from({ length: 1200 }, (_, i) => contrato(i + 1)); let cair = true;
    const s = await servidor((u) => u.searchParams.get("pagina") === "3" && cair ? { status: 400, body: {} } : { body: pagina(todos, u) });
    const ctx = { pool: worker, log, pncp: new PncpClient({ baseUrl: s.baseUrl, ...rapido }) };
    try {
      await expect(coletarContratos(ctx, 1, 5)).rejects.toThrow("HTTP 400"); expect((await owner.query("select count(*) n from contracts")).rows[0].n).toBe(1000);
      cair = false; s.chamadas.length = 0; expect(await coletarContratos(ctx, 1, 5)).toBe(1); expect(s.chamadas.map((u) => u.searchParams.get("pagina"))).toEqual(["3"]);
      expect((await owner.query("select count(*) n from contracts")).rows[0].n).toBe(1200); expect(await coletarContratos(ctx, 1, 5)).toBe(0);
      expect((await owner.query("select recebidos, completo_em is not null ok from contract_days")).rows).toEqual([{ recebidos: 1200, ok: true }]);
    } finally { await s.fechar(); await owner.query("truncate contracts, contract_days"); }
  });
  it("dia corrente fica de fora e atualizações vêm antes do histórico", async () => {
    await owner.query("insert into contract_days (stream, dia, completo_em) values ('publicacao','2026-06-05',now())");
    expect((await diasPendentes(worker, "2026-06-10", 6, 20)).map((d) => `${d.stream[0]}${d.dia.slice(8)}`)).toEqual(["a09", "a08", "a07", "p09", "p08", "p07", "p06", "p04"]);
    await owner.query("truncate contract_days");
  });
  it("só atualiza com versão mais nova da fonte", async () => {
    expect(await gravar(contrato(1))).toEqual({ novos: 1, alterados: 0 }); expect(await gravar(contrato(1, { valorGlobal: 5 }))).toEqual({ novos: 0, alterados: 0 });
    expect(await gravar(contrato(1, { valorGlobal: 5555, dataAtualizacaoGlobal: emDias(0) }))).toEqual({ novos: 0, alterados: 1 }); expect((await owner.query("select valor from contracts")).rows).toEqual([{ valor: 5555 }]);
    await owner.query("truncate contracts");
  });
  it("resultados: só compras do perfil de clientes Premium; cancelado e valor zero ficam fora", async () => {
    await owner.query("update company_profiles set dados=$2 where tenant_id=$1", [pro.tenantId, perfilSchema.parse({ servicos: ["merenda"] })]);
    await gravar(contrato(1), contrato(2, { objetoContrato: "Merenda" }));
    const r = (n: number, x = {}) => ({ sequencialResultado: n, tipoPessoa: "PJ", niFornecedor: "11222333000181", nomeRazaoSocialFornecedor: "FICTÍCIA", quantidadeHomologada: 10, valorUnitarioHomologado: 8, dataResultado: "2026-05-05", dataCancelamento: null, ...x });
    const s = await servidor((u) => ({ body: u.pathname.endsWith("/itens") ? [1, 2].map((i) => ({ numeroItem: i, descricao: `Transporte de cargas por km ${i}`, unidadeMedida: "km", quantidade: 10, valorUnitarioEstimado: 10, temResultado: i === 1 })) : [r(1), r(2, { dataCancelamento: "2026-05-06" }), r(3, { valorUnitarioHomologado: 0 })] }));
    const ctx = { pool: worker, log, pncp: new PncpClient({ baseUrl: s.baseUrl, ...rapido }) };
    try { expect(await coletarResultados(ctx, 10)).toEqual({ compras: 1, itens: 1, falhas: 0 }); expect(await coletarResultados(ctx, 10)).toEqual({ compras: 0, itens: 0, falhas: 0 }); expect(s.chamadas.map((u) => u.pathname)).toEqual(["/api/pncp/v1/orgaos/00000000000191/compras/2026/1/itens", "/api/pncp/v1/orgaos/00000000000191/compras/2026/1/itens/1/resultados"]); } finally { await s.fechar(); }
    const p = await em(premium, (d) => db.lerPrecos(d, ["transporte cargas"], null)); await owner.query("insert into awards select compra_controle, item, 9, is_demo, orgao_cnpj, orgao_nome, uf, municipio, descricao, tipo, unidade, quantidade, valor_estimado, valor_homologado, null, $1 from awards", ["Outro vencedor"]); expect((await em(premium, (d) => db.lerPrecos(d, ["transporte"], null))).itens).toEqual([expect.objectContaining({ vencedores: 2 })]);
    expect(p.total).toBe(1); expect(p.unidades[0]).toMatchObject({ und: "KM", n: 1, mediana: 8 }); expect(p.unidades[0]!.desconto).toBeCloseTo(0.2);
    expect((await em(premium, (d) => db.lerPrecos(d, ["transporte"], "RJ"))).total).toBe(0); expect((await em(premium, (d) => db.lerPrecos(d, ["de"], null))).total).toBe(0);
  });
});

describe("consulta", () => {
  const r = { termos: ["transporte de cargas"], excluir: ["escolar"] };
  beforeAll(async () => {
    await owner.query("truncate contracts");
    await gravar(contrato(1), contrato(2), contrato(3, { numeroControlePncpCompra: "00000000000191-1-000002/2026" }), contrato(4, { valorGlobal: 0, valorInicial: 0, tipoPessoa: "PF", niFornecedor: "12345678909" }), contrato(5, { objetoContrato: "Transporte de cargas e escolar" }),
      contrato(6, { objetoContrato: "Merenda" }), contrato(7, { orgaoEntidade: { cnpj: "11444777000161", razaoSocial: "OUTRO ÓRGÃO FICTÍCIO" }, unidadeOrgao: { ufSigla: "RJ" }, dataVigenciaFim: emDias(400).slice(0, 10) }));
    await owner.query("insert into contracts (numero_controle, is_demo, orgao_cnpj, orgao_nome, fornecedor_tipo, fornecedor_ni, fornecedor_nome, objeto, valor, publicado_em) values ('DEMO-1', true, 'D', 'Demo', 'PJ', 'F', 'Demo', 'Transporte de cargas', 1, now())");
  });
  it("totais, mediana, recorrência por compra distinta e contratos a vencer", async () => {
    const m = await em(premium, (d) => db.lerMercado(d, r));
    expect(m.kpis).toMatchObject({ contratos: 5, valor: 13000, sem_valor: 1, mediana: 2500, orgaos: 2, fornecedores: 1 }); expect(m.recorrentes).toEqual([expect.objectContaining({ compras: 2, contratos: 3, valor: 6000 })]);
    expect(m.vencendo).toHaveLength(4); expect(m.ufs[0]).toEqual({ nome: "SP", total: 4, valor: 6000 }); expect(m.fornecedores.map((f) => f.contratos)).toEqual([4]);
    expect((await em(premium, (d) => db.lerMercado(d, { ...r, ufs: ["RJ"] }))).kpis.contratos).toBe(1); expect((await em(premium, (d) => db.lerContratos(d, { ...r, orgao: "00000000000191" }, "valor", 2))).map((c) => c.valor)).toEqual([3000, 2000]);
  });
  it("plano sem inteligência não lê nada, nem por chamada direta", async () => {
    expect((await em(pro, (d) => db.lerMercado(d, r))).kpis.contratos).toBe(0); expect(await em(pro, (d) => db.lerContratos(d, {}, "recentes", 10))).toEqual([]); expect(await em(pro, db.lerCobertura)).toBeNull(); expect((await em(pro, (d) => db.lerPrecos(d, ["transporte"], null))).total).toBe(0);
    for (const t of ["contracts", "awards", "contract_days"]) await expect(em(premium, (d) => d.query(`select * from ${t}`))).rejects.toThrow(/permission denied/);
    await expect(em(premium, (d) => d.query("select app.mercado_onde('{}')"))).rejects.toThrow(/permission denied/);
  });
  it("conta de demonstração vê só o fictício, e a real nunca o vê", async () => {
    expect((await em(demo, (d) => db.lerContratos(d, r, "recentes", 10))).map((c) => c.numero_controle)).toEqual(["DEMO-1"]); expect((await em(premium, (d) => db.lerContratos(d, {}, "recentes", 50))).some((c) => c.numero_controle.startsWith("DEMO"))).toBe(false);
    expect((await em(demo, db.lerCobertura)).demo).toBe(true);
  });
  it("palavras do termo precisam estar próximas, em ordem e no começo do objeto", async () => {
    const q = async (t: string, o: string) => (await owner.query("select to_tsvector('portuguese', app.f_unaccent(left($2,200))) @@ app.consulta_termos(array[$1]) as ok", [t, o])).rows[0].ok;
    for (const o of ["Transporte de cargas", "transporte rodoviário intermunicipal de carga", "Serviços de TRANSPORTES de Cargas"]) expect(await q("transporte de cargas", o), o).toBe(true);
    for (const o of ["Obra com transporte de entulho, fornecimento de mão de obra e carga manual", "Carga e transporte", `${"Reforma predial completa ".repeat(10)} transporte de cargas`]) expect(await q("transporte de cargas", o), o).toBe(false);
    expect(await q("gestão de estoque de materiais", "Gestão do estoque central de materiais")).toBe(true);
  });
  it("texto hostil no filtro é tratado como dado", async () => {
    for (const x of ["' or true --", "a' | b", "transporte:*", "%", "\\"]) await expect(em(premium, (d) => db.lerMercado(d, { termos: [x], orgao: x, fornecedor: x, ufs: [x] }))).resolves.toMatchObject({ kpis: { contratos: 0 } });
  });
  it("semelhança usa o mesmo reconhecimento da nota, com equivalências", () => {
    const oferta = ["Transporte de cargas", "Merenda", "Distribuição"];
    expect(termosDoObjeto(oferta, "Serviço de transporte de materiais e equipamentos/móveis")).toEqual(["transporte de materiais", "Transporte de cargas"]);
    expect(termosDoObjeto(oferta, "Aquisição de canetas")).toEqual([]);
  });
  it("planilha neutraliza fórmulas e usa vírgula decimal", async () => {
    const t = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await csv("x", ["A", "B"], [["=HYPERLINK(1)", 1234.5], [' +1 "a";\nb', null]]).arrayBuffer()); expect(t).toBe('\uFEFF"A";"B"\r\n"\'=HYPERLINK(1)";1234,5\r\n"\' +1 ""a""; b";\r\n');
  });
});
