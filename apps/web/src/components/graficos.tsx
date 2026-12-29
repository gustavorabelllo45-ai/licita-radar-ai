import Link from "next/link";
import { brlCurto, numero } from "@/lib/format";

type Grupo = { nome: string; total: number; valor?: number };
// posição aproximada de cada estado [linha, coluna]
const MAPA: Record<string, [number, number]> = {
  RR: [1, 2], AP: [1, 4], AM: [2, 2], PA: [2, 3], MA: [2, 4], CE: [2, 5], RN: [2, 6], AC: [3, 1], RO: [3, 2], TO: [3, 3], PI: [3, 4], PE: [3, 5], PB: [3, 6],
  MT: [4, 2], DF: [4, 3], BA: [4, 4], SE: [4, 5], AL: [4, 6], MS: [5, 2], GO: [5, 3], MG: [5, 4], ES: [5, 5], SP: [6, 3], RJ: [6, 4], PR: [7, 3], SC: [8, 3], RS: [9, 3],
};
const RAMPA = ["bg-r1 text-tinta", "bg-r2 text-tinta", "bg-r3 text-tinta", "bg-r4 text-white", "bg-r5 text-white"];

/** Cada estado é um bloco; a cor indica o volume e o número está sempre visível. */
export function MapaUf({ dados, href = (uf) => `/oportunidades?uf=${uf}`, unidade = "abertas" }: { dados: Grupo[]; href?: (uf: string) => string; unidade?: string }) {
  const max = Math.max(1, ...dados.map((d) => d.total));
  const por = new Map(dados.map((d) => [d.nome, d]));
  return <ul className="mx-auto grid max-w-sm grid-cols-6 gap-0.5">
    {Object.entries(MAPA).map(([uf, [l, c]]) => {
      const d = por.get(uf);
      const tom = d ? RAMPA[Math.min(4, Math.floor((d.total / max) * 4.999))] : "bg-fundo text-suave";
      return <li key={uf} style={{ gridRow: l, gridColumn: c }}>
        <Link href={href(uf)} title={d ? `${uf}: ${numero(d.total)} ${unidade}, ${brlCurto(d.valor ?? 0)}` : `${uf}: nenhum registro`} className={`flex h-11 flex-col items-center justify-center rounded text-xs leading-tight hover:outline-2 hover:outline-tinta ${tom}`}>
          <span className="font-semibold">{uf}</span><span>{numero(d?.total ?? 0)}</span></Link></li>;
    })}
  </ul>;
}
export function Barras({ dados, href }: { dados: Grupo[]; href?: (g: Grupo) => string }) {
  const max = Math.max(1, ...dados.map((d) => d.total));
  if (!dados.length) return <p className="text-sm text-suave">Sem dados no momento.</p>;
  return <ul className="space-y-3">{dados.map((d) => <li key={d.nome} title={`${d.nome}: ${numero(d.total)}${d.valor == null ? "" : ` abertas, ${brlCurto(d.valor)}`}`}>
    <p className="truncate text-sm">{href ? <Link className="hover:text-marca hover:underline" href={href(d)}>{d.nome}</Link> : d.nome}</p>
    <div className="mt-1 flex items-center gap-2"><div className="h-2.5 rounded-r bg-r4" style={{ width: `calc((100% - 3rem) * ${d.total / max})`, minWidth: d.total ? 3 : 0 }} /><span className="text-sm font-semibold">{numero(d.total)}</span></div>
  </li>)}</ul>;
}
export function Evolucao({ dados, rotulo = "Publicadas" }: { dados: { dia: string; total: number }[]; rotulo?: string }) {
  const max = Math.max(1, ...dados.map((d) => d.total));
  const dia = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
  return <figure>
    <div className="flex h-44 items-end gap-0.5 border-b border-linha" aria-hidden>
      {dados.map((d, i) => <div key={d.dia} className="group relative flex h-full flex-1 items-end justify-center">
        <div className="w-full max-w-6 rounded-t bg-r4 group-hover:bg-marca-escura" style={{ height: `${(d.total / max) * 88}%`, minHeight: d.total ? 3 : 0 }} />
        <div className={`pointer-events-none absolute top-0 z-10 hidden whitespace-nowrap rounded bg-tinta px-2 py-1 text-xs text-white group-hover:block ${i > dados.length / 2 ? "right-0" : "left-0"}`}>{dia(d.dia)}: {numero(d.total)}</div>
      </div>)}
    </div>
    <div className="mt-1 flex justify-between text-xs text-suave" aria-hidden><span>{dados[0] && dia(dados[0].dia)}</span><span>Maior dia: {numero(Math.max(0, ...dados.map((d) => d.total)))}</span><span>Hoje</span></div>
    <details className="mt-3 text-sm"><summary className="text-suave">Ver em tabela</summary>
      <table className="mt-2 w-full"><thead><tr className="text-left"><th scope="col">Dia</th><th scope="col" className="text-right">{rotulo}</th></tr></thead><tbody>{[...dados].reverse().map((d) => <tr key={d.dia} className="border-t border-linha"><td className="py-1">{dia(d.dia)}</td><td className="text-right">{numero(d.total)}</td></tr>)}</tbody></table></details>
  </figure>;
}
