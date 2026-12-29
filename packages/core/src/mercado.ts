import { z } from "zod";
import { ufSchema } from "./profile";

export interface Contrato {
  numeroControle: string; compraControle: string | null; orgaoCnpj: string; orgaoNome: string; unidadeNome: string | null; uf: string | null; municipio: string | null;
  fornecedorTipo: string; fornecedorNi: string | null; fornecedorNome: string; objeto: string; tipo: string | null; categoria: string | null; numero: string | null;
  valor: number | null; assinadoEm: string | null; vigenciaInicio: string | null; vigenciaFim: string | null; publicadoEm: string; atualizadoNaFonte: string | null;
}
export interface Premio { item: number; sequencial: number; descricao: string; tipo: string | null; unidade: string | null; quantidade: number | null; valorEstimado: number | null; valorHomologado: number; fornecedorNi: string | null; fornecedorNome: string; resultadoEm: string | null }

const vazio = (v: unknown) => (v === "" ? undefined : v);
const cnpj = z.preprocess((v) => (typeof v === "string" ? v.replace(/[.\-/\s]/g, "").toUpperCase() || undefined : v), z.string().regex(/^[0-9A-Z]{12}\d{2}$/, "Informe um CNPJ com 14 caracteres.").optional());
export const mercadoSchema = z.object({
  q: z.preprocess(vazio, z.string().trim().min(2).max(1500).optional()), uf: z.preprocess(vazio, ufSchema.optional()),
  orgao: cnpj, fornecedor: cnpj,
  meses: z.preprocess(vazio, z.coerce.number().pipe(z.union([z.literal(3), z.literal(6), z.literal(12)])).default(12)),
  ordem: z.preprocess(vazio, z.enum(["recentes", "valor", "vencimento"]).default("recentes")), pagina: z.preprocess(vazio, z.coerce.number().int().min(1).max(200).default(1)),
});
export type FiltroMercado = z.infer<typeof mercadoSchema>;

/** Número de controle do PNCP: CNPJ, tipo (1 compra, 2 contrato), sequencial e ano. */
export function lerControle(v: string | null | undefined) {
  const m = /^([0-9A-Z]{14})-([12])-(\d{1,9})\/(\d{4})$/.exec(v ?? "");
  return m ? { cnpj: m[1]!, tipo: m[2] === "1" ? "compra" as const : "contrato" as const, sequencial: Number(m[3]), ano: Number(m[4]) } : null;
}
export function linkControle(v: string | null | undefined) {
  const c = lerControle(v);
  return c && `https://pncp.gov.br/app/${c.tipo === "compra" ? "editais" : "contratos"}/${c.cnpj}/${c.ano}/${c.sequencial}`;
}
