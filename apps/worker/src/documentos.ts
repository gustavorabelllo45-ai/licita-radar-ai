import { createHash } from "node:crypto";
import { documentosExigidos, type Diferencas, type PaginaLida } from "@licita/core";
import { AnaliseErro, PROMPT_VERSAO, type LicitaAi } from "@licita/ai";
import * as db from "@licita/db";
import { comparar, extrair, guardar, localizarTrechos, semRepetidas, sha256 } from "@licita/docs";
import { detalhar, type Contexto } from "./collect";

export interface ContextoDocs extends Contexto { arquivos: string; maxBytes: number; modelo: string; ia: Pick<LicitaAi, "analisar"> | null }
/** Semelhança mínima para tratar um arquivo novo como outra edição do mesmo documento. */
const MESMA_EDICAO = 50;

async function lerDocumento(ctx: ContextoDocs, d: db.DocPendente): Promise<boolean> {
  try {
    const b = await ctx.pncp.baixar(d.url, ctx.maxBytes);
    if (sha256(b) === d.sha) { await db.marcarVerificado(ctx.pool, d.id, null); return false; }
    const sha = await guardar(ctx.arquivos, b), l = await extrair(b, d.titulo);
    let diferencas: Diferencas | null = null;
    if (d.versao) diferencas = comparar(await db.paginasDaVersao(ctx.pool, d.id, d.versao), l.paginas);
    else if (d.tipo && l.paginas.length) for (const p of await db.parecidos(ctx.pool, d)) {
      const x = comparar(await db.paginasDaVersao(ctx.pool, p.id, p.versao), l.paginas);
      if (x.semelhanca >= MESMA_EDICAO && x.semelhanca > (diferencas?.semelhanca ?? 0) && x.totalIncluidos + x.totalRemovidos) diferencas = { ...x, base: p.titulo };
    }
    const v = await db.gravarVersao(ctx.pool, d, { sha256: sha, bytes: b.length, formato: l.formato, status: l.status, avisos: l.avisos, paginas: l.paginas, trechos: localizarTrechos(semRepetidas(l.paginas)), diferencas });
    ctx.log.info({ documento: d.id, versao: v, formato: l.formato, status: l.status, paginas: l.paginas.length, ocr: l.paginas.filter((p) => p.ocr).length }, "documento lido");
    return true;
  } catch (e) {
    // outra tarefa gravou a mesma versão enquanto esta lia
    if ((e as { code?: string }).code === "23505") return false;
    const erro = (e as Error).message.slice(0, 500);
    await db.marcarVerificado(ctx.pool, d.id, erro);
    ctx.log.warn({ documento: d.id, erro }, "falha ao ler documento");
    return false;
  }
}

/** Texto usado na busca por exigências e na IA: sem arquivos repetidos nem cabeçalho e rodapé. */
export async function texto(ctx: Pick<ContextoDocs, "pool">, oportunidade: string) {
  const porDoc = new Map<string, db.PaginaDeDocumento[]>(), donos = new Map<string, string>();
  for (const p of await db.textoDaLicitacao(ctx.pool, oportunidade)) {
    if ((donos.get(p.sha) ?? donos.set(p.sha, p.documento).get(p.sha)) !== p.documento) continue;
    porDoc.set(p.sha, [...(porDoc.get(p.sha) ?? []), p]);
  }
  return [...porDoc.values()].flatMap((ps) => semRepetidas(ps).map((p: PaginaLida, i) => ({ ...p, documento: ps[i]!.documento, sha: ps[i]!.sha })));
}
export async function atualizarExigidos(ctx: ContextoDocs, oportunidade: string) {
  const paginas = await texto(ctx, oportunidade);
  await db.gravarExigidos(ctx.pool, oportunidade, paginas.length ? documentosExigidos(paginas) : null);
  await db.recalcular(ctx.pool, { ids: [oportunidade] });
}

/** Baixa, versiona e lê os documentos pendentes. Devolve as licitações já analisadas cujo texto mudou. */
export async function lerPendentes(ctx: ContextoDocs, limite = 60, oportunidade?: string) {
  const pendentes = await db.pendentesDeLeitura(ctx.pool, limite, oportunidade), mudou = new Set<string>();
  for (const d of pendentes) if (await lerDocumento(ctx, d)) mudou.add(d.opportunity_id);
  const reanalisar: string[] = [];
  for (const id of mudou) {
    await atualizarExigidos(ctx, id);
    if (await db.temPedido(ctx.pool, id)) reanalisar.push(id);
  }
  return { verificados: pendentes.length, licitacoes: mudou.size, reanalisar };
}

/** Uma chamada de IA por conjunto de documentos, qualquer que seja o número de empresas interessadas. */
export async function analisar(ctx: ContextoDocs, oportunidade: string, ultima = true): Promise<string> {
  if (!ctx.ia) throw new Error("IA não configurada");
  if (!(await db.temPedido(ctx.pool, oportunidade))) return "sem pedido";
  await detalhar(ctx, 1, oportunidade);
  await lerPendentes(ctx, 100, oportunidade);
  const paginas = await texto(ctx, oportunidade);
  if (!paginas.some((p) => p.texto.trim())) {
    const aviso = "Não foi possível obter texto legível dos documentos desta licitação. Abra os originais.";
    if (!ultima) throw new Error(aviso);
    await db.encerrarPedidos(ctx.pool, oportunidade, aviso);
    return "sem texto";
  }
  const hash = createHash("sha256").update(JSON.stringify([PROMPT_VERSAO, ctx.modelo, [...new Set(paginas.map((p) => p.sha))]])).digest("hex");
  const a = await db.abrirAnalise(ctx.pool, oportunidade, hash, ctx.modelo, PROMPT_VERSAO);
  if (a.feita) { await db.encerrarPedidos(ctx.pool, oportunidade, null); return "reaproveitada"; }
  try {
    const r = await ctx.ia.analisar(paginas);
    await db.concluirAnalise(ctx.pool, a.id, r.analise, r.uso);
    await db.encerrarPedidos(ctx.pool, oportunidade, null);
    ctx.log.info({ oportunidade, ...r.uso, descartados: r.analise.descartados, paginas: r.analise.paginasLidas }, "análise concluída");
    return "concluida";
  } catch (e) {
    const x = e instanceof AnaliseErro ? e : null, desistir = ultima || (x && !x.repetir);
    ctx.log.error({ oportunidade, tipo: x?.tipo, erro: (e as Error).message, uso: x?.uso }, "falha na análise");
    await db.falharAnalise(ctx.pool, a.id, (e as Error).message.slice(0, 500), x?.uso);
    if (!desistir) throw e;
    await db.encerrarPedidos(ctx.pool, oportunidade, x?.tipo === "recusada" ? "A IA não conseguiu analisar este documento. Leia o original." : "A análise falhou e não contou na sua cota. Tente de novo mais tarde.");
    return "falha";
  }
}
