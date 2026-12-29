import { estadoColeta } from "@licita/db";
import { data, dataHora, FONTES, numero } from "@/lib/format";
import { comSessao, exigirSessao } from "@/lib/server";
export const metadata = { title: "Fontes e coleta" };
const STREAM: Record<string, string> = { proposta: "Abertas", atualizacao: "Atualizações", publicacao: "Publicações" };
export default async function Fontes() {
  const c = await comSessao(await exigirSessao(), estadoColeta);
  return <div className="space-y-6"><h1>Fontes e coleta</h1>
    <p className="max-w-prose text-suave">Os dados reais vêm das APIs públicas do PNCP e do Compras.gov.br. Uma falha interrompe a janela e a próxima execução continua da mesma página.</p>
    {c.resumo.length > 0 && <div className="grid gap-4 md:grid-cols-2">{c.resumo.map((r) => <section key={r.source} className="cartao p-4"><h2>{FONTES[r.source] ?? r.source}</h2><dl className="mt-2 space-y-1 text-sm">
      {[["Último sucesso", r.ultimo_sucesso ? dataHora(r.ultimo_sucesso) : "Nenhum"], ["Novas em 24 h", numero(r.novos_24h)], ["Falhas em 24 h", numero(r.falhas_24h)]].map(([t, v]) => <div key={t} className="flex justify-between"><dt className="text-suave">{t}</dt><dd className="font-medium">{v}</dd></div>)}</dl></section>)}</div>}
    <section className="cartao"><h2 className="border-b border-linha px-4 py-3">Últimas execuções</h2>{c.execucoes.length ? <div className="overflow-x-auto"><table className="w-full min-w-3xl text-sm"><thead className="text-left text-suave"><tr>{["Início", "Fonte", "Consulta", "Janela", "Recebidos", "Novos", "Alterados", "Resultado"].map((h) => <th key={h} scope="col" className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
      <tbody>{c.execucoes.map((e, i) => <tr key={i} className="border-t border-linha align-top"><td className="whitespace-nowrap px-4 py-2">{dataHora(e.iniciado_em)}</td><td className="px-4 py-2">{FONTES[e.source]}</td><td className="px-4 py-2">{STREAM[e.stream]}{e.modalidade != null && `, mod. ${e.modalidade}`}{e.uf && `, ${e.uf}`}</td><td className="whitespace-nowrap px-4 py-2">{data(`${e.janela_inicio}T12:00:00Z`)} a {data(`${e.janela_fim}T12:00:00Z`)}</td><td className="px-4 py-2">{numero(e.recebidos)}</td><td className="px-4 py-2">{numero(e.novos)}</td><td className="px-4 py-2">{numero(e.alterados)}</td>
        <td className="px-4 py-2">{e.status === "falha" ? <details><summary className="font-medium text-critico">Falhou</summary><p className="mt-1 max-w-xs break-words text-suave">{e.erro}</p></details> : e.status === "sucesso" ? <>Concluída{e.invalidos > 0 && <span className="text-alerta">, {e.invalidos} ilegíveis</span>}</> : "Em andamento"}</td></tr>)}</tbody></table></div>
      : <p className="p-4 text-suave">Nenhuma coleta executada ainda. Ela começa quando o worker é iniciado.</p>}</section></div>;
}
