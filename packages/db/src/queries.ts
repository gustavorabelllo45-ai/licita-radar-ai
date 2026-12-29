import type { Filtros, Perfil } from "@licita/core";
import type { Db } from "./pool";

const RESUMO = `o.id, o.numero_controle_pncp, o.objeto, o.orgao_nome, o.unidade_nome, o.uf, o.municipio, o.modalidade, o.srp, o.valor_estimado, o.situacao,
  o.publicado_em, o.encerramento_propostas, o.alterado_em, o.is_demo, o.primary_source, m.score, m.classificacao, m.confianca,
  (select c.tipo from opportunity_changes c where c.opportunity_id=o.id order by c.id desc limit 1) as ultima_mudanca`;
const CANCELADAS = "('revogada','anulada','excluida')";

export interface ResumoOportunidade {
  id: string; numero_controle_pncp: string | null; objeto: string; orgao_nome: string; unidade_nome: string | null; uf: string | null; municipio: string | null;
  modalidade: string; srp: boolean | null; valor_estimado: number | null; situacao: string; publicado_em: Date | null; encerramento_propostas: Date | null;
  alterado_em: Date; is_demo: boolean; primary_source: string; score: number | null; classificacao: string | null; confianca: number | null; ultima_mudanca: string | null;
}

export async function buscarOportunidades(db: Db, f: Filtros, comScore: boolean) {
  const cond: string[] = [], v: unknown[] = [];
  const add = (sql: string, valor: unknown) => { v.push(valor); cond.push(sql.replaceAll("?", `$${v.length}`)); };
  const parecido = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;
  if (f.q) add("o.busca @@ websearch_to_tsquery('portuguese', app.f_unaccent(?))", f.q);
  if (f.uf?.length) add("o.uf = any(?)", f.uf);
  if (f.regiao) add("o.regiao = ?", f.regiao);
  if (f.municipio) add("app.f_unaccent(o.municipio) ilike app.f_unaccent(?)", parecido(f.municipio));
  if (f.orgao) add("(app.f_unaccent(o.orgao_nome) ilike app.f_unaccent(?) or app.f_unaccent(o.unidade_nome) ilike app.f_unaccent(?))", parecido(f.orgao));
  if (f.modalidade?.length) add("o.modalidade_id = any(?)", f.modalidade);
  if (f.srp !== undefined) add("o.srp = ?", f.srp);
  if (f.valorMin !== undefined) add("o.valor_estimado >= ?", f.valorMin);
  if (f.valorMax !== undefined) add("o.valor_estimado <= ?", f.valorMax);
  if (f.publicadoDe) add("o.publicado_em >= (?::date)::timestamp at time zone 'America/Sao_Paulo'", f.publicadoDe);
  if (f.publicadoAte) add("o.publicado_em < (?::date + 1)::timestamp at time zone 'America/Sao_Paulo'", f.publicadoAte);
  if (f.encerraAte) add("o.encerramento_propostas < (?::date + 1)::timestamp at time zone 'America/Sao_Paulo'", f.encerraAte);
  if (f.scoreMin !== undefined && comScore) add("m.score >= ?", f.scoreMin);
  const sit = {
    abertas: "o.situacao='divulgada' and (o.encerramento_propostas > now() or o.encerramento_propostas is null)",
    encerradas: "o.encerramento_propostas <= now()", suspensas: "o.situacao='suspensa'", canceladas: `o.situacao in ${CANCELADAS}`, todas: "true",
  }[f.situacao];
  cond.push(sit);
  const ordem = {
    score: comScore ? "m.score desc nulls last, o.encerramento_propostas" : "o.encerramento_propostas",
    prazo: "o.encerramento_propostas asc nulls last", recentes: "o.publicado_em desc nulls last", valor: "o.valor_estimado desc nulls last",
  }[f.ordem];
  const de = `from opportunities o left join opportunity_matches m on m.opportunity_id=o.id where ${cond.join(" and ")}`;
  const total = (await db.query(`select count(*) as n ${de}`, v)).rows[0].n as number;
  const itens = (await db.query(`select ${RESUMO} ${de} order by ${ordem}, o.id limit ${f.porPagina} offset ${(f.pagina - 1) * f.porPagina}`, v)).rows as ResumoOportunidade[];
  return { total, pagina: f.pagina, porPagina: f.porPagina, itens: comScore ? itens : itens.map((i) => ({ ...i, score: null, classificacao: null, confianca: null })) };
}

export async function detalharOportunidade(db: Db, id: string, comScore: boolean) {
  const o = (await db.query(
    `select o.*, null as busca, m.score, m.classificacao, m.confianca, m.detalhes, m.calculado_em from opportunities o
     left join opportunity_matches m on m.opportunity_id=o.id where o.id=$1`, [id])).rows[0];
  if (!o) return null;
  if (!comScore) o.score = o.classificacao = o.confianca = o.detalhes = null;
  const q = async (sql: string) => (await db.query(sql, [id])).rows;
  return {
    ...o,
    fontes: await q("select source, external_id, endpoint, primeira_coleta, ultima_coleta from opportunity_sources where opportunity_id=$1 order by source"),
    mudancas: await q("select tipo, campos, source, detectado_em from opportunity_changes where opportunity_id=$1 order by id desc limit 50"),
    documentos: await q(`select d.id, d.titulo, d.tipo, d.url, d.publicado_em, d.verificado_em, d.erro, d.ativo,
        (select coalesce(json_agg(json_build_object('id', v.id, 'versao', v.versao, 'status', v.status, 'paginas', v.paginas, 'paginas_ocr', v.paginas_ocr, 'avisos', v.avisos, 'trechos', v.trechos,
          'diferencas', v.diferencas, 'baixado_em', v.baixado_em) order by v.versao desc), '[]') from document_versions v where v.document_id=d.id) as versoes
       from opportunity_documents d where d.opportunity_id=$1 order by d.publicado_em nulls last, d.titulo`),
    itens: await q("select numero, descricao, tipo, quantidade, unidade, valor_unitario, valor_total, criterio_julgamento, beneficio from opportunity_items where opportunity_id=$1 order by numero limit 500"),
  };
}

export async function painel(db: Db, comScore: boolean) {
  const aberta = "o.situacao='divulgada' and o.encerramento_propostas > now()";
  const hoje = "(date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')";
  const kpis = (await db.query(
    `select count(*) as abertas, count(*) filter (where o.publicado_em >= ${hoje}) as novas_hoje,
     count(*) filter (where m.score >= 60) as compativeis, count(*) filter (where o.encerramento_propostas < now() + interval '7 days') as prazo_proximo,
     count(*) filter (where m.score >= 60 and o.encerramento_propostas < now() + interval '7 days') as compativeis_prazo,
     coalesce(sum(o.valor_estimado),0) as valor_total, coalesce(sum(o.valor_estimado) filter (where m.score >= 60),0) as valor_compativel,
     count(*) filter (where o.valor_estimado is null) as sem_valor
     from opportunities o left join opportunity_matches m on m.opportunity_id=o.id where ${aberta}`)).rows[0] as Record<string, number>;
  const grupo = async (col: string, limite: number) => (await db.query(
    `select ${col} as nome, count(*) as total, coalesce(sum(o.valor_estimado),0) as valor from opportunities o where ${aberta} and ${col} is not null group by 1 order by 2 desc, 1 limit ${limite}`)).rows as { nome: string; total: number; valor: number }[];
  // agrega antes de juntar com o calendário; juntar por intervalo direto custava mais de 1 s com 100 mil linhas
  const evolucao = (await db.query(
    `with dias as (select ((now() at time zone 'America/Sao_Paulo')::date - n) as dia from generate_series(0, 29) n),
     porDia as (select (publicado_em at time zone 'America/Sao_Paulo')::date as dia, count(*) as total from opportunities
       where publicado_em >= ${hoje} - interval '29 days' and publicado_em < ${hoje} + interval '1 day' group by 1)
     select d.dia, coalesce(p.total, 0) as total from dias d left join porDia p using (dia) order by 1`)).rows as { dia: string; total: number }[];
  const mudancas = (await db.query(
    `select c.tipo, c.campos, c.detectado_em, o.id, o.objeto, o.orgao_nome from opportunity_changes c join opportunities o on o.id=c.opportunity_id
     left join opportunity_matches m on m.opportunity_id=o.id order by (m.score >= 60) desc nulls last, c.id desc limit 6`)).rows as
    { tipo: string; campos: Record<string, { de: unknown; para: unknown }>; detectado_em: Date; id: string; objeto: string; orgao_nome: string }[];
  const destaques = comScore ? (await db.query(
    `select ${RESUMO} from opportunities o join opportunity_matches m on m.opportunity_id=o.id where ${aberta} order by m.score desc, o.encerramento_propostas limit 6`)).rows as ResumoOportunidade[] : [];
  return { kpis, porUf: await grupo("o.uf", 27), porModalidade: await grupo("o.modalidade", 13), orgaos: await grupo("o.orgao_nome", 6), evolucao, mudancas, destaques };
}

export const estadoColeta = async (db: Db) => ({
  execucoes: (await db.query(`select source, stream, modalidade, uf, janela_inicio, janela_fim, status, paginas, recebidos, novos, alterados, invalidos, erro, iniciado_em, finalizado_em
    from collection_runs order by iniciado_em desc limit 50`)).rows,
  resumo: (await db.query(`select source, max(finalizado_em) filter (where status='sucesso') as ultimo_sucesso, count(*) filter (where status='falha' and iniciado_em > now() - interval '1 day') as falhas_24h,
    coalesce(sum(novos) filter (where iniciado_em > now() - interval '1 day'),0) as novos_24h from collection_runs group by source order by source`)).rows,
});

export const lerPerfil = async (db: Db, tenantId: string) =>
  (await db.query("select versao, dados, atualizado_em from company_profiles where tenant_id=$1", [tenantId])).rows[0] as { versao: number; dados: Partial<Perfil>; atualizado_em: Date };

/** Devolve null se outra pessoa salvou antes (versão divergente). */
export const salvarPerfil = async (db: Db, tenantId: string, versao: number, dados: Perfil) =>
  ((await db.query("update company_profiles set dados=$3, versao=versao+1, atualizado_em=now() where tenant_id=$1 and versao=$2 returning versao", [tenantId, versao, dados])).rows[0]?.versao ?? null) as number | null;

export const auditar = (db: Db, tenantId: string, userId: string | null, acao: string, detalhes: object = {}) =>
  db.query("insert into audit_logs (tenant_id, user_id, acao, detalhes) values ($1,$2,$3,$4)", [tenantId, userId, acao, detalhes]);
