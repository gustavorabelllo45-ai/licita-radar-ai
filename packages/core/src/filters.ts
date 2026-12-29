import { z } from "zod";
import { ufSchema } from "./profile";

const csv = <T extends z.ZodType>(item: T) =>
  z.preprocess((v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : v), z.array(item).max(50).optional());
const num = z.coerce.number().nonnegative().max(1e13).optional();
const vazio = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === "" ? undefined : v), s);

export const REGIOES = ["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"] as const;

export const filtrosSchema = z.object({
  q: vazio(z.string().trim().max(200).optional()),
  uf: csv(ufSchema),
  regiao: vazio(z.enum(REGIOES).optional()),
  municipio: vazio(z.string().trim().max(120).optional()),
  orgao: vazio(z.string().trim().max(200).optional()),
  modalidade: csv(z.coerce.number().int().min(1).max(99)),
  srp: vazio(z.enum(["true", "false"]).transform((v) => v === "true").optional()),
  valorMin: vazio(num), valorMax: vazio(num),
  publicadoDe: vazio(z.iso.date().optional()), publicadoAte: vazio(z.iso.date().optional()),
  encerraAte: vazio(z.iso.date().optional()),
  situacao: vazio(z.enum(["abertas", "encerradas", "suspensas", "canceladas", "todas"]).default("abertas")),
  scoreMin: vazio(z.coerce.number().int().min(0).max(100).optional()),
  ordem: vazio(z.enum(["score", "prazo", "recentes", "valor"]).default("score")),
  pagina: vazio(z.coerce.number().int().min(1).max(10_000).default(1)),
  porPagina: vazio(z.coerce.number().int().min(1).max(100).default(20)),
});
export type Filtros = z.infer<typeof filtrosSchema>;
