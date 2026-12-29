"use client";
import { useState } from "react";
import { api, type ErroForm } from "@/lib/api";
export function Excluir({ tipo, titulo, texto, botao, empresa }: { tipo: "pessoa" | "empresa"; titulo: string; texto: string; botao: string; empresa?: string }) {
  const [erro, setErro] = useState<ErroForm | null>(null), [ocupado, setOcupado] = useState(false);
  const campo = (id: string, rotulo: string, extra: React.InputHTMLAttributes<HTMLInputElement>) => { const n = `${tipo}-${id}`, msg = erro?.campos[id]; return <div><label className="rotulo" htmlFor={n}>{rotulo}</label><input id={n} name={id} className="campo" aria-invalid={!!msg} aria-describedby={msg ? `${n}-e` : undefined} {...extra} />{msg && <p id={`${n}-e`} className="mt-1 text-sm text-critico">{msg}</p>}</div>; };
  return <div className="p-4"><h2>{titulo}</h2><p className="mt-1 text-sm text-suave">{texto}</p>
    <details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-critico">Continuar com a exclusão</summary>
      <form className="mt-3 max-w-sm space-y-3" noValidate onSubmit={async (e) => { e.preventDefault(); setOcupado(true); setErro(null); try { await api("/api/v1/conta", "DELETE", { tipo, ...Object.fromEntries(new FormData(e.currentTarget)) }); window.location.assign("/entrar"); } catch (x) { setErro(x as ErroForm); setOcupado(false); } }}>
        <p className="text-sm">Não há como desfazer. Baixe os dados antes, se precisar deles.</p>
        {erro && !Object.keys(erro.campos).length && <p role="alert" className="rounded-md bg-critico-claro px-3 py-2 text-sm text-critico">{erro.message}</p>}
        {empresa && campo("confirmacao", `Digite "${empresa}" para confirmar`, { autoComplete: "off" })}
        {campo("senha", "Sua senha", { type: "password", autoComplete: "current-password" })}
        <button className="rounded-md bg-critico px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={ocupado}>{ocupado ? "Excluindo…" : botao}</button></form></details></div>;
}
