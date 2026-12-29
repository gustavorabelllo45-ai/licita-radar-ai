import { diaBrasilia, UFS } from "@licita/core";
import { ingerir, recalcular, gravarDetalhes, pendentesDeDetalhe, type Pool } from "@licita/db";
import { MODALIDADE_COMPRAS, type ComprasClient, type Pagina, type PncpClient } from "@licita/sources";
import type { Logger } from "pino";

export interface Contexto { pool: Pool; pncp: PncpClient; compras: ComprasClient; log: Logger; agora?: () => Date }
export interface Alvo { fonte: "PNCP" | "COMPRAS_GOV"; stream: "proposta" | "atualizacao" | "publicacao"; modalidade: number; uf: string }

const somar = (dia: string, n: number) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/**
 * Coleta incremental e retomável. O cursor guarda até que dia a coleta está completa e, se a janela
 * parar no meio, a próxima página. A primeira janela de cada dia
 * repete a véspera; as demais, só o dia corrente. A gravação é idempotente.
 */
export async function coletar(ctx: Contexto, alvo: Alvo, diasIniciais = 7) {
  const { pool, log } = ctx;
  const chave = [alvo.fonte, alvo.stream, alvo.modalidade, alvo.uf];
  // uma coleta por alvo de cada vez, mesmo com vários workers
  const trava = await pool.connect();
  let perdida: Error | undefined;
  const aoPerder = (e: Error) => { perdida = e; };
  trava.on("error", aoPerder);
  try {
    if (!(await trava.query("select pg_try_advisory_lock(hashtextextended($1, 1)) as ok", [chave.join("|")])).rows[0].ok) return null;
    const hoje = diaBrasilia(ctx.agora?.() ?? new Date());
    const cur = (await pool.query("select completo_ate, janela_inicio, janela_fim, proxima_pagina, atualizado_em > now() - interval '1 day' as recente from collection_cursors where source=$1 and stream=$2 and modalidade=$3 and uf=$4", chave)).rows[0];
    let inicio: string, fim: string, pagina: number;
    // retoma só janela recente: a paginação de uma janela antiga já se deslocou
    if (cur?.janela_fim && cur.recente) ({ janela_inicio: inicio, janela_fim: fim, proxima_pagina: pagina } = cur);
    else {
      pagina = 1;
      fim = alvo.stream === "proposta" ? somar(hoje, 120) : hoje;
      inicio = alvo.stream === "proposta" ? hoje : cur?.completo_ate ? (cur.completo_ate === hoje ? hoje : somar(cur.completo_ate, -1)) : cur?.janela_inicio ?? somar(hoje, -diasIniciais);
    }
    const run = (await pool.query("insert into collection_runs (source, stream, modalidade, uf, janela_inicio, janela_fim) values ($1,$2,$3,nullif($4,''),$5,$6) returning id", [...chave, inicio, fim])).rows[0].id as string;
    const c = { paginas: 0, recebidos: 0, novos: 0, alterados: 0, inalterados: 0, invalidos: 0 };
    const ids: string[] = [];
    const salvarRun = (status: string, erro: string | null) => pool.query(
      `update collection_runs set status=$2, paginas=$3, recebidos=$4, novos=$5, alterados=$6, inalterados=$7, invalidos=$8, erro=$9, finalizado_em=case when $2='executando' then null else now() end where id=$1`,
      [run, status, c.paginas, c.recebidos, c.novos, c.alterados, c.inalterados, c.invalidos, erro]);
    const salvarCursor = (completo: string | null, ini: string | null, f: string | null, prox: number) => pool.query(
      `insert into collection_cursors values ($1,$2,$3,$4,$5,$6,$7,$8,now()) on conflict (source, stream, modalidade, uf) do update
       set completo_ate=coalesce(excluded.completo_ate, collection_cursors.completo_ate), janela_inicio=excluded.janela_inicio, janela_fim=excluded.janela_fim, proxima_pagina=excluded.proxima_pagina, atualizado_em=now()`,
      [...chave, completo, ini, f, prox]);
    try {
      for (;;) {
        if (perdida) throw perdida;
        const consulta = { inicio, fim, pagina, modalidade: alvo.modalidade, uf: alvo.uf || undefined };
        const p: Pagina = alvo.fonte === "PNCP" ? await ctx.pncp.contratacoes({ ...consulta, stream: alvo.stream }) : await ctx.compras.contratacoes(consulta);
        c.paginas++;
        c.recebidos += p.registros.length + p.invalidos.length;
        c.invalidos += p.invalidos.length;
        for (const i of p.invalidos) log.warn({ ...alvo, pagina, ...i }, "registro inválido descartado");
        for (const r of p.registros) {
          const g = await ingerir(pool, r);
          c[({ novo: "novos", alterado: "alterados", inalterado: "inalterados" } as const)[g.resultado]]++;
          if (g.resultado !== "inalterado") ids.push(g.id);
        }
        // página inteira ilegível indica mudança no formato da fonte: parar e avisar
        if (p.invalidos.length && !p.registros.length) throw new Error(`Formato inesperado: ${p.invalidos.length} registros ilegíveis na página ${pagina}. ${p.invalidos[0]!.motivo}`);
        if (pagina >= p.totalPaginas) break;
        pagina++;
        await salvarCursor(null, inicio, fim, pagina);
        await salvarRun("executando", null);
      }
      await salvarCursor(alvo.stream === "proposta" ? hoje : fim, null, null, 1);
      await salvarRun("sucesso", null);
      log.info({ ...alvo, inicio, fim, ...c }, "coleta concluída");
    } catch (e) {
      const erro = (e as Error).message.slice(0, 1000);
      await salvarCursor(null, inicio, fim, pagina);
      await salvarRun("falha", erro);
      log.error({ ...alvo, pagina, erro, ...c }, "coleta interrompida; será retomada desta página");
      throw e;
    } finally {
      if (ids.length) await recalcular(pool, { ids: [...new Set(ids)] });
    }
    return c;
  } finally {
    await trava.query("select pg_advisory_unlock_all()").catch(() => {});
    trava.off("error", aoPerder);
    trava.release(perdida);
  }
}

/** Primeira execução busca tudo que está aberto; depois, só o que mudou. */
export async function alvos(pool: Pool, modalidades: number[], ufs: string[]): Promise<Alvo[]> {
  const feitos = new Set((await pool.query("select modalidade, uf from collection_cursors where source='PNCP' and stream='proposta' and completo_ate is not null")).rows.map((r) => `${r.modalidade}|${r.uf}`));
  const lista = ufs.length ? ufs : [""];
  const out: Alvo[] = [];
  for (const uf of lista) {
    for (const m of modalidades) {
      // a consulta nacional de abertas devolve erro 500 em pregão e dispensa; por estado ela responde
      for (const e of uf ? [uf] : UFS) if (!feitos.has(`${m}|${e}`)) out.push({ fonte: "PNCP", stream: "proposta", modalidade: m, uf: e });
      out.push({ fonte: "PNCP", stream: "atualizacao", modalidade: m, uf });
    }
    for (const m of new Set(modalidades.map((m) => MODALIDADE_COMPRAS[m]).filter((m) => m !== undefined)))
      out.push({ fonte: "COMPRAS_GOV", stream: "publicacao", modalidade: m, uf });
  }
  return out;
}

export async function detalhar(ctx: Contexto, limite = 100, id?: string) {
  let ok = 0, falhas = 0;
  for (const o of await pendentesDeDetalhe(ctx.pool, limite, id)) {
    try {
      const docs = await ctx.pncp.documentos(o.cnpj, o.ano, o.sequencial);
      await gravarDetalhes(ctx.pool, o.id, "PNCP", docs, await ctx.pncp.itens(o.cnpj, o.ano, o.sequencial));
      ok++;
    } catch (e) { falhas++; ctx.log.warn({ id: o.id, erro: (e as Error).message }, "falha ao obter documentos e itens"); }
  }
  ctx.log.info({ ok, falhas }, "documentos e itens atualizados");
  return { ok, falhas };
}
