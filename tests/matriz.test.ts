import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { constaNaPagina, perda, wilson } from "../scripts/validacao/matriz/calculo";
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
  it("confere o trecho na página sem depender de pontuação nem de quebra de linha", () => {
    expect(constaNaPagina("… Regularidade do FGTS CRF; e", "4) Regularidade do\nFGTS – CRF; e 5)")).toBe(true);
    expect(constaNaPagina("prazo de 30 dias", "prazo de 10 dias")).toBe(false);
  });
});
