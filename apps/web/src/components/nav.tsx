"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
const ITENS = [["/painel", "Painel"], ["/oportunidades", "Oportunidades"], ["/alertas", "Alertas"], ["/perfil", "Perfil da empresa"], ["/fontes", "Fontes e coleta"]] as const;
export function Nav({ alertas }: { alertas: number }) {
  const p = usePathname();
  return <nav aria-label="Principal" className="flex gap-1 overflow-x-auto lg:flex-col">
    {ITENS.map(([h, t]) => { const a = p.startsWith(h); return <Link key={h} href={h} aria-current={a ? "page" : undefined}
      className={`whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium ${a ? "bg-white/15 text-white" : "text-[#c3ddd6] hover:bg-white/10 hover:text-white"}`}>{t}{h === "/alertas" && alertas > 0 && <span className="ml-2 rounded bg-white px-1.5 py-0.5 text-xs font-semibold text-marca-escura">{alertas > 99 ? "99+" : alertas}<span className="sr-only"> não lidos</span></span>}</Link>; })}
  </nav>;
}
export const Sair = () => <button className="rounded-md px-3 py-2 text-left text-sm font-medium text-[#c3ddd6] hover:bg-white/10 hover:text-white" onClick={() => api("/api/v1/auth/sair", "POST").finally(() => window.location.assign("/entrar"))}>Sair</button>;
