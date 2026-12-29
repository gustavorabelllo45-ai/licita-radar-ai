import Link from "next/link";
import { notFound } from "next/navigation";
import { CAMPOS_MUDANCA, conferirDocumentos, diaBrasilia, mostrarValor, type Resultado } from "@licita/core";
import { alertasDaOportunidade, cartaoDaOportunidade, detalharOportunidade, lerAnalise, lerPerfil } from "@licita/db";
import { z } from "zod";
import { Semelhantes, compararOportunidade } from "@/components/semelhantes";
import { Clausulas, Documentos, DocumentosExigidos, PainelAnalise } from "@/components/analise";
import { Acompanhar } from "@/components/crm";
import { MarcarLidos } from "@/components/alertas";
import { Nota, Selo } from "@/components/oportunidade";
import { brl, CLASSES, data, dataHora, FONTES, numero, restante } from "@/lib/format";
import { comSessao, exigirSessao, iaAtiva } from "@/lib/server";
export const metadata = { title: "Licitação" };

const ESTADO = { atendido: ["Atendido", "text-marca"], parcial: ["Parcial", "text-alerta"], nao_atendido: ["Não atendido", "text-critico"], sem_informacao: ["Sem informação", "text-suave"] } as const;

export default async function Detalhe({ params }: { params: Promise<{ id: string }> }) {
  const s = await exigirSessao();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [{ o, cartao, analise, certidoes, naoLidos, mercado }, ativa] = await Promise.all([comSessao(s, async (db) => ({
    o: await detalharOportunidade(db, id, s.limites.score), analise: await lerAnalise(db, id, s.tenant_id), cartao: await cartaoDaOportunidade(db, id), naoLidos: await alertasDaOportunidade(db, id), certidoes: (await lerPerfil(db, s.tenant_id)).dados.certidoes ?? [], mercado: s.limites.inteligencia ? await compararOportunidade(db, s.tenant_id, id) : null })), iaAtiva()]);
  if (!o) notFound();
  const ate = diaBrasilia(new Date(Math.max(Date.now(), o.encerramento_propostas?.getTime() ?? 0)));
  const aberta = !o.encerramento_propostas || o.encerramento_propostas > new Date();
  const det = o.detalhes as Pick<Resultado, "criterios" | "avisos"> | null;
  const r = restante(o.encerramento_propostas);
  const fatos = [["Encerramento das propostas", dataHora(o.encerramento_propostas)], ["Abertura das propostas", dataHora(o.abertura_propostas)], ["Valor estimado", brl(o.valor_estimado)], ["Publicação", data(o.publicado_em)],
    ["Modalidade", o.modalidade], ["Modo de disputa", o.modo_disputa ?? "Não informado"], ["Registro de preços", o.srp == null ? "Não informado" : o.srp ? "Sim" : "Não"], ["Unidade", o.unidade_nome ?? "Não informado"], ["Processo", o.processo ?? "Não informado"], ["Controle PNCP", o.numero_controle_pncp ?? "Não informado"]];
  return <div className="space-y-6">
    {naoLidos.length > 0 && <MarcarLidos ids={naoLidos} />}
    <Link href="/oportunidades" className="link text-sm">Voltar às oportunidades</Link>
    <header className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm text-suave"><span>{[o.municipio, o.uf].filter(Boolean).join("/")}</span><span>{o.modalidade}</span>
        {o.situacao !== "divulgada" && <span className="rounded bg-critico-claro px-1.5 py-0.5 text-xs font-semibold capitalize text-critico">{o.situacao}</span>}</div>
      <h1 className="max-w-4xl">{o.objeto}</h1><p className="text-suave">{o.orgao_nome}</p>
      <div className="flex flex-wrap items-center gap-3"><Acompanhar oportunidade={o.id} cartao={cartao ?? null} edita={s.papel !== "leitor"} />{o.link_oficial && <a className="botao-2" href={o.link_oficial} target="_blank" rel="noopener noreferrer">Abrir no PNCP</a>}
        {o.link_sistema_origem && <a className="botao-2" href={o.link_sistema_origem} target="_blank" rel="noopener noreferrer">Sistema de origem</a>}<span className={r.urgente ? "font-semibold text-critico" : "text-suave"}>{r.texto}</span></div>
    </header>
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
      <div className="space-y-6">
        <section className="cartao p-4"><h2>Compatibilidade</h2>
          {det ? <><div className="mt-3 flex items-center gap-4"><Nota score={o.score} classe={o.classificacao} grande /><div><p className="font-semibold">{CLASSES[o.classificacao]}</p><p className="text-sm text-suave">{o.confianca}% dos critérios puderam ser avaliados com os dados disponíveis.</p></div></div>
            <div className="mt-4 flex gap-0.5" aria-hidden>{det.criterios.map((c) => <div key={c.id} style={{ flex: c.maximo }} title={c.nome} className={`h-3 overflow-hidden rounded-sm ${c.estado === "sem_informacao" ? "tracejado" : "bg-r1"}`}>{c.estado !== "sem_informacao" && <div className="h-full bg-marca" style={{ width: `${(c.pontos / c.maximo) * 100}%` }} />}</div>)}</div>
            {det.avisos.map((a) => <p key={a} className="mt-3 rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta">{a}</p>)}
            <ul className="mt-3 divide-y divide-linha">{det.criterios.map((c) => <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-3"><p className="font-medium">{c.nome}</p><p className="text-right font-semibold">{numero(c.pontos)}<span className="font-normal text-suave"> / {c.maximo}</span></p>
              <p className="text-sm text-suave">{c.justificativa}</p><p className={`text-right text-sm font-medium ${ESTADO[c.estado][1]}`}>{ESTADO[c.estado][0]}</p></li>)}</ul>
            <p className="mt-2 text-sm text-suave">Critérios sem informação contam metade dos pontos. A nota indica compatibilidade comercial e não atesta habilitação jurídica ou técnica.</p></>
            : <p className="mt-2 text-suave">{s.limites.score ? "Nota ainda não calculada para esta licitação." : "As notas de compatibilidade fazem parte do plano Pro."}</p>}
        </section>
        <Semelhantes dados={mercado} estimado={o.valor_estimado} />
        <PainelAnalise id={id} dados={analise} limite={s.limites.analises_mes ?? 0} ativa={ativa} demo={s.is_demo} aberta={aberta} />
        {o.documentos_exigidos?.length > 0 && <DocumentosExigidos itens={conferirDocumentos(o.documentos_exigidos, certidoes, ate)} temCadastro={certidoes.length > 0} />}
        <Clausulas documentos={o.documentos} />
        {o.itens.length > 0 && <section className="cartao"><h2 className="border-b border-linha px-4 py-3">Itens ({numero(o.itens.length)})</h2><div className="overflow-x-auto"><table className="w-full min-w-xl text-sm"><thead className="text-left text-suave"><tr><th scope="col" className="px-4 py-2 font-medium">Item</th><th scope="col" className="py-2 font-medium">Descrição</th><th scope="col" className="px-4 py-2 text-right font-medium">Quantidade</th><th scope="col" className="px-4 py-2 text-right font-medium">Total estimado</th></tr></thead>
          <tbody>{o.itens.map((i: any) => <tr key={i.numero} className="border-t border-linha align-top"><td className="px-4 py-2">{i.numero}</td><td className="py-2">{i.descricao}</td><td className="whitespace-nowrap px-4 py-2 text-right">{i.quantidade != null ? numero(i.quantidade) : ""} {i.unidade}</td><td className="whitespace-nowrap px-4 py-2 text-right">{brl(i.valor_total)}</td></tr>)}</tbody></table></div></section>}
        {o.informacao_complementar && <section className="cartao p-4"><h2>Informação complementar</h2><p className="mt-2 whitespace-pre-line text-sm">{o.informacao_complementar}</p></section>}
      </div>
      <div className="space-y-6">
        <section className="cartao p-4"><h2>Dados da licitação</h2><dl className="mt-2 divide-y divide-linha text-sm">{fatos.map(([t, v]) => <div key={t} className="flex justify-between gap-4 py-2"><dt className="shrink-0 text-suave">{t}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div>)}</dl></section>
        <Documentos documentos={o.documentos} detalhado={!!o.detalhado_em} />
        <section className="cartao p-4"><h2>Histórico de alterações</h2>{o.mudancas.length ? <ul className="mt-2 divide-y divide-linha text-sm">{o.mudancas.map((m: any, i: number) => <li key={i} className="space-y-1 py-3"><p className="flex items-center justify-between"><Selo tipo={m.tipo} /><span className="text-suave">{dataHora(m.detectado_em)}</span></p>
          {Object.entries(m.campos as Record<string, { de: unknown; para: unknown }>).map(([c, x]) => <p key={c} className="break-words"><span className="text-suave">{CAMPOS_MUDANCA[c] ?? c}: </span>{x.de != null && <><del className="text-suave">{mostrarValor(c, x.de)}</del> </>}<ins className="font-medium no-underline">{mostrarValor(c, x.para)}</ins></p>)}</li>)}</ul> : <p className="mt-2 text-sm text-suave">Nenhuma alteração desde a primeira coleta.</p>}</section>
        <section className="cartao p-4"><h2>Origem dos dados</h2><ul className="mt-2 space-y-2 text-sm">{o.fontes.map((f: any) => <li key={f.source}><p className="font-medium">{FONTES[f.source]}</p><p className="text-suave">Primeira coleta em {dataHora(f.primeira_coleta)}, última em {dataHora(f.ultima_coleta)}</p></li>)}</ul></section>
      </div>
    </div>
  </div>;
}
