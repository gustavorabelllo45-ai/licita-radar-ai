/** Confirmação em logística, limpeza, tecnologia e fase de contratação. Usa as notas gravadas na coleta, por isso o resultado não muda quando a regra muda. Uso: npm run validar:confirmar */
import { readFileSync, writeFileSync } from "node:fs";
import { sorteador } from "./calculo";
import { SEGMENTOS } from "./perfis";

const dir = new URL("./", import.meta.url), ler = (n: string) => JSON.parse(readFileSync(new URL(n, dir), "utf8"));
type Campo = "antes" | "depois" | "outrasAntes" | "outras";
interface Item { objeto: string; estrato: string; rotulo: "sim" | "parcial" | "nao"; notas: Record<Campo, number> }

export function medir(itens: Item[], populacoes: Record<string, number>, campo: Campo, semente: number) {
  const estratos = [...new Set(itens.map((x) => x.estrato))].map((k) => ({ populacao: populacoes[k]!, l: itens.filter((x) => x.estrato === k) }));
  const estima = (peso: (n: number) => number[]) => {
    let sim = 0, vistas = 0, certas = 0, falsas = 0;
    for (const e of estratos) { const w = peso(e.l.length); e.l.forEach((x, i) => { const v = e.populacao * w[i]!; if (x.rotulo === "sim") sim += v; if (x.notas[campo] >= 60) { vistas += v; if (x.rotulo === "sim") certas += v; if (x.rotulo === "nao") falsas += v; } }); }
    return { precisao: certas / vistas, falsos: falsas / vistas, perda: 1 - certas / sim, vistas };
  };
  const r = sorteador(semente), voltas = Array.from({ length: 1500 }, () => estima((n) => { const g = Array.from({ length: n }, () => -Math.log(1 - r())), t = g.reduce((a, b) => a + b, 0); return g.map((x) => x / t); }));
  const faixa = (c: "precisao" | "falsos" | "perda") => { const v = voltas.map((x) => x[c]).sort((a, b) => a - b); return [v[37]!, v[1462]!]; };
  return { ...estima((n) => Array(n).fill(1 / n)), faixas: { precisao: faixa("precisao"), falsos: faixa("falsos"), perda: faixa("perda") } };
}

export function confirmar() {
  const a = ler("amostra-confirmacao.json"), g = ler("gabarito-fases-confirmacao.json");
  const segmentos = a.segmentos.map((s: { id: string; itens: Item[]; estratos: Record<string, number> }, i: number) => {
    const m = (c: Campo) => medir(s.itens, s.estratos, c, 700 + i), errou = (x: Item, c: Campo) => (x.rotulo === "sim" && x.notas[c] < 60) || (x.rotulo === "nao" && x.notas[c] >= 60);
    return { id: s.id, nome: SEGMENTOS.find((x) => x.id === s.id)!.nome, rotuladas: s.itens.length, doRamo: s.itens.filter((x) => x.rotulo === "sim").length, antes: m("antes"), depois: m("depois"), outrasAntes: m("outrasAntes"), outras: m("outras"),
      erros: s.itens.filter((x) => errou(x, "depois") || errou(x, "outras")).map((x) => ({ tipo: x.rotulo === "sim" ? "perdida" : "falsa", nota: x.notas.depois, outras: x.notas.outras, objeto: x.objeto })) };
  });
  const conta = (c: "antes" | "depois") => { const l = g.itens.filter((x: any) => x[c] === "contratacao"); return { certas: l.filter((x: any) => x.fase === "contratacao").length, total: l.length, seriam: Object.fromEntries(["habilitacao", "pagamento", "outro"].map((f) => [f, l.filter((x: any) => x.fase === f).length])) }; };
  return { antes: a.antes, depois: a.depois, populacao: a.populacao, semPista: { populacao: a.semPista.populacao, conferidas: a.semPista.itens.length }, rotuladas: new Set(a.segmentos.flatMap((s: any) => s.itens.map((x: any) => x.id)).concat(a.semPista.itens.map((x: any) => x.id))).size, segmentos, fases: { editais: g.editais, antes: conta("antes"), depois: conta("depois") } };
}

if (process.argv[1]?.endsWith("confirmar.ts")) {
  const r = confirmar(), pc = (x: number) => `${Math.round(x * 100)}%`;
  writeFileSync(new URL("../../../docs/confirmacao-ramos.html", dir), readFileSync(new URL("painel-confirmacao.html", dir), "utf8").replace("/*DADOS*/null", () => JSON.stringify(r).replace(/</g, "\\u003c")));
  console.table(r.segmentos.flatMap((s: any) => (["antes", "depois", "outrasAntes", "outras"] as const).map((c) => ({ ramo: s.nome, regra: c, "sem recomendação": `${pc(s[c].perda)} (${s[c].faixas.perda.map(pc).join("–")})`, falsas: `${pc(s[c].falsos)} (${s[c].faixas.falsos.map(pc).join("–")})`, certas: pc(s[c].precisao) }))));
  console.log(r.rotuladas, r.populacao, r.semPista, JSON.stringify(r.fases));
}
