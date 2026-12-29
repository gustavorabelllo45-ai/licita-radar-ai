import Link from "next/link";
import { notFound } from "next/navigation";
import { diaBrasilia } from "@licita/core";
import { lerCartao, lerEquipe } from "@licita/db";
import { z } from "zod";
import { FichaCartao } from "@/components/crm";
import { dataHora, restante } from "@/lib/format";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Cartão do CRM" };
export default async function Pagina({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigirSessao(), { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const { c, equipe } = await comSessao(s, async (db) => ({ c: await lerCartao(db, id, s.limites.score), equipe: await lerEquipe(db) }));
  if (!c) notFound();
  const r = restante(c.encerramento_propostas);
  return <div className="space-y-6"><Link href="/crm" className="link text-sm">Voltar ao CRM</Link>
    <header className="space-y-2">{c.situacao !== "divulgada" && <span className="rounded bg-critico-claro px-1.5 py-0.5 text-xs font-semibold capitalize text-critico">{c.situacao}</span>}<h1 className="max-w-4xl">{c.objeto}</h1><p className="text-suave">{c.orgao_nome}, {[c.municipio, c.uf].filter(Boolean).join("/")}</p>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-2"><span>Propostas até {dataHora(c.encerramento_propostas)}</span><span className={r.urgente ? "font-semibold text-critico" : "text-suave"}>{r.texto}</span>{c.score != null && <span>Nota {c.score}</span>}<Link className="link" href={`/oportunidades/${c.opportunity_id}`}>Ver edital e análise</Link></p></header>
    <FichaCartao c={c} pessoas={equipe.map(({ user_id, nome }) => ({ user_id, nome }))} eu={s.user_id} edita={s.papel !== "leitor"} hoje={diaBrasilia(new Date())} /></div>;
}
