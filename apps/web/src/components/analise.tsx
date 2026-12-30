import { CATEGORIAS, daHabilitacao, FASES, FATOS, type Analise, type ChaveFato, type Citacao, type Conferencia, type Diferencas, type Fase, type ItemAnalise, type LocalExigencia, type Trecho } from "@licita/core";
import { data, dataHora, numero } from "@/lib/format";
import { Acompanhar, PedirAnalise } from "./pedir-analise";

const local = (c: { unidade: string; numero: number; arquivo?: string; ocr?: boolean }) => `${c.unidade === "página" ? "p." : c.unidade} ${c.numero}`;
function Fontes({ citacoes, conferir }: { citacoes: Citacao[]; conferir: boolean }) {
  return <>{conferir && <p className="mt-1 text-sm font-medium text-alerta">Há número aqui que não está no trecho citado. Confira no original.</p>}
    <details className="mt-1 text-sm"><summary className="inline-block font-medium text-marca underline underline-offset-2">Fonte: {[...new Set(citacoes.map(local))].join(", ")}</summary>
      {citacoes.map((c, i) => <blockquote key={i} className="mt-2 rounded-md bg-fundo px-3 py-2"><p className="break-words">“{c.trecho}”</p><p className="mt-1 text-suave">{c.documento}{c.arquivo !== c.documento && c.arquivo && ` / ${c.arquivo}`}, {local(c)}{c.ocr && ", texto lido por OCR"}</p></blockquote>)}</details></>;
}
const Lista = ({ titulo, itens }: { titulo: string; itens: ItemAnalise[] }) => <section className="border-t border-linha p-4"><h3 className="font-semibold">{titulo}</h3>
  {itens.length ? <ul className="mt-2 divide-y divide-linha">{itens.map((x, i) => <li key={i} className="py-2.5"><p>{x.texto}</p><Fontes {...x} /></li>)}</ul> : <p className="mt-1 text-sm text-suave">Não identificado no documento.</p>}</section>;
const GRAVIDADE = { alta: ["Alto", "bg-critico-claro text-critico"], media: ["Médio", "bg-alerta-claro text-alerta"], baixa: ["Baixo", "bg-fundo text-suave"] } as const;

export function PainelAnalise({ id, dados, limite, ativa, demo, aberta }: { id: string; dados: { pedido: { status: string; erro: string | null } | null; analise: { resultado: Analise; modelo: string; concluido_em: Date; desatualizada: boolean } | null; usadas: number }; limite: number; ativa: boolean; demo: boolean; aberta: boolean }) {
  const { pedido, analise } = dados, restantes = Math.max(0, limite - dados.usadas);
  if (!analise) return <section className="cartao p-4" id="analise"><h2>Análise do edital por IA</h2>{
    pedido?.status === "aguardando" ? <><p role="status" className="mt-2">Análise na fila. O sistema baixa os documentos, lê todas as páginas e confere cada citação. Editais longos levam alguns minutos.</p><Acompanhar /></>
    : demo ? <p className="mt-2 text-suave">Na demonstração, só algumas licitações trazem uma análise fictícia de exemplo.</p>
    : limite === 0 ? <p className="mt-2 text-suave">Prazos, exigências, multas e riscos do edital, com a página de cada um. Disponível nos planos Pro e Premium.</p>
    : !ativa ? <p className="mt-2 text-suave">A análise por IA está indisponível no momento. As cláusulas localizadas por busca continuam abaixo.</p>
    : <>{pedido?.erro ? <p className="mt-2 rounded-md bg-critico-claro px-3 py-2 text-sm text-critico">{pedido.erro}</p> : <p className="mt-2 text-suave">Receba prazos, exigências, multas e riscos deste edital, com a página de cada um.</p>}<PedirAnalise id={id} restantes={restantes} denovo={!!pedido?.erro} /></>
  }</section>;
  const a = analise.resultado;
  return <section className="cartao" id="analise"><div className="p-4"><h2>Análise do edital por IA</h2>
    {demo && <p className="mt-2 rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta">Exemplo fictício, escrito para demonstração. Nenhuma IA leu um edital real aqui.</p>}
    {analise.desatualizada && <p className="mt-2 rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta">Os documentos mudaram depois desta análise. {ativa ? "Uma nova será feita automaticamente." : "Confira as alterações na seção Documentos."}</p>}
    {a.paginasLidas < a.paginasTotal && <p className="mt-2 rounded-md bg-alerta-claro px-3 py-2 text-sm text-alerta">Foram analisadas {numero(a.paginasLidas)} de {numero(a.paginasTotal)} páginas. O que está no restante não aparece aqui.</p>}
    {a.resumo && <p className="mt-3 max-w-prose text-pretty">{a.resumo}</p>}</div>
    <section className="border-t border-linha p-4"><h3 className="font-semibold">Riscos</h3>{a.riscos.length ? <ul className="mt-2 divide-y divide-linha">{a.riscos.map((x, i) => <li key={i} className="py-3"><p className="flex flex-wrap items-baseline gap-2"><span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${GRAVIDADE[x.gravidade][1]}`}>{GRAVIDADE[x.gravidade][0]}</span><span className="font-medium">{x.titulo}</span></p><p className="mt-1">{x.texto}</p><Fontes {...x} /></li>)}</ul> : <p className="mt-1 text-sm text-suave">Nenhum risco com trecho comprovado no documento.</p>}</section>
    <section className="border-t border-linha p-4"><h3 className="font-semibold">Condições</h3><dl className="mt-2 divide-y divide-linha">{(Object.keys(FATOS) as ChaveFato[]).map((k) => { const f = a.fatos[k]; return <div key={k} className="py-2.5 sm:grid sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4"><dt className="text-sm text-suave">{FATOS[k]}</dt><dd>{f.identificado ? <><p>{f.texto}</p><Fontes {...f} /></> : <p className="text-sm font-medium text-suave">{f.texto}</p>}</dd></div>; })}</dl></section>
    <section className="border-t border-linha p-4"><h3 className="font-semibold">Exigências de habilitação</h3>{a.habilitacao.length ? Object.entries(CATEGORIAS).map(([c, nome]) => { const l = a.habilitacao.filter((h) => h.categoria === c); return l.length > 0 && <div key={c} className="mt-3"><h4 className="text-sm font-medium text-suave">{nome}</h4><ul className="divide-y divide-linha">{l.map((x, i) => <li key={i} className="py-2.5"><p>{x.texto}</p><Fontes {...x} /></li>)}</ul></div>; }) : <p className="mt-1 text-sm text-suave">Não identificado no documento.</p>}</section>
    <Lista titulo="Documentos a entregar" itens={a.documentos} /><Lista titulo="Exigências técnicas" itens={a.exigencias_tecnicas} /><Lista titulo="Penalidades" itens={a.penalidades} />
    <p className="border-t border-linha p-4 text-sm text-suave">{!demo && `Feita em ${dataHora(analise.concluido_em)} com ${numero(a.paginasLidas)} páginas${a.paginasOcr ? `, ${numero(a.paginasOcr)} lidas por OCR` : ""}. `}Cada citação foi conferida com o texto do documento{a.descartados > 0 && ` e ${numero(a.descartados)} item(ns) sem trecho comprovado ficaram de fora`}. A IA pode errar ou deixar algo passar: o edital original é o que vale, e esta análise não atesta habilitação.{aberta && !demo && ` Restam ${restantes} análises neste mês.`}</p>
  </section>;
}

const SITUACAO = { consta: ["No cadastro", "text-marca"], vencido: ["Sem validade até o prazo", "text-critico"], nao_consta: ["Fora do cadastro", "text-alerta"] } as const;
const Prova = ({ d }: { d: LocalExigencia }) => <details className="mt-1 text-sm"><summary className="inline-block font-medium text-marca underline underline-offset-2">{d.documento}, {local(d)}</summary><blockquote className="mt-2 break-words rounded-md bg-fundo px-3 py-2">“{d.trecho}”</blockquote></details>;
export function DocumentosExigidos({ itens, temCadastro }: { itens: Conferencia[]; temCadastro: boolean }) {
  const hab = daHabilitacao(itens), depois = (["proposta", "contratacao", "pagamento", "conferir"] as Fase[]).map((fase) => ({ fase, l: itens.flatMap((d): (LocalExigencia & { id: string; nome: string })[] => d.fase === fase ? [d] : (d.outras ?? []).filter((o) => o.fase === fase).map((o) => ({ ...o, id: d.id, nome: d.nome }))) })).filter((x) => x.l.length);
  return <section className="cartao p-4"><h2>Documentos citados no edital</h2><p className="mt-1 text-sm text-suave">Localizados por busca de termos no texto e comparados com {temCadastro ? "o seu cadastro" : <>o seu cadastro, que ainda está vazio. <a className="link" href="/perfil">Cadastrar certidões</a></>}. Pode haver outras exigências.</p>
    <h3 className="mt-4 font-semibold">{FASES.habilitacao}</h3><p className="text-sm text-suave">Só estes contam na nota.</p>
    {hab.length ? <ul className="mt-1 divide-y divide-linha">{hab.map((d) => <li key={d.id} className="py-2.5"><div className="flex items-baseline justify-between gap-4"><p className="font-medium">{d.nome}</p>{temCadastro && <p className={`shrink-0 text-right text-sm font-medium ${SITUACAO[d.situacao][1]}`}>{SITUACAO[d.situacao][0]}{d.situacao !== "nao_consta" && d.validade && ` (${data(`${d.validade}T12:00:00Z`)})`}</p>}</div>
      <Prova d={d} /></li>)}</ul> : <p className="mt-1 text-sm">Não identificado no documento.</p>}
    {depois.map(({ fase, l }) => <details key={fase} className="mt-3 border-t border-linha pt-3"><summary className="font-semibold">{FASES[fase]} ({l.length})</summary>{fase === "conferir" && <p className="mt-1 text-sm text-suave">O edital cita estes documentos, mas o texto não deixa claro quando são pedidos. Podem valer já na habilitação e não entram na nota. Confira o trecho.</p>}<ul className="mt-1 divide-y divide-linha">{l.map((d) => <li key={d.id} className="py-2.5"><p className="font-medium">{d.nome}</p><Prova d={d} /></li>)}</ul></details>)}</section>;
}

interface Versao { id: string; versao: number; status: string; paginas: number; paginas_ocr: number; avisos: string[]; trechos: Trecho[]; diferencas: Diferencas | null; baixado_em: string }
export interface DocumentoTela { id: string; titulo: string; tipo: string | null; url: string; erro: string | null; ativo: boolean; versoes: Versao[] }
export function Clausulas({ documentos }: { documentos: DocumentoTela[] }) {
  const temas = new Map<string, (Trecho & { documento: string })[]>();
  for (const d of documentos) if (d.ativo) for (const t of d.versoes[0]?.trechos ?? []) temas.set(t.tema, [...(temas.get(t.tema) ?? []), { ...t, documento: d.titulo }]);
  if (!temas.size) return null;
  return <section className="cartao"><div className="p-4"><h2>Cláusulas localizadas</h2><p className="mt-1 text-sm text-suave">Texto do próprio edital, achado por busca de termos, sem interpretação. Pode não incluir tudo sobre o assunto.</p></div>
    {[...temas].map(([tema, l]) => <details key={tema} className="border-t border-linha"><summary className="px-4 py-3 font-medium hover:bg-fundo">{tema}</summary><ul className="space-y-3 px-4 pb-4">{l.slice(0, 6).map((t, i) => <li key={i} className="text-sm"><p className="break-words">{t.trecho}</p><p className="mt-1 text-suave">{t.documento}, {local(t)}{t.ocr && ", texto lido por OCR"}</p></li>)}</ul></details>)}</section>;
}
const Trocas = ({ d }: { d: Diferencas }) => <details className="mt-1"><summary className="inline-block font-medium text-alerta underline underline-offset-2">{d.base ? `Mudou em relação a ${d.base}` : "Mudou em relação à versão anterior"}: {numero(d.totalIncluidos)} trecho(s) novo(s), {numero(d.totalRemovidos)} retirado(s)</summary>
  <div className="mt-2 space-y-3">{([["Novo", d.incluidos, "bg-marca-clara"], ["Retirado", d.removidos, "bg-critico-claro"]] as const).map(([t, l, cor]) => l.length > 0 && <div key={t}><p className="font-medium">{t}</p><ul className="mt-1 space-y-1">{l.map((x, i) => <li key={i} className={`break-words rounded px-2 py-1 ${cor}`}>{x}</li>)}</ul></div>)}</div></details>;
export function Documentos({ documentos, detalhado }: { documentos: DocumentoTela[]; detalhado: boolean }) {
  return <section className="cartao p-4"><h2>Documentos</h2>{documentos.length ? <ul className="mt-2 divide-y divide-linha text-sm">{documentos.map((d) => { const v = d.versoes[0]; return <li key={d.id} className="space-y-1 py-3">
    <p><a className="link break-words" href={d.url} target="_blank" rel="noopener noreferrer">{d.titulo}</a>{d.tipo && <span className="text-suave"> · {d.tipo}</span>}</p>
    {!d.ativo && <p className="font-medium text-critico">Retirado pelo órgão</p>}
    {v ? <><p className="text-suave">{v.status === "nao_suportado" || v.status === "sem_texto" ? "Texto não lido" : `${numero(v.paginas)} página(s) lida(s)${v.paginas_ocr ? `, ${numero(v.paginas_ocr)} por OCR` : ""}`}</p>
      {v.avisos.map((a) => <p key={a} className="text-alerta">{a}</p>)}{v.diferencas && <Trocas d={v.diferencas} />}
      <p className="flex flex-wrap gap-x-3">{d.versoes.map((x) => <a key={x.id} className="link" href={`/api/v1/documentos/${x.id}`}>{d.versoes.length > 1 ? `Versão ${x.versao}, de ${data(x.baixado_em)}` : "Baixar cópia guardada"}</a>)}</p></>
      : <p className={d.erro ? "text-critico" : "text-suave"}>{d.erro ? "Não foi possível ler este arquivo. Abra o original." : "Leitura pendente"}</p>}</li>; })}</ul>
    : <p className="mt-2 text-sm text-suave">{detalhado ? "O órgão não publicou documentos." : "Ainda não coletados. A busca é automática para licitações com nota 60 ou mais e para as que você mandar analisar."}</p>}</section>;
}
