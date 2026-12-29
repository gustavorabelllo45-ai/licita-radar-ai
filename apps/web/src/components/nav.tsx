"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
const ITENS = [["/painel", "Painel"], ["/oportunidades", "Oportunidades"], ["/alertas", "Alertas"], ["/crm", "CRM"], ["/inteligencia", "Inteligência comercial"], ["/perfil", "Perfil da empresa"], ["/equipe", "Equipe"], ["/plano", "Plano e uso"], ["/fontes", "Fontes e coleta"], ["/conta", "Minha conta"]] as const;
export function Nav({ alertas, admin }: { alertas: number; admin: boolean }) {
  const p = usePathname();
  return <nav aria-label="Principal" className="flex gap-1 overflow-x-auto lg:flex-col">
    {[...ITENS, ...(admin ? [["/admin", "Administração"] as const] : [])].map(([h, t]) => { const a = p.startsWith(h); return <Link key={h} href={h} aria-current={a ? "page" : undefined}
      className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium ${a ? "bg-white/15 text-white" : "text-[#c3ddd6] hover:bg-white/10 hover:text-white"}`}>{t}{h === "/alertas" && alertas > 0 && <span className="ml-2 rounded bg-white px-1.5 py-0.5 text-xs font-semibold text-marca-escura">{alertas > 99 ? "99+" : alertas}<span className="sr-only"> não lidos</span></span>}</Link>; })}
  </nav>;
}
export const Sair = () => <button className="rounded-md px-3 py-2 text-left text-sm font-medium text-[#c3ddd6] hover:bg-white/10 hover:text-white" onClick={() => api("/api/v1/auth/sair", "POST").finally(() => window.location.assign("/entrar"))}>Sair</button>;

export function TrocarEmpresa({ atual, empresas }: { atual: string; empresas: { tenant_id: string; nome: string }[] }) {
  return <select aria-label="Empresa" value={atual} className="w-full rounded-md border border-white/30 bg-marca-escura px-2 py-1 text-sm text-white lg:mt-2" onChange={(e) => api("/api/v1/empresa", "POST", { id: e.target.value }).then(() => window.location.assign("/painel"), (x: Error) => alert(x.message))}>
    {empresas.map((x) => <option key={x.tenant_id} value={x.tenant_id}>{x.nome}</option>)}</select>;
}
