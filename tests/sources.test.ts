import { afterEach, describe, expect, it } from "vitest";
import { ComprasClient, FonteError, PncpClient } from "@licita/sources";
import { compras, pagina, pncp, rapido, servidor } from "./fixtures";

let s: Awaited<ReturnType<typeof servidor>>;
afterEach(() => s?.fechar());
const consulta = { stream: "atualizacao" as const, inicio: "2026-06-01", fim: "2026-06-02", modalidade: 6, uf: "SP", pagina: 1 };

describe("clientes das fontes (servidor simulado)", () => {
  it("PNCP: monta a consulta e normaliza", async () => {
    s = await servidor((u) => ({ body: pagina([pncp(1)], u) }));
    const p = await new PncpClient({ baseUrl: s.baseUrl, ...rapido }).contratacoes(consulta);
    expect(s.chamadas[0]!.pathname).toBe("/api/consulta/v1/contratacoes/atualizacao");
    expect(Object.fromEntries(s.chamadas[0]!.searchParams)).toEqual({ dataInicial: "20260601", dataFinal: "20260602", codigoModalidadeContratacao: "6", uf: "SP", pagina: "1", tamanhoPagina: "50" });
    expect(p.registros[0]!.oportunidade).toMatchObject({ canonicalKey: "00000000000191-1-000001/2026", uf: "SP", situacao: "divulgada", linkOficial: "https://pncp.gov.br/app/editais/00000000000191/2026/1" });
  });
  it("Compras.gov.br: normaliza para a mesma chave do PNCP", async () => {
    s = await servidor((u) => ({ body: pagina([compras(1)], u, "resultado") }));
    const p = await new ComprasClient({ baseUrl: s.baseUrl, ...rapido }).contratacoes({ ...consulta, modalidade: 5 });
    expect(p.registros[0]!.oportunidade.canonicalKey).toBe("00000000000191-1-000001/2026");
  });
  it("repete em 503 e 429 e depois conclui", async () => {
    s = await servidor((u, n) => (n === 1 ? { status: 503 } : n === 2 ? { status: 429 } : { body: pagina([pncp(1)], u) }));
    expect((await new PncpClient({ baseUrl: s.baseUrl, ...rapido }).contratacoes(consulta)).registros).toHaveLength(1);
    expect(s.chamadas).toHaveLength(3);
  });
  it("não repete erro 400 e respeita o limite de tentativas em 500", async () => {
    s = await servidor((u) => ({ status: u.searchParams.get("uf") === "SP" ? 400 : 500, body: "erro" }));
    const c = new PncpClient({ baseUrl: s.baseUrl, ...rapido, tentativas: 3 });
    await expect(c.contratacoes(consulta)).rejects.toMatchObject({ status: 400 });
    expect(s.chamadas).toHaveLength(1);
    await expect(c.contratacoes({ ...consulta, uf: "RJ" })).rejects.toBeInstanceOf(FonteError);
    expect(s.chamadas).toHaveLength(4);
  });
  it("estoura o tempo limite", async () => {
    s = await servidor(() => ({ body: {}, atrasoMs: 500 }));
    await expect(new PncpClient({ baseUrl: s.baseUrl, ...rapido, timeoutMs: 50, tentativas: 1 }).contratacoes(consulta)).rejects.toMatchObject({ tipo: "timeout" });
  });
  it("204 é vazio; envelope desconhecido é erro, não zero resultados", async () => {
    s = await servidor((_u, n) => (n === 1 ? { status: 204 } : { body: { mensagem: "mudou" } }));
    const c = new PncpClient({ baseUrl: s.baseUrl, ...rapido });
    expect((await c.contratacoes(consulta)).registros).toEqual([]);
    await expect(c.contratacoes(consulta)).rejects.toThrow();
  });
  it("não segue redirecionamento e limita o tamanho da resposta", async () => {
    s = await servidor((_u, n) => (n === 1 ? { status: 302, headers: { location: "http://169.254.169.254/" } } : { body: { x: "a".repeat(5000) } }));
    const c = new PncpClient({ baseUrl: s.baseUrl, ...rapido, maxBytes: 1000 });
    await expect(c.contratacoes(consulta)).rejects.toMatchObject({ status: 302 });
    await expect(c.contratacoes(consulta)).rejects.toMatchObject({ tipo: "limite" });
  });
  it("registro inválido é reportado sem perder os demais", async () => {
    s = await servidor((u) => ({ body: pagina([pncp(1), { lixo: true }, pncp(2)], u) }));
    const p = await new PncpClient({ baseUrl: s.baseUrl, ...rapido }).contratacoes(consulta);
    expect([p.registros.length, p.invalidos.length]).toEqual([2, 1]);
  });
  it("descarta link que não seja http(s)", async () => {
    s = await servidor((u) => ({ body: pagina([pncp(1, { linkSistemaOrigem: "javascript:alert(1)" })], u) }));
    expect((await new PncpClient({ baseUrl: s.baseUrl, ...rapido }).contratacoes(consulta)).registros[0]!.oportunidade.linkSistemaOrigem).toBeNull();
  });
  it("pagina documentos e itens", async () => {
    const docs = Array.from({ length: 60 }, (_, i) => ({ sequencialDocumento: i + 1, titulo: `Doc ${i + 1}`, tipoDocumentoNome: "Edital", url: "https://pncp.gov.br/x", statusAtivo: i !== 0 }));
    s = await servidor((u) => { const p = Number(u.searchParams.get("pagina")); return { body: docs.slice((p - 1) * 50, p * 50) }; });
    expect(await new PncpClient({ baseUrl: s.baseUrl, ...rapido }).documentos("00000000000191", 2026, 1)).toHaveLength(59);
  });
});
