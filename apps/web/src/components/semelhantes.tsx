import Link from "next/link";
import { lerCobertura, lerContratos, lerMercado, lerPerfil, type Db } from "@licita/db";
import { termosDoObjeto } from "@licita/core";
import { brl, brlCurto, data, numero } from "@/lib/format";
import { termosDoPerfil } from "@/lib/mercado";
import { Faixa, Fora, Origem } from "./mercado";

/** Semelhança pelos termos do perfil reconhecidos no objeto, como na nota: critério visível, nunca uma nota sem explicação. */
export async function compararOportunidade(db: Db, tenant: string, id: string) {
  const { dados } = await lerPerfil(db, tenant), o = (await db.query("select orgao_cnpj, objeto from opportunities where id=$1", [id])).rows[0] as { orgao_cnpj: string | null; objeto: string } | undefined;
  const termos = o ? termosDoObjeto(termosDoPerfil(dados), o.objeto) : [], orgao = o?.orgao_cnpj ?? null, r = { termos, excluir: dados.termosExcluidos ?? [] };
  return { termos, orgao, cobertura: await lerCobertura(db), geral: termos.length ? await lerMercado(db, r) : null, recentes: termos.length ? await lerContratos(db, r, "recentes", 5) : [], noOrgao: orgao ? await lerMercado(db, { orgao, ...(termos.length && r) }) : null };
}
export function Semelhantes({ dados: d, estimado }: { dados: Awaited<ReturnType<typeof compararOportunidade>> | null; estimado: number | null }) {
  if (!d) return <section className="cartao p-4"><h2>Contratações semelhantes</h2><p className="mt-2 text-suave">Vencedores e valores de contratos parecidos fazem parte do plano Premium. <Link className="link" href="/plano">Ver planos</Link></p></section>;
  const k = d.geral?.kpis, q = encodeURIComponent(d.termos.join(", "));
  return <section className="cartao space-y-4 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2>Contratações semelhantes</h2>{!!k?.contratos && <Link className="link text-sm" href={`/inteligencia?q=${q}`}>Ver análise completa</Link>}</div>
    {!d.termos.length ? <p className="text-suave">Nenhum serviço, produto ou palavra-chave seu foi reconhecido no objeto, então não há base para comparar. <Link className="link" href="/perfil">Revisar perfil</Link></p> : !k?.contratos ? <p className="text-suave">Nenhum contrato com {d.termos.map((t) => `“${t}”`).join(", ")} no período coletado.</p> : <>
      <p className="text-sm">{numero(k.contratos)} contratos com {d.termos.map((t) => `“${t}”`).join(" ou ")} no objeto, em todo o país.</p>
      {k.mediana != null && k.contratos - k.sem_valor >= 5 ? <Faixa min={k.menor!} p25={k.p25!} mediana={k.mediana} p75={k.p75!} max={k.maior!} marca={estimado} /> : <p className="text-sm text-suave">Há menos de cinco contratos com valor: pouco para mostrar uma faixa.</p>}
      <p className="text-sm text-suave">São valores totais de contratos com prazos e quantidades diferentes. Servem de contexto e não indicam o preço de mercado atual.</p>
      <ul className="divide-y divide-linha border-t border-linha text-sm">{d.recentes.map((c) => <li key={c.numero_controle} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3"><p className="line-clamp-2">{c.objeto}</p><p className="text-right font-semibold">{brl(c.valor)}</p><p className="text-suave">{c.fornecedor_nome}, para {c.orgao_nome}{c.uf && ` (${c.uf})`}, publicado em {data(c.publicado_em)}</p><p className="text-right"><Fora controle={c.numero_controle}>Fonte</Fora></p></li>)}</ul></>}
    {d.noOrgao && d.orgao && <div className="border-t border-linha pt-3 text-sm"><h3 className="font-semibold">Neste órgão</h3>{d.noOrgao.kpis.contratos ? <><p className="mt-1">{numero(d.noOrgao.kpis.contratos)} {d.noOrgao.kpis.contratos === 1 ? "contrato" : "contratos"}{d.termos.length ? " com estes termos" : ""}, somando {brlCurto(d.noOrgao.kpis.valor)}. <Link className="link" href={`/inteligencia?orgao=${d.orgao}`}>Histórico do órgão</Link></p><ul className="mt-2 space-y-1">{d.noOrgao.fornecedores.slice(0, 3).map((f) => <li key={f.id} className="flex justify-between gap-3"><span className="truncate">{f.nome}</span><span className="shrink-0 text-suave">{numero(f.contratos)} {f.contratos === 1 ? "contrato" : "contratos"}</span></li>)}</ul></> : <p className="mt-1 text-suave">Nenhum contrato{d.termos.length ? " com estes termos" : ""} no período coletado.</p>}</div>}
    <Origem c={d.cobertura} /></section>;
}
