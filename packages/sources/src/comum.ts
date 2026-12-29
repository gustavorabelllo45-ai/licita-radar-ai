import type { RegistroColetado } from "@licita/core";
import { z } from "zod";

export interface Pagina<T = RegistroColetado> { registros: T[]; invalidos: { indice: number; motivo: string }[]; totalPaginas: number; totalRegistros: number }

/** As fontes informam horário de Brasília sem fuso; o Brasil não tem horário de verão desde 2019. */
export function data(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00-03:00` : /(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s.replace(" ", "T")}-03:00`;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
export const situacao = (id: unknown) =>
  ({ 2: "revogada", 3: "anulada", 4: "suspensa" } as const)[Number(id) as 2 | 3 | 4] ?? "divulgada";

/** Valor zero costuma significar orçamento sigiloso ou não informado, então não é tratado como preço. */
export const dinheiro = (v: number | null | undefined) => (v && v > 0 ? v : null);
export const linkHttp = (v: string | null | undefined) => {
  if (!v) return null;
  try { const u = new URL(v); return u.protocol === "https:" || u.protocol === "http:" ? u.href : null; } catch { return null; }
};
export const linkPncp = (cnpj: string, ano: number, seq: number) => `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${seq}`;

export const str = z.union([z.string(), z.number()]).transform(String).nullish().transform((v) => v?.trim() || null);
export const num = z.coerce.number().nullish().transform((v) => v ?? null);
export const bool = z.boolean().nullish().transform((v) => v ?? null);

export function lerPagina<T = RegistroColetado>(bruto: unknown, chave: "data" | "resultado", converter: (r: unknown) => T): Pagina<T> {
  if (bruto === null) return { registros: [], invalidos: [], totalPaginas: 0, totalRegistros: 0 };
  // Envelope fora do esperado é erro, nunca "zero resultados".
  const env = z.object({ [chave]: z.array(z.unknown()), totalPaginas: z.coerce.number(), totalRegistros: z.coerce.number() }).parse(bruto) as unknown as
    { totalPaginas: number; totalRegistros: number } & Record<string, unknown[]>;
  const p: Pagina<T> = { registros: [], invalidos: [], totalPaginas: env.totalPaginas, totalRegistros: env.totalRegistros };
  env[chave]!.forEach((r, indice) => {
    try { p.registros.push(converter(r)); }
    catch (e) { p.invalidos.push({ indice, motivo: e instanceof z.ZodError ? z.prettifyError(e) : String(e) }); }
  });
  return p;
}
