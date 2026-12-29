import type { Etapa, MudancaCartao, NovaTarefa } from "@licita/core";
import type { Db } from "./pool";

type Quem = { tenant_id: string; user_id: string };
export interface Cartao {
  id: string; opportunity_id: string; etapa: Etapa; responsavel_id: string | null; valor_proposta: number | null; motivo: string | null; etapa_em: Date; criado_em: Date;
  objeto: string; orgao_nome: string; uf: string | null; municipio: string | null; modalidade: string; valor_estimado: number | null; encerramento_propostas: Date | null; situacao: string; score: number | null; classificacao: string | null;
  tarefas_abertas: number; tarefas_atrasadas: number;
}
const HOJE = "(now() at time zone 'America/Sao_Paulo')::date";
const CARTAO = `select c.id, c.opportunity_id, c.etapa, c.responsavel_id, c.valor_proposta, c.motivo, c.etapa_em, c.criado_em, o.objeto, o.orgao_nome, o.uf, o.municipio, o.modalidade, o.valor_estimado, o.encerramento_propostas, o.situacao, m.score, m.classificacao,
  (select count(*) from crm_tasks t where t.card_id=c.id and t.concluida_em is null) as tarefas_abertas, (select count(*) from crm_tasks t where t.card_id=c.id and t.concluida_em is null and t.vence_em < ${HOJE}) as tarefas_atrasadas
  from crm_cards c join opportunities o on o.id=c.opportunity_id left join opportunity_matches m on m.opportunity_id=o.id and m.tenant_id=c.tenant_id`;
const semNota = (comScore: boolean) => (c: Cartao): Cartao => comScore ? c : { ...c, score: null, classificacao: null };
const registrar = (db: Db, q: Quem, card: string, tipo: string, dados: object = {}) => db.query("insert into crm_activities (tenant_id, card_id, user_id, tipo, dados) values ($1,$2,$3,$4,$5)", [q.tenant_id, card, q.user_id, tipo, dados]);

/** Ativos por inteiro; dos encerrados, os 30 mais recentes de cada etapa. */
export async function lerQuadro(db: Db, comScore: boolean, responsavel?: string) {
  const cartoes = ((await db.query(`select * from (select x.*, row_number() over (partition by etapa order by etapa_em desc) as n from (${CARTAO} where $1::uuid is null or c.responsavel_id=$1) x) y
    where etapa not in ('vencida','perdida','descartada') or n <= 30 order by encerramento_propostas nulls last, id`, [responsavel ?? null])).rows as Cartao[]).map(semNota(comScore));
  const r = (await db.query(`select count(*) filter (where c.etapa not in ('vencida','perdida','descartada')) as ativos, coalesce(sum(coalesce(c.valor_proposta, o.valor_estimado)) filter (where c.etapa not in ('vencida','perdida','descartada')),0) as valor,
    count(*) filter (where c.etapa='vencida') as ganhas, count(*) filter (where c.etapa='perdida') as perdidas, coalesce(sum(coalesce(c.valor_proposta, o.valor_estimado)) filter (where c.etapa='vencida'),0) as valor_ganho
    from crm_cards c join opportunities o on o.id=c.opportunity_id where $1::uuid is null or c.responsavel_id=$1`, [responsavel ?? null])).rows[0] as { ativos: number; valor: number; ganhas: number; perdidas: number; valor_ganho: number };
  const totais = Object.fromEntries((await db.query("select etapa, count(*) as n from crm_cards where $1::uuid is null or responsavel_id=$1 group by 1", [responsavel ?? null])).rows.map((x) => [x.etapa, x.n])) as Partial<Record<Etapa, number>>;
  return { cartoes, resumo: r, totais };
}
export async function lerCartao(db: Db, id: string, comScore: boolean) {
  const c = (await db.query(`${CARTAO} where c.id=$1`, [id])).rows[0] as Cartao | undefined;
  if (!c) return null;
  return { ...semNota(comScore)(c),
    tarefas: (await db.query("select id, titulo, vence_em, lembrete_dias, responsavel_id, concluida_em from crm_tasks where card_id=$1 order by concluida_em nulls first, vence_em nulls last, criado_em", [id])).rows as { id: string; titulo: string; vence_em: string | null; lembrete_dias: number; responsavel_id: string | null; concluida_em: Date | null }[],
    comentarios: (await db.query("select id, user_id, texto, criado_em from crm_comments where card_id=$1 order by criado_em desc limit 200", [id])).rows as { id: string; user_id: string | null; texto: string; criado_em: Date }[],
    atividades: (await db.query("select tipo, dados, user_id, criado_em from crm_activities where card_id=$1 order by id desc limit 100", [id])).rows as { tipo: string; dados: Record<string, string | number | null>; user_id: string | null; criado_em: Date }[] };
}
export const cartaoDaOportunidade = async (db: Db, oportunidade: string) => (await db.query("select id, etapa from crm_cards where opportunity_id=$1", [oportunidade])).rows[0] as { id: string; etapa: Etapa } | undefined;

/** `limite` quando o plano não comporta mais um cartão ativo. */
const comLimite = async <T>(p: Promise<T>): Promise<T | "limite"> => { try { return await p; } catch (e) { if ((e as Error).message === "limite_crm") return "limite"; throw e; } };
export const criarCartao = (db: Db, q: Quem, oportunidade: string) => comLimite((async () => {
  const novo = (await db.query("insert into crm_cards (tenant_id, opportunity_id, responsavel_id, criado_por) values ($1,$2,$3,$3) on conflict (tenant_id, opportunity_id) do nothing returning id", [q.tenant_id, oportunidade, q.user_id])).rows[0];
  if (!novo) return { id: (await cartaoDaOportunidade(db, oportunidade))!.id, novo: false };
  await registrar(db, q, novo.id, "criado");
  return { id: novo.id as string, novo: true };
})());
export const alterarCartao = (db: Db, q: Quem, id: string, m: MudancaCartao) => comLimite((async () => {
  const a = (await db.query("select etapa, responsavel_id, valor_proposta, motivo from crm_cards where id=$1 for update", [id])).rows[0] as { etapa: Etapa; responsavel_id: string | null; valor_proposta: number | null; motivo: string | null } | undefined;
  if (!a) return false;
  if (m.etapa && m.etapa !== a.etapa) { await db.query("update crm_cards set etapa=$2, etapa_em=now() where id=$1", [id, m.etapa]); await registrar(db, q, id, "etapa", { de: a.etapa, para: m.etapa }); }
  if (m.responsavel !== undefined && m.responsavel !== a.responsavel_id) { await db.query("update crm_cards set responsavel_id=$2 where id=$1", [id, m.responsavel]); await registrar(db, q, id, "responsavel", { para: m.responsavel }); }
  if (m.valorProposta !== undefined && m.valorProposta !== a.valor_proposta) { await db.query("update crm_cards set valor_proposta=$2 where id=$1", [id, m.valorProposta]); await registrar(db, q, id, "valor", { de: a.valor_proposta, para: m.valorProposta }); }
  if (m.motivo !== undefined && (m.motivo || null) !== a.motivo) { await db.query("update crm_cards set motivo=$2 where id=$1", [id, m.motivo || null]); await registrar(db, q, id, "motivo"); }
  return true;
})());
export const apagarCartao = async (db: Db, id: string) => (await db.query("delete from crm_cards where id=$1", [id])).rowCount === 1;
export async function comentar(db: Db, q: Quem, card: string, texto: string) { await db.query("insert into crm_comments (tenant_id, card_id, user_id, texto) values ($1,$2,$3,$4)", [q.tenant_id, card, q.user_id, texto]); }
export const apagarComentario = async (db: Db, card: string, id: string) => (await db.query("delete from crm_comments where id=$1 and card_id=$2", [id, card])).rowCount === 1;
export async function criarTarefa(db: Db, q: Quem, card: string, t: NovaTarefa) {
  await db.query("insert into crm_tasks (tenant_id, card_id, titulo, vence_em, lembrete_dias, responsavel_id) values ($1,$2,$3,$4,$5,$6)", [q.tenant_id, card, t.titulo, t.venceEm, t.lembreteDias, t.responsavel]);
  await registrar(db, q, card, "tarefa_criada", { titulo: t.titulo });
}
export async function concluirTarefa(db: Db, q: Quem, card: string, id: string, feita: boolean) {
  const t = (await db.query("update crm_tasks set concluida_em = case when $3 then now() end where id=$1 and card_id=$2 and (concluida_em is not null) <> $3 returning titulo", [id, card, feita])).rows[0];
  if (t) await registrar(db, q, card, feita ? "tarefa_feita" : "tarefa_reaberta", { titulo: t.titulo });
  return !!t;
}
export const apagarTarefa = async (db: Db, card: string, id: string) => (await db.query("delete from crm_tasks where id=$1 and card_id=$2", [id, card])).rowCount === 1;
