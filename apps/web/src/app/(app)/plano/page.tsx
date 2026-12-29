import { lerConsumo, lerPlanos, pedidoDePlano, STATUS_ASSINATURA, type Plano } from "@licita/db";
import { PedirPlano } from "@/components/plano";
import { brl, data, numero } from "@/lib/format";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Plano e uso" };
const itens = ({ limites: l }: Plano) => [`${numero(l.usuarios)} ${l.usuarios === 1 ? "usuário" : "usuários"}`, l.estados == null ? "Alertas de todos os estados" : `Alertas de ${l.estados} ${l.estados === 1 ? "estado" : "estados"}`, l.score ? "Nota de compatibilidade explicada" : "Busca sem nota de compatibilidade", l.analises_mes ? `${numero(l.analises_mes)} análises de edital por mês` : "Sem análise de edital por IA", l.whatsapp ? "Alertas por e-mail e WhatsApp" : "Alertas por e-mail", l.crm_cartoes == null ? "CRM sem limite de licitações" : `CRM com até ${numero(l.crm_cartoes)} licitações ativas`, ...(l.inteligencia ? ["Inteligência comercial: vencedores, órgãos e contratos a vencer", "Histórico de preços homologados e planilha para baixar"] : [])];
function Uso({ t, v, max, d }: { t: string; v: number; max: number | undefined; d?: string }) {
  const p = max ? Math.min(100, (v / max) * 100) : 0, cheio = max != null && v >= max;
  return <div><div className="flex justify-between gap-2 text-sm"><span>{t}</span><span className="font-semibold">{numero(v)}{max == null ? "" : ` de ${numero(max)}`}</span></div>
    {max == null ? <p className="mt-1 text-sm text-suave">Sem limite</p> : <div className="mt-2 h-2 overflow-hidden rounded bg-r1" role="img" aria-label={`${Math.round(p)}% usado`}><div className={`h-full ${cheio && max > 0 ? "bg-alerta" : "bg-marca"}`} style={{ width: `${p}%` }} /></div>}{d && <p className="mt-1 text-sm text-suave">{d}</p>}</div>;
}
export default async function Pagina() {
  const s = await exigirSessao(), { planos, uso, pedido } = await comSessao(s, async (db) => ({ planos: await lerPlanos(db), uso: await lerConsumo(db), pedido: await pedidoDePlano(db) }));
  const nome = (c: string) => planos.find((p) => p.code === c)?.nome ?? c, l = s.limites;
  return <div className="space-y-6"><h1>Plano e uso</h1>
    <section className="cartao p-4 lg:p-6"><div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-xl">Plano {nome(s.plano)}</h2><p className="text-sm text-suave">{STATUS_ASSINATURA[s.assinatura]}{s.assinatura === "teste" && s.periodo_ate && ` até ${data(s.periodo_ate)}`}</p></div>
      <div className="mt-5 grid gap-6 sm:grid-cols-3"><Uso t="Usuários" v={uso.usuarios + uso.convites} max={l.usuarios} d={uso.convites ? `${uso.convites} ${uso.convites === 1 ? "convite pendente" : "convites pendentes"}` : undefined} /><Uso t="Análises de edital neste mês" v={uso.analises} max={l.analises_mes ?? 0} /><Uso t="Licitações ativas no CRM" v={uso.cartoes} max={l.crm_cartoes} /></div></section>
    {pedido && <p className="rounded-md bg-marca-clara px-4 py-3">Recebemos o pedido do plano {nome(pedido)}. Nada é cobrado por aqui: entraremos em contato para combinar a mudança.</p>}
    <section aria-label="Planos" className="grid gap-4 lg:grid-cols-3">{planos.map((p) => <div key={p.code} className={`cartao flex flex-col p-5 ${p.code === s.plano ? "border-marca" : ""}`}><h2 className="text-lg">{p.nome}</h2><p className="mt-1">{p.preco_mensal == null ? <span className="text-suave">Preço a definir</span> : <><span className="text-2xl font-semibold">{brl(p.preco_mensal)}</span> <span className="text-sm text-suave">por mês</span></>}</p>
      <ul className="my-4 flex-1 space-y-2 text-sm">{itens(p).map((i) => <li key={i}>{i}</li>)}</ul>
      {p.code === s.plano && s.assinatura === "ativa" ? <p className="text-sm font-semibold text-marca">Seu plano atual</p> : p.code === pedido ? <p className="text-sm font-semibold text-marca">Pedido enviado</p> : s.papel === "owner" && !s.is_demo ? <PedirPlano code={p.code} nome={p.nome} /> : <p className="text-sm text-suave">{s.is_demo ? "Indisponível na demonstração" : "O dono da conta pode pedir a mudança"}</p>}</div>)}</section></div>;
}
