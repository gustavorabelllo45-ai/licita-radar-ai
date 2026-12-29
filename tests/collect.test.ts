import pino from "pino";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { cadastrar } from "@licita/db";
import { ComprasClient, PncpClient } from "@licita/sources";
import { alvos, coletar, detalhar, type Alvo, type Contexto } from "../apps/worker/src/collect";
import { compras, dono, emDias, limparBanco, pagina, pncp, poolApp, poolWorker, rapido, servidor } from "./fixtures";

const owner = dono(), pool = poolWorker(), app = poolApp();
let s: Awaited<ReturnType<typeof servidor>>;
beforeEach(() => limparBanco(owner));
afterEach(() => s?.fechar());
afterAll(() => Promise.all([owner.end(), pool.end(), app.end()]));

const alvo: Alvo = { fonte: "PNCP", stream: "atualizacao", modalidade: 6, uf: "" };
const ctx = (tam = 10): Contexto => ({ pool, log: pino({ level: "silent" }), pncp: new PncpClient({ baseUrl: s.baseUrl, ...rapido, tentativas: 1 }, tam), compras: new ComprasClient({ baseUrl: s.baseUrl, ...rapido, tentativas: 1 }, tam) });
const conta = async (t: string) => (await owner.query(`select count(*) n from ${t}`)).rows[0].n as number;

describe("coleta", () => {
  it("percorre todas as páginas e é idempotente", async () => {
    const todos = Array.from({ length: 25 }, (_, i) => pncp(i + 1));
    s = await servidor((u) => ({ body: pagina(todos, u) }));
    expect(await coletar(ctx(), alvo)).toMatchObject({ paginas: 3, novos: 25 });
    expect(await coletar(ctx(), alvo)).toMatchObject({ novos: 0, alterados: 0, inalterados: 25 });
    expect(await conta("opportunities")).toBe(25);
  });
  it("incremental: no mesmo dia relê só o dia; no seguinte, repete a véspera", async () => {
    s = await servidor((u) => ({ body: pagina([pncp(1)], u) }));
    for (const dia of ["2026-06-10", "2026-06-10", "2026-06-11", "2026-06-15"]) await coletar({ ...ctx(), agora: () => new Date(`${dia}T15:00:00Z`) }, alvo);
    expect(s.chamadas.map((u) => [u.searchParams.get("dataInicial"), u.searchParams.get("dataFinal")])).toEqual([
      ["20260603", "20260610"], ["20260610", "20260610"], ["20260609", "20260611"], ["20260610", "20260615"]]);
  });
  it("falha no meio fica registrada e a próxima execução retoma da mesma página", async () => {
    const todos = Array.from({ length: 30 }, (_, i) => pncp(i + 1));
    let quebrar = true;
    s = await servidor((u) => (quebrar && u.searchParams.get("pagina") === "2" ? { status: 500, body: "fora do ar" } : { body: pagina(todos, u) }));
    await expect(coletar(ctx(), alvo)).rejects.toThrow("500");
    expect((await owner.query("select status, erro, novos from collection_runs")).rows[0]).toMatchObject({ status: "falha", novos: 10, erro: expect.stringContaining("500") });
    quebrar = false;
    const antes = s.chamadas.length;
    await coletar(ctx(), alvo);
    expect(s.chamadas[antes]!.searchParams.get("pagina")).toBe("2");
    expect(await conta("opportunities")).toBe(30);
  });
  it("detecta retificação, prazo e suspensão, e ignora versão antiga", async () => {
    let atual = pncp(1);
    s = await servidor((u) => ({ body: pagina([atual], u) }));
    await coletar(ctx(), alvo);
    atual = pncp(1, { situacaoCompraId: "4", dataEncerramentoProposta: emDias(30), dataAtualizacaoGlobal: emDias(1) });
    await coletar(ctx(), alvo);
    atual = pncp(1, { objetoCompra: "versão velha", dataAtualizacaoGlobal: emDias(-5) });
    expect(await coletar(ctx(), alvo)).toMatchObject({ inalterados: 1 });
    expect((await owner.query("select tipo from opportunity_changes order by id")).rows.map((r) => r.tipo)).toEqual(["suspensao", "prazo"]);
    expect((await owner.query("select situacao from opportunities")).rows[0].situacao).toBe("suspensa");
  });
  it.each([["PNCP primeiro", true], ["Compras primeiro", false]])("deduplica entre fontes (%s) sem falso aviso", async (_n, pncpPrimeiro) => {
    s = await servidor((u) => ({ body: u.pathname.includes("modulo-") ? pagina([compras(1)], u, "resultado") : pagina([pncp(1)], u) }));
    const ordem: Alvo[] = [alvo, { fonte: "COMPRAS_GOV", stream: "publicacao", modalidade: 5, uf: "" }];
    for (const a of pncpPrimeiro ? ordem : ordem.reverse()) await coletar(ctx(), a);
    expect(await conta("opportunities")).toBe(1);
    expect(await conta("opportunity_sources")).toBe(2);
    expect(await conta("opportunity_changes")).toBe(0);
    expect((await owner.query("select primary_source, objeto from opportunities")).rows[0]).toMatchObject({ primary_source: "PNCP", objeto: expect.stringContaining("transporte") });
  });
  it("gravações concorrentes da mesma licitação não duplicam", async () => {
    s = await servidor((u) => ({ body: pagina([pncp(1)], u), atrasoMs: 20 }));
    await Promise.all(["", "SP", "RJ", "MG"].map((uf) => coletar(ctx(), { ...alvo, uf })));
    expect(await conta("opportunities")).toBe(1);
  });
  it("formato inteiro inesperado vira falha", async () => {
    s = await servidor((u) => ({ body: pagina([{ a: 1 }], u) }));
    await expect(coletar(ctx(), alvo)).rejects.toThrow("Formato inesperado");
  });
  it("coleta calcula score e busca documentos só do que interessa", async () => {
    const c = (await cadastrar(app, { email: "a@teste.invalid", nome: "A", senha: "senha-de-teste-1", empresa: "A" }))!;
    await owner.query("update company_profiles set dados=$2 where tenant_id=$1", [c.tenantId, { servicos: ["transporte rodoviário de cargas"], estados: ["SP"] }]);
    s = await servidor((u) => ({ body: u.pathname.endsWith("/arquivos") ? [{ sequencialDocumento: 1, titulo: "Edital", url: "https://pncp.gov.br/e.pdf" }] : u.pathname.endsWith("/itens") ? [{ numeroItem: 1, descricao: "Frete" }] : pagina([pncp(1), pncp(2, { objetoCompra: "Compra de merenda" })], u) }));
    await coletar(ctx(), alvo);
    expect(await conta("opportunity_matches")).toBe(2);
    expect(await detalhar(ctx())).toEqual({ ok: 1, falhas: 0 });
    expect(await conta("opportunity_documents")).toBe(1);
    expect(await detalhar(ctx())).toEqual({ ok: 0, falhas: 0 });
  });
  it("cobertura nacional: abertas por estado, atualizações em uma consulta", async () => {
    const lista = (await alvos(pool, [6], [])).filter((a) => a.fonte === "PNCP");
    expect(new Set(lista.filter((a) => a.stream === "proposta").map((a) => a.uf)).size).toBe(27);
    expect(lista.filter((a) => a.stream === "atualizacao")).toEqual([alvo]);
  });
  it("carga inicial das abertas acontece uma vez por alvo", async () => {
    s = await servidor((u) => ({ body: pagina([], u) }));
    const proposta = (await alvos(pool, [6], ["SP"])).find((a) => a.stream === "proposta")!;
    await coletar(ctx(), proposta);
    expect((await alvos(pool, [6], ["SP"])).map((a) => a.stream)).toEqual(["atualizacao", "publicacao"]);
  });
});
