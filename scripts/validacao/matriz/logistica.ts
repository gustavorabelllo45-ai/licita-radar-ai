/** Medição de logística e da lista de contratação numa coleta nova. Usa as notas gravadas, por isso o resultado não muda quando a regra muda. Uso: npm run validar:logistica */
import { readFileSync, writeFileSync } from "node:fs";
import { wilson } from "./calculo";
import { medir } from "./confirmar";

const dir = new URL("./", import.meta.url), ler = (n: string) => JSON.parse(readFileSync(new URL(n, dir), "utf8"));
type Campo = "antes" | "depois" | "outrasAntes" | "outras";

export function logistica() {
  const a = ler("amostra-logistica.json"), g = ler("gabarito-fases-logistica.json"), itens = a.itens as any[];
  const m = (c: Campo) => medir(itens, a.estratos, c, 900), sim = itens.filter((x) => x.rotulo === "sim");
  const erros = itens.filter((x) => (x.rotulo === "sim" && x.notas.depois < 60) || (x.rotulo === "nao" && x.notas.depois >= 60)).map((x) => ({ tipo: x.rotulo === "sim" ? "perdida" : "falsa", antes: x.notas.antes, nota: x.notas.depois, objeto: x.objeto }));
  const fases = (c: "antes" | "depois") => { const l = g.itens.filter((x: any) => x[c] === "contratacao"); return { total: l.length, certas: l.filter((x: any) => x.fase === "contratacao").length, seriam: Object.fromEntries(["habilitacao", "pagamento", "outro"].map((f) => [f, l.filter((x: any) => x.fase === f).length])) }; };
  // o que era de contratação e saiu da lista: encurtar a lista não pode esconder exigência certa
  const sumiram = g.itens.filter((x: any) => x.fase === "contratacao" && x.antes === "contratacao" && x.depois !== "contratacao").length;
  if (sumiram) throw new Error("O painel afirma que nenhum trecho certo saiu da lista");
  const f = { antes: fases("antes"), depois: fases("depois") };
  return { regras: { antes: a.antes, depois: a.depois }, dias: a.dias, populacao: a.populacao, rotuladas: itens.length, doRamo: sim.length, achadas: { antes: sim.filter((x) => x.notas.antes >= 60).length, depois: sim.filter((x) => x.notas.depois >= 60).length },
    antes: m("antes"), depois: m("depois"), outrasAntes: m("outrasAntes"), outras: m("outras"), erros, fases: { editais: g.editais, ...f, margem: wilson(f.depois.certas, f.depois.total), sumiram }, semPista: { populacao: a.estratos["-"], conferidas: itens.filter((x) => x.estrato === "-").length } };
}

if (process.argv[1]?.endsWith("logistica.ts")) {
  const r = logistica(), pc = (x: number) => `${Math.round(x * 100)}%`;
  writeFileSync(new URL("../../../docs/logistica.html", dir), readFileSync(new URL("painel-logistica.html", dir), "utf8").replace("/*DADOS*/null", () => JSON.stringify(r).replace(/</g, "\\u003c")));
  console.table((["antes", "depois", "outrasAntes", "outras"] as const).map((c) => ({ regra: c, "sem recomendação": `${pc(r[c].perda)} (${r[c].faixas.perda.map((x) => pc(x!)).join("–")})`, falsas: `${pc(r[c].falsos)} (${r[c].faixas.falsos.map((x) => pc(x!)).join("–")})`, certas: pc(r[c].precisao) })));
  console.log(r.rotuladas, r.populacao, r.doRamo, r.achadas, r.semPista, JSON.stringify(r.fases));
}
