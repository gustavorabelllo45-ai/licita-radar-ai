"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, type ErroForm } from "@/lib/api";

type Assinatura = { id: string; nome: string; plano: string; status: string; ate: string | null };
export function EditarAssinatura({ e, planos, status }: { e: Assinatura; planos: [string, string][]; status: [string, string][] }) {
  const r = useRouter(), [m, setM] = useState<{ t: string; erro?: boolean } | null>(null), [ocupado, setOcupado] = useState(false);
  return <details><summary className="link">Alterar</summary><form className="mt-2 w-52 space-y-2" onSubmit={async (x) => { x.preventDefault(); const d = new FormData(x.currentTarget); if (d.get("status") === "suspensa" && !confirm(`Suspender ${e.nome}? Todos os usuários perdem o acesso na hora.`)) return; setOcupado(true); try { await api(`/api/v1/admin/empresas/${e.id}`, "PUT", { plano: d.get("plano"), status: d.get("status"), ate: d.get("ate") || null }); setM({ t: "Salvo." }); r.refresh(); } catch (y) { const z = y as ErroForm; setM({ t: Object.values(z.campos)[0] ?? z.message, erro: true }); } setOcupado(false); }}>
    <select name="plano" aria-label={`Plano de ${e.nome}`} className="campo" defaultValue={e.plano}>{planos.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><select name="status" aria-label={`Situação de ${e.nome}`} className="campo" defaultValue={e.status}>{status.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
    <label className="block text-xs text-suave">Válida até<input name="ate" type="date" className="campo mt-1 text-tinta" defaultValue={e.ate ?? ""} /></label><button className="botao-2" disabled={ocupado}>Salvar</button>{m && <p role="status" className={`text-sm ${m.erro ? "text-critico" : "text-suave"}`}>{m.t}</p>}</form></details>;
}
export function EditarPlano({ p }: { p: { code: string; nome: string; preco: number | null; usuarios: number; analises: number; cartoes: number | null } }) {
  const r = useRouter(), [m, setM] = useState<{ t: string; erro?: boolean } | null>(null);
  const campo = (n: "preco" | "usuarios" | "analises" | "cartoes", t: string, vazio: boolean) => <div><label className="rotulo" htmlFor={`${p.code}-${n}`}>{t}</label><input id={`${p.code}-${n}`} name={n} type="number" min={0} step={n === "preco" ? "0.01" : 1} required={!vazio} className="campo" defaultValue={p[n] ?? ""} /></div>;
  return <form className="cartao space-y-3 p-4" onSubmit={async (e) => { e.preventDefault(); const d = new FormData(e.currentTarget), n = (k: string) => d.get(k) === "" ? null : Number(d.get(k)); try { await api(`/api/v1/admin/planos/${p.code}`, "PUT", { preco: n("preco"), usuarios: n("usuarios"), analises: n("analises"), cartoes: n("cartoes") }); setM({ t: "Salvo. Já vale para todas as empresas do plano." }); r.refresh(); } catch (x) { const z = x as ErroForm; setM({ t: Object.values(z.campos)[0] ?? z.message, erro: true }); } }}>
    <h3 className="font-semibold">{p.nome}</h3>{campo("preco", "Preço mensal (R$, vazio = a definir)", true)}{campo("usuarios", "Usuários", false)}{campo("analises", "Análises por mês", false)}{campo("cartoes", "Licitações no CRM (vazio = sem limite)", true)}<button className="botao-2">Salvar</button><p role="status" className={`text-sm ${m?.erro ? "text-critico" : "text-suave"}`}>{m?.t}</p></form>;
}
export function Desbloquear({ email }: { email: string }) {
  const r = useRouter(), [erro, setErro] = useState("");
  return <span><button className="botao-2" aria-label={`Desbloquear ${email}`} onClick={() => api("/api/v1/admin/email", "DELETE", { email }).then(() => r.refresh(), (e: Error) => setErro(e.message))}>Desbloquear</button>{erro && <span role="alert" className="block text-critico">{erro}</span>}</span>;
}
