import Link from "next/link";
import { lerPerfil, lerPreferencias, meuEmailDevolvido } from "@licita/db";
import { FormAlertas } from "@/components/alertas";
import { dataHora } from "@/lib/format";
import { canaisAtivos, comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Preferências de alertas" };
const STATUS: Record<string, string> = { pendente: "Na fila", enviando: "Enviando", enviada: "Enviado", entregue: "Entregue", lida: "Lido", falha: "Não entregue", cancelada: "Cancelado" };
export default async function Pagina() {
  const s = await exigirSessao(), [[p, perfil, devolvido], canais] = await Promise.all([comSessao(s, async (db) => [await lerPreferencias(db), await lerPerfil(db, s.tenant_id), await meuEmailDevolvido(db)] as const), canaisAtivos()]);
  const limite = s.limites.estados, monitorados = limite ? perfil.dados.estados?.slice(0, limite) ?? [] : [];
  return <div className="space-y-6"><div><Link href="/alertas" className="link text-sm">Voltar aos alertas</Link><h1 className="mt-2">Preferências de alertas</h1><p className="mt-1 text-suave">Valem só para o seu usuário.</p>
    {limite != null && <p className="mt-3 rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta">{monitorados.length ? `Seu plano monitora ${limite} ${limite === 1 ? "estado" : "estados"}: ${monitorados.join(", ")}. Vale a ordem do ` : `Seu plano monitora ${limite} ${limite === 1 ? "estado" : "estados"}, e nenhum foi escolhido: você não receberá avisos de novas licitações. Escolha no `}<Link className="link" href="/perfil">perfil da empresa</Link>.</p>}</div>
    <FormAlertas inicial={p.prefs} email={{ endereco: s.email, confirmado: s.email_verificado, devolvido }} whatsapp={p.whatsapp && { telefone: p.whatsapp.telefone, confirmado: !!p.whatsapp.confirmado_em, aguardando: !!p.whatsapp.aguardando }} canais={canais} demo={s.is_demo} planoWhatsapp={!!s.limites.whatsapp} comScore={s.limites.score} />
    <section className="cartao"><h2 className="border-b border-linha px-4 py-3">Últimos envios</h2>{p.envios.length ? <ul className="divide-y divide-linha text-sm">{p.envios.map((e, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4 px-4 py-3"><span>{e.canal === "email" ? "E-mail" : "WhatsApp"}, {e.resumo ? "resumo do dia" : "aviso"} com {e.quantidade} {e.quantidade === 1 ? "alerta" : "alertas"}</span><span className={e.status === "falha" ? "font-medium text-critico" : "text-suave"}>{STATUS[e.status]}, {dataHora(e.em)}</span></li>)}</ul> : <p className="p-4 text-suave">Nenhuma mensagem enviada ainda.</p>}</section></div>;
}
