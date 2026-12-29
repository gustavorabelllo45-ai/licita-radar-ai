// Contrato com as APIs reais. Exige rede liberada para pncp.gov.br e dadosabertos.compras.gov.br.
import { expect, it } from "vitest";
import { lerControle } from "@licita/core";
import { extrair } from "@licita/docs";
import { ComprasClient, PncpClient } from "@licita/sources";

const dia = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const pncp = new PncpClient({ tentativas: 5 }), compras = new ComprasClient({ tentativas: 5 });

for (const stream of ["proposta", "publicacao", "atualizacao"] as const)
  it(`PNCP ${stream}: todos os registros são legíveis`, async () => {
    const p = await pncp.contratacoes({ stream, inicio: dia(-10), fim: stream === "proposta" ? dia(60) : dia(-1), modalidade: 6, pagina: 1 });
    expect(p.totalRegistros).toBeGreaterThan(0);
    expect(p.invalidos).toEqual([]);
    expect(p.registros[0]!.oportunidade).toMatchObject({ canonicalKey: expect.stringMatching(/^.{14}-1-\d{6}\/\d{4}$/), uf: expect.stringMatching(/^[A-Z]{2}$/) });
  }, 400_000);

it("PNCP: documentos e itens de uma contratação", async () => {
  const { registros } = await pncp.contratacoes({ stream: "proposta", inicio: dia(0), fim: dia(60), modalidade: 6, uf: "SP", pagina: 1 });
  const o = registros[0]!.oportunidade;
  expect((await pncp.itens(o.orgaoCnpj!, o.ano!, o.sequencial!)).length).toBeGreaterThan(0);
  const docs = await pncp.documentos(o.orgaoCnpj!, o.ano!, o.sequencial!);
  expect(docs.length).toBeGreaterThan(0);
  const lido = await extrair(await pncp.baixar(docs[0]!.url, 80 * 1024 * 1024), docs[0]!.titulo, { ocrPaginas: 2 });
  expect(lido.formato).not.toBe("desconhecido");
}, 400_000);

it("Compras.gov.br: registros legíveis e com número de controle do PNCP", async () => {
  const p = await compras.contratacoes({ inicio: dia(-10), fim: dia(-1), modalidade: 5, pagina: 1 });
  expect(p.registros.length).toBeGreaterThan(0);
  expect(p.invalidos).toEqual([]);
  expect(p.registros.some((r) => r.oportunidade.numeroControlePncp)).toBe(true);
}, 400_000);

it("PNCP: contratos do dia e resultados por item", async () => {
  const p = await pncp.contratos("publicacao", dia(-14), 1);
  expect(p.registros.length).toBeGreaterThan(0);
  expect(p.invalidos).toEqual([]);
  // nem todo contrato aponta para uma compra com resultado publicado
  for (const c of p.registros.filter((x) => x.compraControle).slice(0, 15)) {
    const k = lerControle(c.compraControle)!, { premios } = await pncp.resultados(k.cnpj, k.ano, k.sequencial, 2);
    if (premios.length) { expect(premios[0]).toMatchObject({ valorHomologado: expect.any(Number), fornecedorNome: expect.any(String) }); return; }
  }
  throw new Error("Nenhum resultado em 15 compras");
}, 400_000);
