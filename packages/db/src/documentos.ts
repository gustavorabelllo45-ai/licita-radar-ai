import type { Analise, Diferencas, DocumentoExigido, PaginaLida, Trecho } from "@licita/core";
import { transacao, type Db, type Pool } from "./pool";

export interface DocPendente { id: string; opportunity_id: string; titulo: string; tipo: string | null; url: string; sha: string | null; versao: number | null }

/** Documentos das licitações compatíveis ou pedidas que ainda não foram lidos ou precisam de nova conferência diária. */
export const pendentesDeLeitura = async (pool: Pool, limite: number, oportunidade?: string) => (await pool.query(
  `select d.id, d.opportunity_id, d.titulo, d.tipo, d.url, v.sha256 as sha, v.versao from opportunity_documents d join opportunities o on o.id=d.opportunity_id
   left join lateral (select sha256, versao from document_versions where document_id=d.id order by versao desc limit 1) v on true
   where not o.is_demo and d.ativo and case when $2::uuid is not null then d.opportunity_id=$2 and (d.verificado_em is null or d.verificado_em < now() - interval '1 hour')
     else o.encerramento_propostas > now() and (d.verificado_em is null or d.verificado_em < now() - interval '1 day')
       and d.falhas < 5 and (exists (select 1 from opportunity_matches m where m.opportunity_id=o.id and m.score >= 60) or exists (select 1 from analysis_requests r where r.opportunity_id=o.id)) end
   order by d.verificado_em nulls first, o.encerramento_propostas limit $1`, [limite, oportunidade ?? null])).rows as DocPendente[];

export const marcarVerificado = (pool: Pool, id: string, erro: string | null) =>
  pool.query("update opportunity_documents set verificado_em=now(), erro=$2, falhas=case when $2::text is null then 0 else falhas+1 end where id=$1", [id, erro]);

const PAGINAS = "p.arquivo, p.unidade, p.numero, p.texto, p.ocr";
export const paginasDaVersao = async (pool: Pool, documento: string, versao: number) => (await pool.query(
  `select ${PAGINAS} from document_pages p join document_versions v on v.id=p.version_id where v.document_id=$1 and v.versao=$2 order by p.ordem`, [documento, versao])).rows as PaginaLida[];

/** Outros documentos do mesmo tipo já lidos: candidatos a versão anterior quando a retificação vem como arquivo novo. */
export const parecidos = async (pool: Pool, d: DocPendente) => (await pool.query(
  `select o.id, o.titulo, (select max(versao) from document_versions where document_id=o.id) as versao from opportunity_documents o
   where o.opportunity_id=$1 and o.id<>$2 and o.tipo=$3 and exists (select 1 from document_versions where document_id=o.id) order by o.publicado_em desc nulls last limit 5`, [d.opportunity_id, d.id, d.tipo])).rows as { id: string; titulo: string; versao: number }[];

export interface NovaVersao { sha256: string; bytes: number; formato: string; status: string; avisos: string[]; paginas: PaginaLida[]; trechos: Trecho[]; diferencas: Diferencas | null }

/** Versões nunca são sobrescritas. A partir da segunda, registra a mudança no histórico da licitação. */
export const gravarVersao = (pool: Pool, d: DocPendente, v: NovaVersao) => transacao(pool, async (db) => {
  const versao = (d.versao ?? 0) + 1;
  const id = (await db.query(
    `insert into document_versions (document_id, versao, sha256, bytes, formato, status, avisos, paginas, paginas_ocr, trechos, diferencas)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [d.id, versao, v.sha256, v.bytes, v.formato, v.status, JSON.stringify(v.avisos), v.paginas.length, v.paginas.filter((p) => p.ocr).length, JSON.stringify(v.trechos), v.diferencas && JSON.stringify(v.diferencas)])).rows[0].id;
  await db.query(
    `insert into document_pages (version_id, ordem, arquivo, unidade, numero, texto, ocr)
     select $1, t.ord, t.x->>'arquivo', t.x->>'unidade', (t.x->>'numero')::int, t.x->>'texto', (t.x->>'ocr')::boolean from jsonb_array_elements($2::jsonb) with ordinality t(x, ord)`, [id, JSON.stringify(v.paginas)]);
  await db.query("update opportunity_documents set verificado_em=now(), erro=null, falhas=0 where id=$1", [d.id]);
  if (versao > 1) {
    await db.query("insert into opportunity_changes (opportunity_id, tipo, campos, source) values ($1,'documento_alterado',$2,'PNCP')",
      [d.opportunity_id, { documento: { de: `${d.titulo} (versão ${versao - 1})`, para: `versão ${versao}` } }]);
    await db.query("update opportunities set alterado_em=now() where id=$1", [d.opportunity_id]);
  }
  return versao;
});

export type PaginaDeDocumento = PaginaLida & { documento: string; sha: string };
/** Texto da versão atual de todos os documentos, com edital e termo de referência primeiro. */
export const textoDaLicitacao = async (pool: Pool, oportunidade: string) => (await pool.query(
  `select d.titulo as documento, v.sha256 as sha, ${PAGINAS} from opportunity_documents d
   join lateral (select id, sha256 from document_versions where document_id=d.id order by versao desc limit 1) v on true
   join document_pages p on p.version_id=v.id where d.opportunity_id=$1 and d.ativo
   order by case when d.tipo ilike 'edital%' then 0 when d.tipo ilike 'termo de refer%' then 1 when d.tipo ilike '%minuta%' or d.tipo ilike '%contrato%' then 2 else 3 end, d.external_id, p.ordem`, [oportunidade])).rows as PaginaDeDocumento[];

export const gravarExigidos = (pool: Pool, id: string, exigidos: DocumentoExigido[] | null) =>
  pool.query("update opportunities set documentos_exigidos=$2, lido_em=now() where id=$1", [id, exigidos && JSON.stringify(exigidos)]);

/** Abre (ou reaproveita) a análise deste conjunto de documentos. `feita` evita pagar duas vezes pela mesma leitura. */
export async function abrirAnalise(pool: Pool, oportunidade: string, hash: string, modelo: string, prompt: string) {
  const r = (await pool.query(
    `insert into opportunity_analyses (opportunity_id, entrada_hash, status, modelo, prompt_versao) values ($1,$2,'processando',$3,$4)
     on conflict (opportunity_id, entrada_hash) do update set status=case when opportunity_analyses.status='concluida' then 'concluida' else 'processando' end returning id, status`,
    [oportunidade, hash, modelo, prompt])).rows[0];
  return { id: r.id as string, feita: r.status === "concluida" };
}
export const concluirAnalise = (pool: Pool, id: string, a: Analise, uso: { modelo: string; entrada: number; saida: number; custoUsd: number | null }) => pool.query(
  "update opportunity_analyses set status='concluida', resultado=$2, erro=null, modelo=$3, tokens_entrada=$4, tokens_saida=$5, custo_usd=$6, concluido_em=now() where id=$1",
  [id, JSON.stringify(a), uso.modelo, uso.entrada, uso.saida, uso.custoUsd]);
export const falharAnalise = (pool: Pool, id: string, erro: string, uso?: { entrada: number; saida: number; custoUsd: number | null }) => pool.query(
  "update opportunity_analyses set status='falha', erro=$2, tokens_entrada=$3, tokens_saida=$4, custo_usd=$5 where id=$1 and status<>'concluida'", [id, erro, uso?.entrada ?? null, uso?.saida ?? null, uso?.custoUsd ?? null]);
/** Pedidos que ainda não foram atendidos: a varredura recoloca na fila o que se perdeu. */
export const pedidosAbertos = async (pool: Pool) =>
  (await pool.query("select distinct opportunity_id from analysis_requests where status='aguardando' limit 200")).rows.map((r) => r.opportunity_id as string);
export const encerrarPedidos = (pool: Pool, oportunidade: string, erro: string | null) =>
  pool.query("update analysis_requests set status=case when $2::text is null then 'concluida' else 'falha' end, erro=$2 where opportunity_id=$1 and status='aguardando'", [oportunidade, erro]);
export const temPedido = async (pool: Pool, oportunidade: string) =>
  ((await pool.query("select 1 from analysis_requests where opportunity_id=$1 and status in ('aguardando','concluida') limit 1", [oportunidade])).rowCount ?? 0) > 0;

export type Solicitacao = "ok" | "existente" | "plano" | "limite" | "sem_permissao" | "inexistente" | "demonstracao";
export const solicitarAnalise = async (db: Db, oportunidade: string, usuario: string) =>
  (await db.query("select app.solicitar_analise($1,$2) as r", [oportunidade, usuario])).rows[0].r as Solicitacao;

export async function lerAnalise(db: Db, oportunidade: string, tenant: string) {
  const pedido = (await db.query("select status, erro, criado_em from analysis_requests where opportunity_id=$1", [oportunidade])).rows[0] as { status: string; erro: string | null } | undefined;
  const ultima = (await db.query(`select resultado, modelo, concluido_em,
    exists (select 1 from document_versions v join opportunity_documents d on d.id=v.document_id where d.opportunity_id=$1 and d.ativo and v.baixado_em > a.concluido_em) as desatualizada from opportunity_analyses a where opportunity_id=$1 and status='concluida' order by concluido_em desc limit 1`, [oportunidade])).rows[0] as
    { resultado: Analise; modelo: string; concluido_em: Date; desatualizada: boolean } | undefined;
  const usadas = (await db.query("select app.analises_usadas($1) as n", [tenant])).rows[0].n as number;
  return { pedido: pedido ?? null, analise: ultima ?? null, usadas };
}
/** Só devolve o arquivo se a empresa enxerga a licitação (RLS). */
export const versaoParaBaixar = async (db: Db, versao: string) => (await db.query(
  "select v.sha256, v.formato, v.versao, d.titulo from document_versions v join opportunity_documents d on d.id=v.document_id where v.id=$1", [versao])).rows[0] as { sha256: string; formato: string; versao: number; titulo: string } | undefined;
