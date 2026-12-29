import { calcularScore, perfilSchema } from "@licita/core";
import type { Pool } from "./pool";
import { SELECAO_OPORTUNIDADE } from "./ingest";

const iso = (r: any) => ({ ...r, encerramentoPropostas: r.encerramentoPropostas?.toISOString() ?? null });

/**
 * Recalcula scores. Sem filtros, cobre todas as empresas e licitações em aberto.
 * Processa em lotes por id para não carregar a base inteira em memória.
 */
export async function recalcular(pool: Pool, alvo: { tenantId?: string; ids?: string[] } = {}, lote = 1000): Promise<number> {
  const perfis = (await pool.query(
    `select p.tenant_id, p.versao, p.dados, t.is_demo from company_profiles p join tenants t on t.id=p.tenant_id where ($1::uuid is null or p.tenant_id=$1)`,
    [alvo.tenantId ?? null])).rows.map((r) => ({ ...r, perfil: perfilSchema.safeParse(r.dados) }));
  let total = 0;
  for (const p of perfis) {
    if (!p.perfil.success) continue;
    let ultimo = "00000000-0000-0000-0000-000000000000";
    for (;;) {
      const { rows } = await pool.query(
        `select o.id, o.documentos_exigidos as "documentosExigidos", ${SELECAO_OPORTUNIDADE} from opportunities o where o.is_demo=$1 and o.id > $2 and ($3::uuid[] is null or o.id = any($3))
         and ($3::uuid[] is not null or o.encerramento_propostas is null or o.encerramento_propostas > now() - interval '2 days') order by o.id limit $4`,
        [p.is_demo, ultimo, alvo.ids ?? null, lote]);
      if (!rows.length) break;
      const res = rows.map((r) => ({ id: r.id, ...calcularScore(p.perfil.data!, iso(r)) }));
      await pool.query(
        `insert into opportunity_matches (tenant_id, opportunity_id, score, classificacao, confianca, detalhes, perfil_versao)
         select $1, x.id, x.score, x.classificacao, x.confianca, x.detalhes, $2 from jsonb_to_recordset($3) as x(id uuid, score int, classificacao text, confianca int, detalhes jsonb)
         on conflict (tenant_id, opportunity_id) do update set score=excluded.score, classificacao=excluded.classificacao, confianca=excluded.confianca,
         detalhes=excluded.detalhes, perfil_versao=excluded.perfil_versao, calculado_em=now() where opportunity_matches.perfil_versao <= excluded.perfil_versao`,
        [p.tenant_id, p.versao, JSON.stringify(res.map((r) => ({ id: r.id, score: r.score, classificacao: r.classificacao, confianca: r.confianca, detalhes: { criterios: r.criterios, avisos: r.avisos, notaSemSituacao: r.notaSemSituacao } })))]);
      total += rows.length;
      ultimo = rows.at(-1)!.id;
    }
  }
  return total;
}

/** Licitações reais relevantes para algum cliente que precisam de documentos e itens (de novo, se mudaram). */
export const pendentesDeDetalhe = async (pool: Pool, limite = 100, id?: string) => (await pool.query(
  `select o.id, o.orgao_cnpj as cnpj, o.ano, o.sequencial from opportunities o
   where not o.is_demo and o.numero_controle_pncp is not null and o.orgao_cnpj is not null and o.ano is not null and o.sequencial is not null
   and ($2::uuid is null or o.id=$2) and ($2::uuid is not null or o.encerramento_propostas > now()) and (o.detalhado_em is null or o.detalhado_em < o.alterado_em or o.detalhado_em < now() - interval '1 day')
   and ($2::uuid is not null or exists (select 1 from opportunity_matches m where m.opportunity_id=o.id and m.score >= 60)
     or exists (select 1 from analysis_requests r where r.opportunity_id=o.id)) order by o.encerramento_propostas limit $1`, [limite, id ?? null])).rows as
  { id: string; cnpj: string; ano: number; sequencial: number }[];
