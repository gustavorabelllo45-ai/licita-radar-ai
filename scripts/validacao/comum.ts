import path from "node:path";
import type { Analise, PaginaLida } from "@licita/core";
import type { Uso } from "@licita/ai";

export interface Edital { id: string; orgao: string; local: string; modalidade: string; objeto: string; link: string | null; paginas: (PaginaLida & { documento: string })[] }
export interface Resultado { id: string; modelo: string; segundos: number; uso: Uso | null; analise: Analise | null; erro: string | null }
export const PASTA = path.resolve(process.env.VALIDACAO_DIR || "data/validacao"), AMOSTRA = path.join(PASTA, "amostra.json.gz");
/** Tamanho máximo da resposta pedido em `LicitaAi`. */
const SAIDA_MAXIMA = 40_000;
/** Pior caso: 2,5 caracteres por token, resposta no tamanho máximo e a segunda tentativa que `LicitaAi` faz quando o formato vem errado. */
export const piorCaso = (e: Edital, maxCaracteres: number, custo: (entrada: number, saida: number) => number | null) =>
  2 * (custo(Math.ceil(Math.min(maxCaracteres, e.paginas.reduce((s, p) => s + p.texto.length, 0)) / 2.5) + 5000, SAIDA_MAXIMA) ?? Infinity);
