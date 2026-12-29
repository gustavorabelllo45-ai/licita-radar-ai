import Link from "next/link";
import { lerEquipe, lerQuadro } from "@licita/db";
import { FiltroResponsavel, Quadro } from "@/components/crm";
import { brlCurto, numero } from "@/lib/format";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "CRM" };
export default async function Pagina({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const s = await exigirSessao(), q = await searchParams, equipe = await comSessao(s, lerEquipe), responsavel = equipe.find((e) => e.user_id === q.responsavel)?.user_id;
  const { cartoes, resumo: r, totais } = await comSessao(s, (db) => lerQuadro(db, s.limites.score, responsavel)), decididas = r.ganhas + r.perdidas, atrasadas = cartoes.reduce((n, c) => n + (c.etapa === "perdida" || c.etapa === "descartada" ? 0 : c.tarefas_atrasadas), 0), limite = s.limites.crm_cartoes;
  const kpis = [["Em andamento", numero(r.ativos), limite == null || responsavel ? "licitações ativas" : `de ${numero(limite)} no seu plano`], ["Valor em disputa", brlCurto(r.valor), "proposta ou estimativa do órgão"], ["Taxa de vitória", decididas ? `${Math.round((r.ganhas / decididas) * 100)}%` : "Sem dados", `${numero(r.ganhas)} ${r.ganhas === 1 ? "ganha" : "ganhas"} e ${numero(r.perdidas)} ${r.perdidas === 1 ? "perdida" : "perdidas"}`], ["Tarefas em atraso", numero(atrasadas), "vencidas e não concluídas"]];
  const pessoas = equipe.map(({ user_id, nome }) => ({ user_id, nome }));
  return <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1>CRM de licitações</h1><div className="flex flex-wrap gap-2">{equipe.length > 1 && <FiltroResponsavel pessoas={pessoas} atual={responsavel ?? ""} />}<Link className="botao" href="/oportunidades">Buscar licitações</Link></div></div>
    <dl className="cartao grid grid-cols-2 gap-px overflow-hidden bg-linha lg:grid-cols-4">{kpis.map(([t, v, d], i) => <div key={t} className="bg-papel p-4"><dt className="text-sm text-suave">{t}</dt><dd className={`mt-1 text-2xl font-semibold tracking-tight ${i === 3 && atrasadas ? "text-critico" : ""}`}>{v}</dd><dd className="mt-1 text-sm text-suave">{d}</dd></div>)}</dl>
    {cartoes.length === 0 && !responsavel && <p className="cartao p-4 text-suave">Nenhuma licitação no CRM. Abra uma oportunidade e escolha &quot;Acompanhar no CRM&quot;.</p>}
    <Quadro inicial={cartoes} totais={totais} pessoas={pessoas} edita={s.papel !== "leitor"} /></div>;
}
