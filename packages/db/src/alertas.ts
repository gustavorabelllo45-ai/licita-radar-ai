import { preferenciasSchema, type Preferencias, type TipoAlerta } from "@licita/core";
import type { Db, Pool } from "./pool";

export type Canal = "email" | "whatsapp";
export interface Destinatario {
  tenant_id: string; user_id: string; nome: string; is_demo: boolean; limites: { score: boolean; whatsapp?: boolean }; prefs: Preferencias; alertas_desde: Date; token_cancelamento: string;
  /** Nulo quando o canal não pode ser usado: sem confirmação, sem consentimento, fora do plano ou conta demo. */
  email: string | null; email_desde: Date | null; telefone: string | null; whatsapp_desde: Date | null;
  /** Estados que o plano deixa monitorar; nulo quando não há limite. */
  monitorados: string[] | null;
}
export const destinatarios = async (pool: Pool, usuario?: { user_id: string; tenant_id: string }): Promise<Destinatario[]> =>
  (await pool.query("select * from app.destinatarios($1,$2)", [usuario?.user_id ?? null, usuario?.tenant_id ?? null])).rows.map(({ dados, ...r }) => ({ ...r, prefs: preferenciasSchema.catch(preferenciasSchema.parse({})).parse(dados) }));

const NOTIFICAR = "insert into notifications (tenant_id, user_id, opportunity_id, tipo, chave, dados)";
const ABERTA = "o.situacao='divulgada' and o.encerramento_propostas > now()";
/** Valor não informado passa pelo filtro: orçamento sigiloso não pode esconder uma oportunidade. */
const FILTRO = "(cardinality($4::text[])=0 or o.uf = any($4)) and (cardinality($5::int[])=0 or o.modalidade_id = any($5)) and ($6::numeric is null or o.valor_estimado is null or o.valor_estimado >= $6)";

/** Cria os alertas internos de uma pessoa. A chave única impede repetição, então pode rodar quantas vezes for preciso. */
export async function gerarAlertas(pool: Pool, d: Destinatario): Promise<number> {
  const p = d.prefs;
  let estados: string[] = d.monitorados ? d.monitorados.filter((u) => !p.estados.length || p.estados.includes(u as never)) : p.estados;
  if (d.monitorados && !estados.length) estados = ["--"]; // plano limitado sem estado escolhido: nada a monitorar
  const base = [d.tenant_id, d.user_id, p.scoreMinimo, estados, p.modalidades, p.valorMinimo];
  const quer = (t: TipoAlerta) => p.tipos.includes(t);
  let n = 0;
  const rodar = async (sql: string, v: unknown[]) => { n += (await pool.query(`${NOTIFICAR} ${sql} on conflict do nothing`, v)).rowCount ?? 0; };
  if (quer("nova")) await rodar(
    `select $1, $2, o.id, 'nova', 'nova:'||o.id, '{}'::jsonb from opportunity_matches m join opportunities o on o.id=m.opportunity_id
     where m.tenant_id=$1 and m.score>=$3 and ${ABERTA} and o.coletado_em >= $7 and ${FILTRO}
     and not exists (select 1 from notifications x where x.tenant_id=$1 and x.user_id=$2 and x.chave='nova:'||o.id) order by m.score desc limit 500`, [...base, d.alertas_desde]);
  // a chave leva o prazo: se ele mudar, o aviso pode voltar. Quem acabou de receber a novidade já viu o prazo
  if (quer("urgencia")) await rodar(
    `select $1, $2, o.id, 'urgencia', 'prazo:'||o.id||':'||extract(epoch from o.encerramento_propostas)::bigint, '{}'::jsonb from opportunity_matches m join opportunities o on o.id=m.opportunity_id
     where m.tenant_id=$1 and m.score>=$3 and ${ABERTA} and o.encerramento_propostas < now() + make_interval(days => $7) and ${FILTRO}
     and not exists (select 1 from notifications x where x.tenant_id=$1 and x.user_id=$2 and x.opportunity_id=o.id and x.criado_em > now() - interval '1 day') limit 500`, [...base, p.diasUrgencia]);
  // mudança interessa se a licitação era compatível, já foi avisada ou teve análise pedida. A nota cai a 39 quando suspensa, daí a nota sem situação
  const tipos = [...(quer("alteracao") ? ["retificacao", "prazo", "valor", "documento", "documento_alterado"] : []), ...(quer("situacao") ? ["suspensao", "revogacao", "anulacao", "exclusao", "reativacao"] : [])];
  if (tipos.length) await rodar(
    `select $1, $2, o.id, case when c.tipo in ('suspensao','revogacao','anulacao','exclusao','reativacao') then 'situacao' else 'alteracao' end, 'mudanca:'||c.id, jsonb_build_object('mudanca', c.tipo, 'campos', c.campos)
     from opportunity_changes c join opportunities o on o.id=c.opportunity_id left join opportunity_matches m on m.opportunity_id=o.id and m.tenant_id=$1
     where c.detectado_em >= greatest($7::timestamptz, now() - interval '3 days') and c.tipo = any($8) and o.is_demo=$9 and (o.encerramento_propostas is null or o.encerramento_propostas > now() - interval '1 day')
     and ((coalesce((m.detalhes->>'notaSemSituacao')::int, m.score, 0) >= $3 and ${FILTRO})
       or exists (select 1 from notifications x where x.tenant_id=$1 and x.user_id=$2 and x.opportunity_id=o.id)
       or exists (select 1 from crm_cards k where k.tenant_id=$1 and k.responsavel_id=$2 and k.opportunity_id=o.id and k.etapa not in ('perdida','descartada'))
       or exists (select 1 from analysis_requests r where r.tenant_id=$1 and r.user_id=$2 and r.opportunity_id=o.id)) limit 500`, [...base, d.alertas_desde, tipos, d.is_demo]);
  if (quer("analise")) await rodar(
    `select $1, $2, r.opportunity_id, 'analise', 'analise:'||a.id, '{}'::jsonb from analysis_requests r join opportunity_analyses a on a.opportunity_id=r.opportunity_id and a.status='concluida'
     where r.tenant_id=$1 and r.user_id=$2 and r.status='concluida' and a.concluido_em > greatest($3::timestamptz, now() - interval '3 days')`, [d.tenant_id, d.user_id, d.alertas_desde]);
  if (quer("tarefa")) await rodar(
    `select $1, $2, c.opportunity_id, 'tarefa', 'tarefa:'||t.id||':'||t.vence_em, jsonb_build_object('titulo', t.titulo, 'vence', t.vence_em, 'cartao', c.id) from crm_tasks t join crm_cards c on c.id=t.card_id
     where t.tenant_id=$1 and t.responsavel_id=$2 and t.concluida_em is null and c.etapa not in ('perdida','descartada')
     and t.vence_em between (now() at time zone 'America/Sao_Paulo')::date - 7 and (now() at time zone 'America/Sao_Paulo')::date + t.lembrete_dias`, [d.tenant_id, d.user_id]);
  return n;
}

export interface ItemAlerta {
  id: string; tipo: TipoAlerta; dados: { titulo?: string; vence?: string; cartao?: string; mudanca?: string; campos?: Record<string, { de: unknown; para: unknown }> }; criado_em: Date; lida_em: Date | null;
  opportunity_id: string; objeto: string; orgao_nome: string; uf: string | null; municipio: string | null; modalidade: string; valor_estimado: number | null; encerramento_propostas: Date | null; situacao: string; score: number | null; classificacao: string | null;
}
const ITEM = `n.id, n.tipo, n.dados, n.criado_em, n.lida_em, n.opportunity_id, o.objeto, o.orgao_nome, o.uf, o.municipio, o.modalidade, o.valor_estimado, o.encerramento_propostas, o.situacao, m.score, m.classificacao
  from notifications n join opportunities o on o.id=n.opportunity_id left join opportunity_matches m on m.opportunity_id=o.id and m.tenant_id=n.tenant_id`;

/** Ainda não enviados por este canal, não lidos na tela e que ainda servem. */
export const pendentesDeEnvio = async (pool: Pool, d: Destinatario, canal: Canal) => (await pool.query(
  `select ${ITEM} where n.tenant_id=$1 and n.user_id=$2 and n.${canal}_id is null and n.lida_em is null and n.criado_em >= greatest($3::timestamptz, now() - interval '4 days')
   and (n.tipo in ('situacao','analise','tarefa') or o.encerramento_propostas is null or o.encerramento_propostas > now()) and (n.tipo not in ('nova','urgencia') or o.situacao='divulgada')
   order by m.score desc nulls last, o.encerramento_propostas limit 500`, [d.tenant_id, d.user_id, canal === "email" ? d.email_desde : d.whatsapp_desde])).rows as ItemAlerta[];
export const resumoFeito = async (pool: Pool, d: Destinatario, canal: Canal, dia: string) =>
  ((await pool.query("select 1 from deliveries where tenant_id=$1 and user_id=$2 and canal=$3 and chave=$4", [d.tenant_id, d.user_id, canal, `resumo:${dia}`])).rowCount ?? 0) > 0;
export const enviosHoje = async (pool: Pool, d: Destinatario, canal: Canal) => (await pool.query(
  "select count(*) as n from deliveries where tenant_id=$1 and user_id=$2 and canal=$3 and status<>'cancelada' and criado_em >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'", [d.tenant_id, d.user_id, canal])).rows[0].n as number;

/** Reserva os alertas para um envio numa única instrução: dois workers nunca mandam o mesmo aviso. */
export const criarEnvio = async (pool: Pool, d: Destinatario, canal: Canal, ids: string[], chaveResumo: string | null) => (await pool.query(
  `with e as (insert into deliveries (tenant_id, user_id, canal, chave, resumo, quantidade) values ($1,$2,$3,coalesce($4,'agora:'||gen_random_uuid()),$4 is not null,$6) on conflict do nothing returning id)
   , livres as (select id from notifications where id = any($5) and ${canal}_id is null for update skip locked)
   update notifications n set ${canal}_id=e.id from e, livres where n.id=livres.id returning e.id`, [d.tenant_id, d.user_id, canal, chaveResumo, ids, ids.length])).rows[0]?.id as string | undefined;

export interface Envio { id: string; tenant_id: string; user_id: string; canal: Canal; resumo: boolean; tentativas: number }
/** Pega o próximo envio. Um e-mail interrompido no meio é refeito; um WhatsApp, não, para não duplicar mensagem paga. */
export async function proximoEnvio(pool: Pool, canais: Canal[]): Promise<Envio | null> {
  await pool.query("update deliveries set status='falha', erro='Envio interrompido, sem confirmação', atualizado_em=now() where status='enviando' and canal='whatsapp' and atualizado_em < now() - interval '10 minutes'");
  return (await pool.query(
    `update deliveries set status='enviando', tentativas=tentativas+1, atualizado_em=now() where id = (select id from deliveries where canal=any($1)
       and ((status='pendente' and proxima_em <= now()) or (status='enviando' and canal='email' and atualizado_em < now() - interval '10 minutes')) order by criado_em limit 1 for update skip locked)
     returning id, tenant_id, user_id, canal, resumo, tentativas`, [canais])).rows[0] ?? null;
}
export const itensDoEnvio = async (pool: Pool, e: Envio) => (await pool.query(`select ${ITEM} where n.${e.canal}_id=$1 order by m.score desc nulls last, o.encerramento_propostas`, [e.id])).rows as ItemAlerta[];
export const envioFeito = (pool: Pool, id: string, providerId: string | null) => pool.query("update deliveries set status='enviada', provider_id=$2, erro=null, enviado_em=now(), atualizado_em=now() where id=$1", [id, providerId]);
export const envioCancelado = (pool: Pool, id: string, motivo: string) => pool.query("update deliveries set status='cancelada', erro=$2, atualizado_em=now() where id=$1", [id, motivo]);
/** Sem `esperaMin`, a falha é definitiva. */
export const envioFalhou = (pool: Pool, id: string, erro: string, esperaMin: number | null) => pool.query(
  "update deliveries set status=case when $3::int is null then 'falha' else 'pendente' end, erro=$2, proxima_em=now() + make_interval(mins => coalesce($3,0)), atualizado_em=now() where id=$1", [id, erro.slice(0, 500), esperaMin]);

export const limparAlertas = async (pool: Pool) => {
  await pool.query("delete from notifications where criado_em < now() - interval '180 days'");
  await pool.query("delete from deliveries where criado_em < now() - interval '180 days'");
};
/** Fontes sem nenhuma coleta concluída no período: silêncio aqui faria o cliente perder prazo. */
// contratos fecham um dia por vez, então o limite deles é maior
export const fontesParadas = async (pool: Pool, horas: number) => (await pool.query(
  `select source, max(finalizado_em) filter (where status='sucesso') as ultima from collection_runs group by source
   having coalesce(max(finalizado_em) filter (where status='sucesso'), 'epoch') < now() - make_interval(hours => case source when 'PNCP_CONTRATOS' then greatest($1, 36) else $1 end)`, [horas])).rows as { source: string; ultima: Date | null }[];

// ---------- Web (sempre sob RLS da pessoa) ----------
export const lerAlertas = async (db: Db, comScore: boolean, f: { naoLidos?: boolean; tipo?: TipoAlerta; pagina: number; porPagina: number }) => {
  const onde = "where ($1::boolean is not true or n.lida_em is null) and ($2::text is null or n.tipo=$2)", v = [f.naoLidos ?? false, f.tipo ?? null];
  const itens = (await db.query(`select ${ITEM} ${onde} order by n.criado_em desc, n.id limit ${f.porPagina} offset ${(f.pagina - 1) * f.porPagina}`, v)).rows as ItemAlerta[];
  const c = (await db.query(`select count(*) as total from notifications n ${onde}`, v)).rows[0];
  return { total: c.total as number, itens: comScore ? itens : itens.map((i) => ({ ...i, score: null, classificacao: null })) };
};
export const contarNaoLidos = async (db: Db) => (await db.query("select count(*) as n from notifications where lida_em is null")).rows[0].n as number;
export const alertasDaOportunidade = async (db: Db, id: string) => (await db.query("select id from notifications where opportunity_id=$1 and lida_em is null", [id])).rows.map((r) => r.id as string);
export const marcarLidos = async (db: Db, ids: string[] | null) => (await db.query("update notifications set lida_em=now() where lida_em is null and ($1::uuid[] is null or id=any($1))", [ids])).rowCount ?? 0;
export async function lerPreferencias(db: Db) {
  const p = (await db.query("select dados from notification_preferences")).rows[0], w = (await db.query("select telefone, confirmado_em, codigo_expira > now() as aguardando from user_whatsapp")).rows[0];
  return { prefs: preferenciasSchema.catch(preferenciasSchema.parse({})).parse(p?.dados ?? {}), whatsapp: (w ?? null) as { telefone: string; confirmado_em: Date | null; aguardando: boolean | null } | null,
    envios: (await db.query("select canal, status, quantidade, resumo, coalesce(enviado_em, criado_em) as em from deliveries order by criado_em desc limit 10")).rows as { canal: Canal; status: string; quantidade: number; resumo: boolean; em: Date }[] };
}
export const salvarPreferencias = (db: Db, p: Preferencias) => db.query("select app.preferencias_salvar($1)", [p]);
export type InicioWhatsapp = "ok" | "sem_permissao" | "demonstracao" | "plano" | "aguarde";
export const iniciarWhatsapp = async (db: Db, telefone: string, codigo: Buffer, texto: string) => (await db.query("select app.whatsapp_iniciar($1,$2,$3) r", [telefone, codigo, texto])).rows[0].r as InicioWhatsapp;
export const confirmarWhatsapp = async (db: Db, codigo: Buffer) => (await db.query("select app.whatsapp_confirmar($1) r", [codigo])).rows[0].r as "ok" | "expirado" | "bloqueado" | "errado";
export const removerWhatsapp = (db: Db) => db.query("select app.whatsapp_remover()");
export const pararWhatsapp = async (pool: Pool, quem: { telefone?: string; bsuid?: string; mensagem?: string }) => (await pool.query("select app.whatsapp_parar($1,$2,$3) n", [quem.telefone ?? null, quem.bsuid ?? null, quem.mensagem ?? null])).rows[0].n as number;
export const statusWhatsapp = (pool: Pool, id: string, status: "entregue" | "lida" | "falha", erro: string | null, bsuid: string | null) => pool.query("select app.whatsapp_status($1,$2,$3,$4)", [id, status, erro, bsuid]);
export const cancelarEmail = async (pool: Pool, token: string) => (await pool.query("select app.email_cancelar($1) r", [token])).rows[0].r as boolean;
export type TipoFalhaEmail = "hard" | "soft" | "atraso" | "spam" | "erro";
export interface EventoEmail { evento: string; email: string; tipo: TipoFalhaEmail; motivo: string | null; em: Date; mensagem: string | null }
export const registrarEventoEmail = async (pool: Pool, e: EventoEmail) => (await pool.query("select app.email_evento($1,$2,$3,$4,$5,$6) r", [e.evento, e.email, e.tipo, e.motivo, e.em, e.mensagem])).rows[0].r as "repetido" | "registrado" | "bloqueado";
/** Falha vista pelo worker ao enviar. `inexistente` só quando o servidor disse que a caixa não existe. */
export const registrarFalhaEnvio = async (pool: Pool, email: string, inexistente: boolean, motivo: string) => { await pool.query("select app.email_falha_envio($1,$2,$3)", [email, inexistente, motivo]); };
export const emailBloqueado = async (pool: Pool, email: string, pedidoPelaPessoa: boolean) => (await pool.query("select app.email_bloqueado($1,$2) r", [email, pedidoPelaPessoa])).rows[0].r as boolean;
export const minhasFalhasEmail = async (db: Db) => (await db.query("select * from app.minhas_falhas_email()")).rows as { tipo: TipoFalhaEmail; motivo: string | null; ocorrido_em: Date }[];
export const meuEmailDevolvido = async (db: Db) => (await db.query("select app.meu_email_devolvido() r")).rows[0].r as boolean;
