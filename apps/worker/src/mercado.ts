import { diaBrasilia, lerControle } from "@licita/core";
import { comprasSemResultado, gravarContratos, gravarPremios, type Pool } from "@licita/db";
import type { PncpClient, StreamContrato } from "@licita/sources";
import type { Logger } from "pino";

interface Ctx { pool: Pool; pncp: PncpClient; log: Logger; agora?: () => Date }
export const FONTE_CONTRATOS = "PNCP_CONTRATOS";

/** Dias que faltam, do mais recente para o mais antigo. O dia corrente fica de fora: ainda está recebendo publicações. */
export async function diasPendentes(pool: Pool, hoje: string, dias: number, limite: number) {
  return (await pool.query(`with alvo as (select 'atualizacao' as stream, $1::date - n as dia, 0 as p from generate_series(1, 3) n
      union all select 'publicacao', $1::date - n, 1 from generate_series(1, $2::int) n)
    select a.stream, a.dia, coalesce(d.proxima_pagina, 1) as pagina from alvo a left join contract_days d using (stream, dia) where d.completo_em is null
    -- atualizações só interessam depois que a carga começou
    and (a.stream='publicacao' or exists (select 1 from contract_days x where x.stream='publicacao' and x.dia < a.dia and x.completo_em is not null)) order by a.p, a.dia desc limit $3`, [hoje, dias, limite])).rows as { stream: StreamContrato; dia: string; pagina: number }[];
}
export async function coletarDia(ctx: Ctx, d: { stream: StreamContrato; dia: string; pagina: number }) {
  const { pool, log } = ctx, c = { paginas: 0, recebidos: 0, novos: 0, alterados: 0, invalidos: 0, receita: 0 };
  const run = (await pool.query("insert into collection_runs (source, stream, janela_inicio, janela_fim) values ($1,$2,$3,$3) returning id", [FONTE_CONTRATOS, d.stream, d.dia])).rows[0].id;
  const fim = (erro: string | null) => pool.query("update collection_runs set status=$2, paginas=$3, recebidos=$4, novos=$5, alterados=$6, inalterados=$7, invalidos=$8, erro=$9, finalizado_em=now() where id=$1", [run, erro ? "falha" : "sucesso", c.paginas, c.recebidos, c.novos, c.alterados, Math.max(0, c.recebidos - c.novos - c.alterados - c.invalidos - c.receita), c.invalidos, erro]);
  let pagina = d.pagina;
  try {
    for (;;) {
      const p = await ctx.pncp.contratos(d.stream, d.dia, pagina), g = await gravarContratos(pool, p.registros), lidos = p.registros.length + p.invalidos.length + p.ignorados;
      c.paginas++; c.recebidos += lidos; c.novos += g.novos; c.alterados += g.alterados; c.invalidos += p.invalidos.length; c.receita += p.ignorados;
      if (p.invalidos.length) log.warn({ ...d, pagina, invalidos: p.invalidos.length, exemplo: p.invalidos[0] }, "contratos ilegíveis descartados");
      if (p.invalidos.length && !p.registros.length) throw new Error(`Formato inesperado na página ${pagina}: ${p.invalidos[0]!.motivo}`);
      const acabou = pagina >= p.totalPaginas; pagina++;
      await pool.query(`insert into contract_days (stream, dia, proxima_pagina, recebidos, invalidos, completo_em) values ($1,$2,$3,$4,$5,case when $6 then now() end) on conflict (stream, dia) do update
        set proxima_pagina=excluded.proxima_pagina, recebidos=contract_days.recebidos+excluded.recebidos, invalidos=contract_days.invalidos+excluded.invalidos, completo_em=excluded.completo_em`, [d.stream, d.dia, pagina, lidos, p.invalidos.length, acabou]);
      if (acabou) break;
    }
    await fim(null); log.info({ ...d, ...c }, "contratos do dia coletados");
    return c;
  } catch (e) { await fim((e as Error).message.slice(0, 1000)); throw e; }
}
/** Retoma da página em que parou. Uma falha encerra o ciclo; o próximo continua. */
export async function coletarContratos(ctx: Ctx, dias: number, limite: number) {
  const trava = await ctx.pool.connect();
  try {
    if (!(await trava.query("select pg_try_advisory_lock(727002) as ok")).rows[0].ok) return 0;
    let n = 0;
    for (const d of await diasPendentes(ctx.pool, diaBrasilia(ctx.agora?.() ?? new Date()), dias, limite)) { await coletarDia(ctx, d); n++; }
    return n;
  } finally { await trava.query("select pg_advisory_unlock_all()").catch(() => {}); trava.release(); }
}
export async function coletarResultados(ctx: Ctx, limite: number, maxItens = 40) {
  const r = { compras: 0, itens: 0, falhas: 0 };
  for (const c of await comprasSemResultado(ctx.pool, limite)) {
    const k = lerControle(c.compra)!;
    try { const { premios, parcial } = await ctx.pncp.resultados(k.cnpj, k.ano, k.sequencial, maxItens); await gravarPremios(ctx.pool, c, premios, parcial); r.compras++; r.itens += premios.length; }
    catch (e) { r.falhas++; await gravarPremios(ctx.pool, c, [], false, (e as Error).message.slice(0, 500)); }
  }
  if (r.compras || r.falhas) ctx.log.info(r, "resultados por item coletados");
  return r;
}
