/** Medição da lista de contratação com a fase decidida pela cláusula. Usa as fases gravadas, por isso o resultado não muda quando a regra muda. Uso: npm run validar:clausula */
import { readFileSync, writeFileSync } from "node:fs";
import { wilson } from "./calculo";
const dir = new URL("./", import.meta.url);
type Item = { chave: string; trecho: string; fase: string; antes: string | null; depois: string | null; coberto?: boolean };
export function clausula() {
  const g = JSON.parse(readFileSync(new URL("gabarito-fases-clausula.json", dir), "utf8")), itens = g.itens as Item[];
  const lista = (c: "antes" | "depois", fase: string) => {
    const l = itens.filter((x) => x[c] === fase), certos = l.filter((x) => x.fase === fase).length;
    return { total: l.length, certos, margem: wilson(certos, l.length), editais: new Set(l.map((x) => x.chave.split("|")[0])).size, eram: Object.fromEntries(["habilitacao", "contratacao", "pagamento", "outro"].map((f) => [f, l.filter((x) => x.fase === f).length])) };
  };
  // para onde foram os trechos que a regra antiga punha em contratação
  const destino = (x: Item) => x.depois === "conferir" ? "conferir" : x.depois === null ? (x.coberto ? "repetido" : "sumiu") : x.depois === x.fase ? (x.fase === "contratacao" ? "mantido" : "corrigido") : "errado";
  const antigos = itens.filter((x) => x.antes === "contratacao"), destinos: Record<string, number> = {};
  for (const x of antigos) destinos[destino(x)] = (destinos[destino(x)] ?? 0) + 1;
  const casos = itens.flatMap((x) => { const tipo = x.depois === "conferir" ? "conferir" : x.depois === null ? (x.coberto ? null : "sumiu") : x.depois !== x.fase ? "errado" : null; return tipo ? [{ tipo, fase: x.fase, depois: x.depois, trecho: x.trecho }] : []; });
  return { editais: g.editais as number, lidos: itens.length, antes: lista("antes", "contratacao"), depois: lista("depois", "contratacao"), conferir: lista("depois", "conferir"), destinos, casos };
}
if (process.argv[1]?.endsWith("clausula.ts")) {
  const r = clausula();
  writeFileSync(new URL("../../../docs/lista-contratacao.html", dir), readFileSync(new URL("painel-clausula.html", dir), "utf8").replace("/*DADOS*/null", () => JSON.stringify(r).replace(/</g, "\\u003c")));
  console.log(JSON.stringify({ ...r, casos: r.casos.map((c) => `${c.tipo} ${c.fase}->${c.depois}`) }, null, 1));
}
