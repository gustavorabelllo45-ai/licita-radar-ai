"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export function PedirAnalise({ id, restantes, denovo }: { id: string; restantes: number; denovo?: boolean }) {
  const r = useRouter(), [enviando, setEnviando] = useState(false), [erro, setErro] = useState("");
  const pedir = async () => {
    setEnviando(true); setErro("");
    try { await api(`/api/v1/oportunidades/${id}/analise`, "POST"); r.refresh(); } catch (e) { setErro((e as Error).message); setEnviando(false); }
  };
  return <div className="mt-3"><button type="button" className="botao" disabled={enviando || restantes < 1} onClick={pedir}>{enviando ? "Enviando" : denovo ? "Tentar de novo" : "Analisar edital"}</button>
    <p className="mt-2 text-sm text-suave">{restantes < 1 ? "Você já usou todas as análises deste mês." : `Usa 1 das suas ${restantes} análises restantes neste mês.`}</p>{erro && <p role="alert" className="mt-2 text-sm text-critico">{erro}</p>}</div>;
}
/** Atualiza a página enquanto o worker trabalha. */
export function Acompanhar() {
  const r = useRouter();
  useEffect(() => { const t = setInterval(() => r.refresh(), 6000); return () => clearInterval(t); }, [r]);
  return null;
}
