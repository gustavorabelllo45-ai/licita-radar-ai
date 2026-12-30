import { readdirSync } from "node:fs";
import { FATOS, type Analise, type ChaveFato } from "@licita/core";
import { describe, expect, it } from "vitest";
import { comparar, lerGabarito, simples, type Gabarito } from "../scripts/validacao/gabarito";

const vazia = (): Analise => ({ resumo: null, fatos: Object.fromEntries(Object.keys(FATOS).map((k) => [k, { identificado: false, texto: "", conferir: false, citacoes: [] }])) as unknown as Analise["fatos"], habilitacao: [], documentos: [], exigencias_tecnicas: [], penalidades: [], riscos: [], descartados: 0, paginasLidas: 1, paginasTotal: 1, paginasOcr: 0 });
const item = (texto: string) => ({ texto, conferir: false, citacoes: [] });
const certa = (g: Gabarito) => { const a = vazia(); for (const i of g.itens) if (!i.ausente) { if (i.fato) a.fatos[i.fato as ChaveFato] = { identificado: true, ...item(i.texto) }; else a.documentos.push(item(i.texto)); } return a; };

describe.each(readdirSync(new URL("../scripts/validacao/gabaritos", import.meta.url)).map((f) => f.replace(".json", "")))("gabarito %s", (id) => {
  const g = lerGabarito(id)!;
  it("reconhece a análise correta e reprova a vazia", () => {
    expect(comparar(g, certa(g)).every(Boolean)).toBe(true);
    expect(comparar(g, vazia())).toEqual(g.itens.map((i) => !!i.ausente));
  });
  it("percebe valor trocado e exigência inventada", () => {
    const a = certa(g); a.fatos.valor_estimado.texto = "R$ 1,00"; a.fatos.garantias = { identificado: true, ...item("Garantia de 5%") }; a.habilitacao.push({ categoria: "tecnica", ...item("Atestado de capacidade técnica") });
    const errados = g.itens.filter((_, n) => !comparar(g, a)[n]);
    expect(errados.every((i) => i.critico)).toBe(true); expect(errados.map((i) => i.fato ?? simples(i.texto).slice(0, 20)).sort()).toEqual(["garantias", "nao inventar atestad", "valor_estimado"]);
  });
});
