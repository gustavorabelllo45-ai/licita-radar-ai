import { createHash } from "node:crypto";
import { detectarMudancas, type Documento, type Item, type Mudanca, type Oportunidade, type RegistroColetado } from "@licita/core";
import { transacao, type Db, type Pool } from "./pool";

const COLUNAS = {
  numeroControlePncp: "numero_controle_pncp", orgaoCnpj: "orgao_cnpj", orgaoNome: "orgao_nome", esfera: "esfera",
  unidadeCodigo: "unidade_codigo", unidadeNome: "unidade_nome", uf: "uf", municipio: "municipio", municipioIbge: "municipio_ibge",
  numeroCompra: "numero_compra", ano: "ano", sequencial: "sequencial", processo: "processo", modalidadeId: "modalidade_id",
  modalidade: "modalidade", modoDisputa: "modo_disputa", instrumento: "instrumento", srp: "srp", objeto: "objeto",
  informacaoComplementar: "informacao_complementar", valorEstimado: "valor_estimado", valorHomologado: "valor_homologado",
  situacao: "situacao", publicadoEm: "publicado_em", aberturaPropostas: "abertura_propostas", encerramentoPropostas: "encerramento_propostas",
  atualizadoNaFonte: "atualizado_na_fonte", linkOficial: "link_oficial", linkSistemaOrigem: "link_sistema_origem",
} as const satisfies Record<Exclude<keyof Oportunidade, "canonicalKey">, string>;
type Campo = keyof typeof COLUNAS;
const CAMPOS = Object.keys(COLUNAS) as Campo[];
export const SELECAO_OPORTUNIDADE = `o.canonical_key as "canonicalKey", ${CAMPOS.map((c) => `o.${COLUNAS[c]} as "${c}"`).join(", ")}`;

const canonico = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonico)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonico(x)]))
  : v;
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(canonico(v))).digest("hex");
// Postgres não aceita \u0000 em text/jsonb, e as fontes às vezes enviam
const limpar = <T>(v: T): T => JSON.parse(JSON.stringify(v).replaceAll("\\u0000", ""));

const deLinha = (r: Record<string, unknown>): Oportunidade =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])) as unknown as Oportunidade;

export interface Ingestao { id: string; resultado: "novo" | "alterado" | "inalterado"; mudancas: Mudanca[] }

/**
 * Grava um registro de forma idempotente. A mesma licitação vinda de fontes diferentes vira uma só;
 * o PNCP prevalece e o Compras.gov.br apenas completa campos vazios.
 */
export async function ingerir(pool: Pool, original: RegistroColetado): Promise<Ingestao> {
  const reg = limpar(original);
  const o = reg.oportunidade;
  const h = hash(reg.payload);
  return transacao(pool, async (db) => {
    // serializa gravações concorrentes da mesma licitação
    await db.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [o.canonicalKey]);
    const fonte = (await db.query("select opportunity_id, payload_hash, atualizado_na_fonte from opportunity_sources where source=$1 and external_id=$2", [reg.fonte, reg.externalId])).rows[0];
    const antiga = fonte && o.atualizadoNaFonte && fonte.atualizado_na_fonte && Date.parse(o.atualizadoNaFonte) < fonte.atualizado_na_fonte.getTime();
    if (fonte && (fonte.payload_hash === h || antiga)) {
      await db.query("update opportunity_sources set ultima_coleta=now() where source=$1 and external_id=$2", [reg.fonte, reg.externalId]);
      return { id: fonte.opportunity_id, resultado: "inalterado", mudancas: [] };
    }

    const atual = (await db.query(`select o.id, o.primary_source, ${SELECAO_OPORTUNIDADE} from opportunities o where canonical_key=$1 for update`, [o.canonicalKey])).rows[0];
    let id: string, mudancas: Mudanca[] = [], resultado: Ingestao["resultado"];
    if (!atual) {
      const cols = CAMPOS.map((c) => COLUNAS[c]);
      id = (await db.query(
        `insert into opportunities (canonical_key, primary_source, is_demo, ${cols.join(",")}) values ($1,$2,$3,${cols.map((_, i) => `$${i + 4}`).join(",")}) returning id`,
        [o.canonicalKey, reg.fonte, reg.fonte === "DEMO", ...CAMPOS.map((c) => o[c])])).rows[0].id;
      resultado = "novo";
    } else {
      const { id: idAtual, primary_source, ...linha } = atual;
      id = idAtual;
      const antes = deLinha(linha);
      const complementar = reg.fonte !== primary_source && primary_source === "PNCP";
      const depois = complementar ? { ...antes, ...Object.fromEntries(CAMPOS.filter((c) => antes[c] == null).map((c) => [c, o[c]])) } as Oportunidade : o;
      mudancas = complementar ? [] : detectarMudancas(antes, depois);
      // troca de fonte principal: diferenças de redação entre fontes não são retificação
      if (reg.fonte !== primary_source) mudancas = mudancas.filter((m) => "situacao" in m.campos);
      await db.query(
        `update opportunities set primary_source=$2, ${CAMPOS.map((c, i) => `${COLUNAS[c]}=$${i + 4}`).join(", ")},
         alterado_em = case when $3 then now() else alterado_em end where id=$1`,
        [id, complementar ? primary_source : reg.fonte, mudancas.length > 0, ...CAMPOS.map((c) => depois[c])]);
      for (const m of mudancas)
        await db.query("insert into opportunity_changes (opportunity_id, tipo, campos, source) values ($1,$2,$3,$4)", [id, m.tipo, m.campos, reg.fonte]);
      resultado = "alterado";
    }
    await db.query(
      `insert into opportunity_sources (source, external_id, opportunity_id, endpoint, payload, payload_hash, atualizado_na_fonte)
       values ($1,$2,$3,$4,$5,$6,$7) on conflict (source, external_id) do update set opportunity_id=excluded.opportunity_id, endpoint=excluded.endpoint,
       payload=excluded.payload, payload_hash=excluded.payload_hash, atualizado_na_fonte=excluded.atualizado_na_fonte, ultima_coleta=now()`,
      [reg.fonte, reg.externalId, id, reg.endpoint, JSON.stringify(reg.payload), h, o.atualizadoNaFonte]);
    return { id, resultado, mudancas };
  });
}

/** Grava documentos e itens; documento que aparece depois da primeira leitura vira aviso de mudança. */
export async function gravarDetalhes(pool: Pool, id: string, fonte: string, docs: Documento[], itens: Item[]) {
  return transacao(pool, async (db: Db) => {
    const primeira = (await db.query("select detalhado_em from opportunities where id=$1 for update", [id])).rows[0]?.detalhado_em == null;
    for (const d of docs) {
      const r = await db.query(
        `insert into opportunity_documents (opportunity_id, external_id, titulo, tipo, url, publicado_em) values ($1,$2,$3,$4,$5,$6)
         on conflict (opportunity_id, external_id) do update set titulo=excluded.titulo, tipo=excluded.tipo, url=excluded.url, ativo=true returning (xmax = 0) as novo`,
        [id, d.externalId, d.titulo, d.tipo, d.url, d.publicadoEm]);
      if (r.rows[0].novo && !primeira)
        await db.query("insert into opportunity_changes (opportunity_id, tipo, campos, source) values ($1,'documento',$2,$3)", [id, { documento: { de: null, para: d.titulo } }, fonte]);
    }
    // o que o órgão retirou continua no histórico, mas sai da análise
    await db.query("update opportunity_documents set ativo=false where opportunity_id=$1 and ativo and external_id <> all($2)", [id, docs.map((d) => d.externalId)]);
    for (const i of itens)
      await db.query(
        `insert into opportunity_items (opportunity_id, numero, descricao, tipo, quantidade, unidade, valor_unitario, valor_total, criterio_julgamento, beneficio)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (opportunity_id, numero) do update set descricao=excluded.descricao, quantidade=excluded.quantidade,
         valor_unitario=excluded.valor_unitario, valor_total=excluded.valor_total, criterio_julgamento=excluded.criterio_julgamento, coletado_em=now()`,
        [id, i.numero, i.descricao, i.tipo, i.quantidade, i.unidade, i.valorUnitario, i.valorTotal, i.criterioJulgamento, i.beneficio]);
    await db.query("update opportunities set detalhado_em=now() where id=$1", [id]);
  });
}
