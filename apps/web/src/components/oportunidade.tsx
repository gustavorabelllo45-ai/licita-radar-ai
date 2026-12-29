import Link from "next/link";
import type { ResumoOportunidade } from "@licita/db";
import { brl, CLASSES, MUDANCAS, restante } from "@/lib/format";

const TOM: Record<string, string> = { alta: "bg-marca text-white", boa: "bg-r1 text-marca-escura", analisar: "bg-alerta-claro text-alerta", baixa: "bg-fundo text-suave" };
export function Nota({ score, classe, grande }: { score: number | null; classe: string | null; grande?: boolean }) {
  if (score == null) return <div className={`grid place-items-center rounded-md bg-fundo text-suave ${grande ? "size-20" : "size-12"}`} title="Sem nota calculada">n/d</div>;
  return <div className={`grid shrink-0 place-items-center rounded-md font-semibold ${TOM[classe ?? "baixa"]} ${grande ? "size-20 text-4xl" : "size-12 text-xl"}`} title={CLASSES[classe ?? ""]}><span><span className="sr-only">Compatibilidade </span>{score}</span></div>;
}
export const Selo = ({ tipo }: { tipo: string }) => {
  const ruim = ["suspensao", "revogacao", "anulacao", "exclusao"].includes(tipo);
  return <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${ruim ? "bg-critico-claro text-critico" : "bg-alerta-claro text-alerta"}`}>{MUDANCAS[tipo as keyof typeof MUDANCAS] ?? tipo}</span>;
};
export function Linha({ o }: { o: ResumoOportunidade }) {
  const r = restante(o.encerramento_propostas);
  return (
    <li className="relative flex gap-4 px-4 py-4 hover:bg-[#f8faf9]">
      <Nota score={o.score} classe={o.classificacao} />
      <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,1fr)_10rem] md:gap-6">
        <div className="min-w-0">
          <Link href={`/oportunidades/${o.id}`} className="line-clamp-2 font-medium after:absolute after:inset-0 hover:text-marca">{o.objeto}</Link>
          <p className="mt-1 truncate text-sm text-suave">{o.orgao_nome}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-suave">
            <span>{[o.municipio, o.uf].filter(Boolean).join("/") || "Local não informado"}</span><span>{o.modalidade}</span>
            {o.ultima_mudanca && <Selo tipo={o.ultima_mudanca} />}
          </p>
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-3 text-sm md:mt-0 md:block md:text-right">
          <p className="font-semibold">{o.valor_estimado == null ? "Valor não informado" : brl(o.valor_estimado)}</p>
          <p className={r.urgente ? "font-semibold text-critico" : "text-suave"}>{r.texto}</p>
        </div>
      </div>
    </li>
  );
}
