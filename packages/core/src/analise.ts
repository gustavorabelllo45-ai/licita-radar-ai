import { z } from "zod";

/** Página, planilha ou bloco de um documento, na ordem em que foi lido. */
export interface PaginaLida { arquivo: string; unidade: "página" | "planilha" | "bloco"; numero: number; texto: string; ocr: boolean }
export interface Trecho { tema: string; arquivo: string; unidade: string; numero: number; ocr: boolean; trecho: string }
/** Momento em que o edital pede o documento. */
export const FASES = { habilitacao: "Na habilitação", proposta: "Com a proposta", contratacao: "Para contratar e durante o contrato", pagamento: "Para receber o pagamento", conferir: "Momento a conferir no edital" } as const;
export type Fase = keyof typeof FASES;
export interface LocalExigencia { documento: string; unidade: string; numero: number; trecho: string }
/** `fase` falta nos registros gravados antes da separação: valem como habilitação. `outras`: fases em que o mesmo documento volta a ser pedido. */
export interface DocumentoExigido extends LocalExigencia { id: string; nome: string; fase?: Fase; outras?: (LocalExigencia & { fase: Fase })[] }
export interface Diferencas { incluidos: string[]; removidos: string[]; totalIncluidos: number; totalRemovidos: number; semelhanca: number; /** Outro documento usado como base, quando o órgão publica a retificação como arquivo novo. */ base?: string }

export const NAO_IDENTIFICADO = "NÃO IDENTIFICADO NO DOCUMENTO";

const citacoes = z.array(z.object({ ref: z.string(), trecho: z.string() }));
const fato = z.object({ identificado: z.boolean(), texto: z.string(), citacoes });
const itemCitado = z.object({ texto: z.string(), citacoes });
export const FATOS = {
  objeto: "Objeto", orgao: "Órgão contratante", valor_estimado: "Valor estimado", abertura: "Abertura da sessão", prazo_propostas: "Prazo das propostas",
  criterio_julgamento: "Critério de julgamento", modalidade: "Modalidade", garantias: "Garantias", pagamento: "Pagamento", local_execucao: "Local de execução", prazo_contratual: "Prazo contratual",
} as const;
export type ChaveFato = keyof typeof FATOS;
export const CATEGORIAS = { juridica: "Jurídica", fiscal: "Fiscal", trabalhista: "Trabalhista", economica: "Econômico-financeira", tecnica: "Técnica", declaracao: "Declarações" } as const;

/** Formato que a IA deve devolver. Nada daqui chega à tela sem passar por `verificar`. */
export const respostaSchema = z.object({
  resumo: z.string(),
  fatos: z.object(Object.fromEntries(Object.keys(FATOS).map((k) => [k, fato])) as Record<ChaveFato, typeof fato>),
  habilitacao: z.array(z.object({ categoria: z.enum(Object.keys(CATEGORIAS) as [keyof typeof CATEGORIAS]), texto: z.string(), citacoes })),
  documentos: z.array(itemCitado),
  exigencias_tecnicas: z.array(itemCitado),
  penalidades: z.array(itemCitado),
  riscos: z.array(z.object({ gravidade: z.enum(["alta", "media", "baixa"]), titulo: z.string(), texto: z.string(), citacoes })),
});
export type RespostaIa = z.infer<typeof respostaSchema>;

export interface Citacao { documento: string; arquivo: string; unidade: string; numero: number; ocr: boolean; trecho: string }
export interface Fato { identificado: boolean; texto: string; conferir: boolean; citacoes: Citacao[] }
export interface ItemAnalise { texto: string; conferir: boolean; citacoes: Citacao[] }
export interface Analise {
  resumo: string | null;
  fatos: Record<ChaveFato, Fato>;
  habilitacao: (ItemAnalise & { categoria: keyof typeof CATEGORIAS })[];
  documentos: ItemAnalise[]; exigencias_tecnicas: ItemAnalise[]; penalidades: ItemAnalise[];
  riscos: (ItemAnalise & { titulo: string; gravidade: "alta" | "media" | "baixa" })[];
  /** Itens que a IA devolveu sem trecho comprovável no documento e que por isso não são exibidos. */
  descartados: number;
  paginasLidas: number; paginasTotal: number; paginasOcr: number;
}
