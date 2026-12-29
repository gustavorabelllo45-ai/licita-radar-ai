import Link from "next/link";
import { descreverMudanca, TIPOS_ALERTA, type TipoAlerta } from "@licita/core";
import { lerAlertas, meuEmailDevolvido } from "@licita/db";
import { LerTodos } from "@/components/alertas";
import { Nota } from "@/components/oportunidade";
import { SeloAlerta } from "@/components/selo-alerta";
import { brl, dataHora, numero, restante } from "@/lib/format";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Alertas" };
const POR_PAGINA = 30;

export default async function Pagina({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await exigirSessao(), q = await searchParams;
  const tipo = typeof q.tipo === "string" && q.tipo in TIPOS_ALERTA ? q.tipo as TipoAlerta : undefined, naoLidos = q.naoLidos === "true", pagina = Math.min(1000, Math.max(1, Number.parseInt(String(q.pagina ?? 1), 10) || 1));
  const [{ total, itens }, devolvido] = await comSessao(s, async (db) => [await lerAlertas(db, s.limites.score, { tipo, naoLidos, pagina, porPagina: POR_PAGINA }), await meuEmailDevolvido(db)] as const);
  const url = (m: { tipo?: string; naoLidos?: boolean; pagina?: number }) => { const x = { tipo, naoLidos, ...m }, u = new URLSearchParams(); if (x.tipo) u.set("tipo", x.tipo); if (x.naoLidos) u.set("naoLidos", "true"); if (x.pagina && x.pagina > 1) u.set("pagina", String(x.pagina)); return `/alertas${u.size ? `?${u}` : ""}`; };
  const filtro = (t: string, h: string, a: boolean) => <Link key={t} href={h} aria-current={a ? "true" : undefined} className={`whitespace-nowrap rounded-md border px-3 py-1.5 text-sm font-medium ${a ? "border-marca bg-marca text-white" : "border-linha bg-papel hover:bg-fundo"}`}>{t}</Link>;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h1>Alertas</h1><div className="flex flex-wrap items-start gap-2">{itens.some((i) => !i.lida_em) && <LerTodos />}<Link className="botao-2" href="/alertas/preferencias">Preferências</Link></div></div>
    {devolvido && <p role="alert" className="rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta">Seu e-mail devolveu nossas mensagens, e os alertas por e-mail estão parados. <Link className="link" href="/alertas/preferencias">Resolver nas preferências</Link></p>}
    <nav aria-label="Filtrar alertas" className="flex gap-2 overflow-x-auto pb-1">{filtro("Todos", url({ tipo: undefined, naoLidos: false }), !tipo && !naoLidos)}{filtro("Não lidos", url({ naoLidos: !naoLidos }), naoLidos)}{(Object.entries(TIPOS_ALERTA) as [TipoAlerta, string][]).map(([k, t]) => filtro(t, url({ tipo: tipo === k ? undefined : k }), tipo === k))}</nav>
    <section className="cartao" aria-label="Alertas">{itens.length ? <ul className="divide-y divide-linha">{itens.map((a) => { const r = restante(a.encerramento_propostas); return <li key={a.id} className={`relative flex gap-4 px-4 py-4 hover:bg-[#f8faf9] ${a.lida_em ? "" : "bg-[#f7fbf9]"}`}>
      <Nota score={a.score} classe={a.classificacao} />
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-3 gap-y-1"><SeloAlerta a={a} />{!a.lida_em && <span className="text-xs font-semibold text-marca">Não lido</span>}<span className="text-xs text-suave">{dataHora(a.criado_em)}</span></div>
        <Link href={a.dados.cartao ? `/crm/${a.dados.cartao}` : `/oportunidades/${a.opportunity_id}`} className={`mt-1 line-clamp-2 after:absolute after:inset-0 hover:text-marca ${a.lida_em ? "" : "font-semibold"}`}>{a.dados.titulo ?? a.objeto}</Link>
        {a.dados.titulo && <p className="mt-1 text-sm">Vence em {a.dados.vence?.split("-").reverse().join("/")}. {a.objeto}</p>}
        {a.dados.campos && descreverMudanca(a.dados.campos).map((m) => <p key={m} className="mt-1 break-words text-sm">{m}</p>)}
        <p className="mt-1 text-sm text-suave">{a.orgao_nome}{a.uf ? `, ${[a.municipio, a.uf].filter(Boolean).join("/")}` : ""}</p>
        <p className="mt-1 flex flex-wrap gap-x-3 text-sm"><span>{a.valor_estimado == null ? "Valor não informado" : brl(a.valor_estimado)}</span><span className={r.urgente ? "font-semibold text-critico" : "text-suave"}>{r.texto}</span></p></div></li>; })}</ul>
      : <p className="p-6 text-suave">{tipo || naoLidos ? "Nenhum alerta com este filtro." : <>Nenhum alerta ainda. Avisamos aqui quando surgir uma licitação compatível ou quando uma delas mudar. <Link className="link" href="/perfil">Revisar perfil da empresa</Link></>}</p>}</section>
    {total > POR_PAGINA && <div className="flex items-center justify-between text-sm"><span className="text-suave">Página {pagina} de {numero(Math.ceil(total / POR_PAGINA))}</span><div className="flex gap-2">{pagina > 1 && <Link className="botao-2" href={url({ pagina: pagina - 1 })}>Anterior</Link>}{pagina * POR_PAGINA < total && <Link className="botao-2" href={url({ pagina: pagina + 1 })}>Próxima</Link>}</div></div>}
  </div>;
}
