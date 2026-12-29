import type { Contrato, Premio } from "@licita/core";
import { transacao, type Db, type Pool } from "./pool";

/** Grava um lote. Só atualiza quando a fonte traz versão mais nova. */
export async function gravarContratos(pool: Pool, lote: Contrato[]) {
  const unicos = [...new Map(lote.map((c) => [c.numeroControle, c])).values()];
  if (!unicos.length) return { novos: 0, alterados: 0 };
  const { rows } = await pool.query(`insert into contracts (numero_controle, compra_controle, orgao_cnpj, orgao_nome, unidade_nome, uf, municipio, fornecedor_tipo, fornecedor_ni, fornecedor_nome, objeto, tipo, categoria, numero, valor, assinado_em, vigencia_inicio, vigencia_fim, publicado_em, atualizado_na_fonte)
    select "numeroControle", "compraControle", "orgaoCnpj", "orgaoNome", "unidadeNome", uf, municipio, "fornecedorTipo", "fornecedorNi", "fornecedorNome", objeto, tipo, categoria, numero, valor, "assinadoEm", "vigenciaInicio", "vigenciaFim", "publicadoEm", "atualizadoNaFonte"
    from jsonb_to_recordset($1) as x("numeroControle" text, "compraControle" text, "orgaoCnpj" text, "orgaoNome" text, "unidadeNome" text, uf text, municipio text, "fornecedorTipo" text, "fornecedorNi" text, "fornecedorNome" text, objeto text, tipo text, categoria text, numero text, valor numeric, "assinadoEm" date, "vigenciaInicio" date, "vigenciaFim" date, "publicadoEm" timestamptz, "atualizadoNaFonte" timestamptz)
    on conflict (numero_controle) do update set compra_controle=excluded.compra_controle, orgao_nome=excluded.orgao_nome, unidade_nome=excluded.unidade_nome, uf=excluded.uf, municipio=excluded.municipio, fornecedor_tipo=excluded.fornecedor_tipo, fornecedor_ni=excluded.fornecedor_ni, fornecedor_nome=excluded.fornecedor_nome,
      objeto=excluded.objeto, tipo=excluded.tipo, categoria=excluded.categoria, numero=excluded.numero, valor=excluded.valor, assinado_em=excluded.assinado_em, vigencia_inicio=excluded.vigencia_inicio, vigencia_fim=excluded.vigencia_fim, atualizado_na_fonte=excluded.atualizado_na_fonte, coletado_em=now()
      where excluded.atualizado_na_fonte > contracts.atualizado_na_fonte returning (xmax = 0) as novo`, [JSON.stringify(unicos)]);
  const novos = rows.filter((r) => r.novo).length;
  return { novos, alterados: rows.length - novos };
}
/** Compras ligadas ao que clientes com inteligência comercial vendem, ainda sem resultado coletado. */
export const comprasSemResultado = async (pool: Pool, limite: number) => (await pool.query(
  `with t as (select app.consulta_termos(array_agg(distinct x)) as q from company_profiles p join tenants t on t.id=p.tenant_id join plans l on l.code=t.plano,
     lateral jsonb_array_elements_text(coalesce(p.dados->'servicos','[]') || coalesce(p.dados->'produtos','[]') || coalesce(p.dados->'palavrasChave','[]')) x where not t.is_demo and (l.limites->>'inteligencia')::boolean)
   select c.compra_controle as compra, max(c.orgao_cnpj) as "orgaoCnpj", max(c.orgao_nome) as "orgaoNome", max(c.uf) as uf, max(c.municipio) as municipio from contracts c, t
   where not c.is_demo and numnode(t.q) > 0 and c.busca @@ t.q and c.compra_controle ~ '^[0-9A-Z]{14}-1-[0-9]+/[0-9]{4}$'
   and not exists (select 1 from award_fetches a where a.compra_controle=c.compra_controle and (a.erro is null or a.tentativas >= 3 or a.coletado_em > now() - interval '6 hours'))
   group by 1 order by max(c.publicado_em) desc limit $1`, [limite])).rows as { compra: string; orgaoCnpj: string; orgaoNome: string; uf: string | null; municipio: string | null }[];
export const gravarPremios = (pool: Pool, c: { compra: string; orgaoCnpj: string; orgaoNome: string; uf: string | null; municipio: string | null }, premios: Premio[], parcial: boolean, erro: string | null = null) => transacao(pool, async (db) => {
  if (!erro) {
    await db.query("delete from awards where compra_controle=$1", [c.compra]);
    await db.query(`insert into awards (compra_controle, orgao_cnpj, orgao_nome, uf, municipio, item, sequencial, descricao, tipo, unidade, quantidade, valor_estimado, valor_homologado, fornecedor_ni, fornecedor_nome, resultado_em)
      select $1, $2, $3, $4, $5, item, sequencial, descricao, tipo, unidade, quantidade, "valorEstimado", "valorHomologado", "fornecedorNi", "fornecedorNome", "resultadoEm" from jsonb_to_recordset($6) as x(item int, sequencial int, descricao text, tipo text, unidade text, quantidade numeric, "valorEstimado" numeric, "valorHomologado" numeric, "fornecedorNi" text, "fornecedorNome" text, "resultadoEm" date)
      on conflict do nothing`, [c.compra, c.orgaoCnpj, c.orgaoNome, c.uf, c.municipio, JSON.stringify(premios)]);
  }
  await db.query("insert into award_fetches (compra_controle, itens, parcial, erro) values ($1,$2,$3,$4) on conflict (compra_controle) do update set itens=excluded.itens, parcial=excluded.parcial, erro=excluded.erro, tentativas=award_fetches.tentativas+1, coletado_em=now()", [c.compra, premios.length, parcial, erro]);
});

// ---------- Consultas da web ----------
export interface Recorte { termos?: string[]; excluir?: string[]; ufs?: string[]; orgao?: string; fornecedor?: string; de?: string }
export interface Ranking { id: string; nome: string; uf?: string | null; contratos: number; valor: number | null; outros: number; ultimo: string }
export interface Mercado {
  kpis: { contratos: number; valor: number; sem_valor: number; p25: number | null; mediana: number | null; p75: number | null; menor: number | null; maior: number | null; orgaos: number; fornecedores: number };
  meses: { mes: string; contratos: number; valor: number; mediana: number | null }[]; ufs: { nome: string; total: number; valor: number }[]; orgaos: Ranking[]; fornecedores: Ranking[];
  recorrentes: { orgao_cnpj: string; orgao: string; fornecedor_ni: string; fornecedor: string; compras: number; contratos: number; valor: number | null; ultimo: string }[];
  vencendo: { numero_controle: string; objeto: string; orgao: string; uf: string | null; fornecedor: string; valor: number | null; fim: string }[];
}
export interface ContratoLista { numero_controle: string; compra_controle: string | null; orgao_cnpj: string; orgao_nome: string; uf: string | null; municipio: string | null; fornecedor_ni: string | null; fornecedor_nome: string; objeto: string; tipo: string | null; numero: string | null; valor: number | null; assinado_em: string | null; vigencia_inicio: string | null; vigencia_fim: string | null; publicado_em: Date; coletado_em: Date }
export interface Cobertura { demo: boolean; dias: number; de?: string; ate?: string; atualizado?: string; contratos?: number; invalidos?: number; por_mes: Record<string, number> }
export interface Precos {
  total: number; unidades: { und: string; n: number; compras: number; minimo: number; p25: number; mediana: number; p75: number; maximo: number; desconto: number | null; de: string | null; ate: string | null }[];
  itens: { compra_controle: string; item: number; descricao: string; und: string; quantidade: number | null; estimado: number | null; homologado: number; fornecedor: string; fornecedor_ni: string | null; vencedores: number; orgao: string; uf: string | null; data: string | null }[];
}
export const lerMercado = async (db: Db, r: Recorte) => (await db.query("select app.mercado($1) as r", [r])).rows[0].r as Mercado;
export const lerContratos = async (db: Db, r: Recorte, ordem: string, limite: number, salto = 0) => (await db.query("select * from app.mercado_contratos($1,$2,$3,$4)", [r, ordem, limite, salto])).rows as ContratoLista[];
export const lerCobertura = async (db: Db) => (await db.query("select app.mercado_cobertura() as r")).rows[0].r as Cobertura;
export const lerPrecos = async (db: Db, termos: string[], uf: string | null, limite = 50) => (await db.query("select app.precos($1,$2,$3) as r", [termos, uf, limite])).rows[0].r as Precos;
