import Link from "next/link";
import { lerAlertas, lerPerfil, painel } from "@licita/db";
import { Barras, Evolucao, MapaUf } from "@/components/graficos";
import { SeloAlerta } from "@/components/selo-alerta";
import { Linha, Selo } from "@/components/oportunidade";
import { brlCurto, dataHora, numero } from "@/lib/format";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Painel" };

export default async function Painel() {
  const s = await exigirSessao();
  const { p, perfil, alertas } = await comSessao(s, async (db) => ({ p: await painel(db, s.limites.score), perfil: await lerPerfil(db, s.tenant_id), alertas: (await lerAlertas(db, s.limites.score, { naoLidos: true, pagina: 1, porPagina: 5 })).itens }));
  const k = p.kpis;
  const semPerfil = !perfil.dados.servicos?.length && !perfil.dados.palavrasChave?.length;
  const kpis = [
    ...(s.limites.score ? [{ t: "Compatíveis", v: numero(k.compativeis!), d: `${brlCurto(k.valor_compativel!)} estimados`, h: "/oportunidades?scoreMin=60" },
      { t: "Compatíveis a vencer", v: numero(k.compativeis_prazo!), d: "nos próximos 7 dias", h: "/oportunidades?scoreMin=60&ordem=prazo" }] : []),
    { t: "Abertas", v: numero(k.abertas!), d: `${numero(k.prazo_proximo!)} encerram em 7 dias`, h: "/oportunidades" },
    { t: "Publicadas hoje", v: numero(k.novas_hoje!), d: "ainda abertas", h: "/oportunidades?ordem=recentes" },
    { t: "Valor em aberto", v: brlCurto(k.valor_total!), d: k.sem_valor ? `${numero(k.sem_valor)} sem valor informado` : "soma informada pelos órgãos", h: "/oportunidades?ordem=valor" },
  ];
  return <div className="space-y-6">
    <h1>Painel</h1>
    {semPerfil && <div className="cartao flex flex-wrap items-center justify-between gap-3 border-marca bg-marca-clara p-4"><p>Diga o que sua empresa faz e onde atua para receber notas de compatibilidade.</p><Link className="botao" href="/perfil">Completar perfil</Link></div>}
    <dl className="cartao grid grid-cols-2 gap-px overflow-hidden bg-linha lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
      {kpis.map((x, i) => <div key={x.t} className={`relative bg-papel p-4 hover:bg-[#f8faf9] ${i === kpis.length - 1 && kpis.length % 2 ? "col-span-2 lg:col-span-1" : ""}`}>
        <dt className="text-sm text-suave"><Link className="after:absolute after:inset-0" href={x.h}>{x.t}</Link></dt><dd className="mt-1 text-3xl font-semibold tracking-tight">{x.v}</dd><dd className="mt-1 text-sm text-suave">{x.d}</dd></div>)}
    </dl>
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
      <section className="cartao"><div className="flex items-center justify-between border-b border-linha px-4 py-3"><h2>Melhores oportunidades abertas</h2><Link className="link text-sm" href="/oportunidades">Ver todas</Link></div>
        {p.destaques.length ? <ul className="divide-y divide-linha">{p.destaques.map((o) => <Linha key={o.id} o={o} />)}</ul>
          : <p className="p-4 text-suave">{s.limites.score ? "Nenhuma oportunidade avaliada ainda. As notas aparecem depois da primeira coleta e do perfil preenchido." : "As notas de compatibilidade fazem parte do plano Pro."}</p>}</section>
      <div className="space-y-6"><section className="cartao"><div className="flex items-center justify-between border-b border-linha px-4 py-3"><h2>Alertas não lidos</h2><Link className="link text-sm" href="/alertas">Ver todos</Link></div>
        {alertas.length ? <ul className="divide-y divide-linha">{alertas.map((a) => <li key={a.id} className="relative px-4 py-3 hover:bg-[#f8faf9]"><div className="flex items-center justify-between gap-2"><SeloAlerta a={a} /><span className="text-xs text-suave">{dataHora(a.criado_em)}</span></div>
          <Link href={a.dados.cartao ? `/crm/${a.dados.cartao}` : `/oportunidades/${a.opportunity_id}`} className="mt-1 line-clamp-2 text-sm after:absolute after:inset-0">{a.dados.titulo ?? a.objeto}</Link></li>)}</ul> : <p className="p-4 text-suave">Nenhum alerta novo.</p>}</section>
      <section className="cartao"><h2 className="border-b border-linha px-4 py-3">Alterações recentes</h2>
        {p.mudancas.length ? <ul className="divide-y divide-linha">{p.mudancas.map((m, i) => <li key={i} className="relative px-4 py-3 hover:bg-[#f8faf9]"><div className="flex items-center justify-between gap-2"><Selo tipo={m.tipo} /><span className="text-xs text-suave">{dataHora(m.detectado_em)}</span></div>
          <Link href={`/oportunidades/${m.id}`} className="mt-1 line-clamp-2 text-sm after:absolute after:inset-0">{m.objeto}</Link></li>)}</ul> : <p className="p-4 text-suave">Nenhuma retificação, suspensão ou mudança de prazo detectada.</p>}</section></div>
    </div>
    <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,2.5fr)_minmax(0,2.5fr)]">
      <section className="cartao p-4 xl:row-span-2"><h2 className="mb-4">Abertas por estado</h2><MapaUf dados={p.porUf} /></section>
      <section className="cartao p-4 xl:col-span-2"><h2 className="mb-4">Publicadas nos últimos 30 dias</h2><Evolucao dados={p.evolucao} /></section>
      <section className="cartao p-4"><h2 className="mb-4">Abertas por modalidade</h2><Barras dados={p.porModalidade} /></section>
      <section className="cartao p-4"><h2 className="mb-4">Órgãos com mais licitações abertas</h2><Barras dados={p.orgaos} href={(g) => `/oportunidades?orgao=${encodeURIComponent(g.nome)}`} /></section>
    </div>
  </div>;
}
