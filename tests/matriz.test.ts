import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { constaNaPagina, perda, wilson } from "../scripts/validacao/matriz/calculo";
import { confirmar } from "../scripts/validacao/matriz/confirmar";
const ler = (n: string) => JSON.parse(readFileSync(new URL(`../scripts/validacao/matriz/${n}`, import.meta.url), "utf8"));
const sha = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex");

describe("matriz de qualidade", () => {
  it("os rótulos continuam os que foram congelados antes da medição", () => {
    const a = ler("amostra-score.json"), g = ler("gabarito-editais.json");
    expect(sha(a.itens.map((x: any) => [x.id, x.rotulos]))).toBe(a.sha256Rotulos);
    expect(sha(g.editais)).toBe(g.sha256);
    const b = ler("amostra-comparacao.json"), f = ler("gabarito-fases.json");
    expect(sha(b.itens.map((x: any) => [x.id, x.rotulos]))).toBe(b.sha256Rotulos);
    expect(sha(f.itens)).toBe(f.sha256);
    const c = ler("amostra-confirmacao.json"), h = ler("gabarito-fases-confirmacao.json");
    expect(sha(c.segmentos.map((s: any) => s.itens.map((x: any) => [x.id, x.rotulo])))).toBe(c.sha256Rotulos);
    expect(sha(h.itens.map((x: any) => [x.trecho, x.fase]))).toBe(h.sha256);
  });
  it("calcula a margem da precisão", () => {
    const [a, b] = wilson(3, 8)!;
    expect(a).toBeCloseTo(0.137, 2); expect(b).toBeCloseTo(0.694, 2); expect(wilson(0, 0)).toBeNull();
  });
  it("pesa cada estrato pelo tamanho dele e não trata zero achado como certeza", () => {
    const r = perda([{ populacao: 10, vistas: 10, sim: 10 }], [{ populacao: 100, vistas: 10, sim: 3 }]);
    expect(r.perdidas).toBe(30); expect(r.taxa).toBe(0.75);
    const zero = perda([{ populacao: 10, vistas: 10, sim: 10 }], [{ populacao: 1000, vistas: 50, sim: 0 }]);
    expect(zero.taxa).toBe(0); expect(zero.faixa[1]).toBeGreaterThan(0.5);
  });
  it("refaz os números publicados da confirmação a partir das notas gravadas", () => {
    const r = confirmar(), s = (id: string) => r.segmentos.find((x: any) => x.id === id), p = (x: number) => Math.round(x * 100);
    expect([p(s("TI").antes.perda), p(s("TI").depois.perda), p(s("LIM").antes.falsos), p(s("LIM").depois.falsos), p(s("LOG").antes.perda), p(s("LOG").depois.perda)]).toEqual([29, 15, 16, 6, 62, 56]);
    expect([r.fases.antes.certas, r.fases.antes.total, r.fases.depois.certas, r.fases.depois.total]).toEqual([11, 26, 10, 19]);
  });
  it("confere o trecho na página sem depender de pontuação nem de quebra de linha", () => {
    expect(constaNaPagina("… Regularidade do FGTS CRF; e", "4) Regularidade do\nFGTS – CRF; e 5)")).toBe(true);
    expect(constaNaPagina("prazo de 30 dias", "prazo de 10 dias")).toBe(false);
  });
});
