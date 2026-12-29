import { MUDANCAS, TIPOS_ALERTA } from "@licita/core";
import type { ItemAlerta } from "@licita/db";
const TOM = { nova: "bg-marca-clara text-marca-escura", analise: "bg-marca-clara text-marca-escura", tarefa: "bg-alerta-claro text-alerta", urgencia: "bg-alerta-claro text-alerta", alteracao: "bg-alerta-claro text-alerta", situacao: "bg-critico-claro text-critico" };
export const SeloAlerta = ({ a }: { a: Pick<ItemAlerta, "tipo" | "dados"> }) => <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${TOM[a.tipo]}`}>{MUDANCAS[a.dados.mudanca as keyof typeof MUDANCAS] ?? TIPOS_ALERTA[a.tipo]}</span>;
