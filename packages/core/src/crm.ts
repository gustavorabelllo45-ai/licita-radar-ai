import { z } from "zod";

/** Nomes do briefing. "Vencida" é a licitação que a empresa ganhou. */
export const ETAPAS = { nova: "Nova oportunidade", analise: "Em análise", aprovada: "Aprovada", documentacao: "Documentação pendente", preparando: "Preparando proposta", enviada: "Proposta enviada", julgamento: "Em julgamento", vencida: "Vencida", perdida: "Perdida", descartada: "Descartada" } as const;
export type Etapa = keyof typeof ETAPAS;
export const ETAPAS_FINAIS: Etapa[] = ["vencida", "perdida", "descartada"];
export const PAPEIS = { owner: "Dono", admin: "Administrador", analista: "Analista", leitor: "Leitor" } as const;
export type Papel = keyof typeof PAPEIS;

export const cartaoSchema = z.object({
  etapa: z.enum(Object.keys(ETAPAS) as [Etapa]), responsavel: z.uuid().nullable(), valorProposta: z.number().nonnegative().max(1e13).nullable(), motivo: z.string().trim().max(500).nullable(),
}).partial().refine((c) => Object.keys(c).length > 0, "Nada para alterar");
export type MudancaCartao = z.infer<typeof cartaoSchema>;
export const tarefaSchema = z.object({ titulo: z.string().trim().min(2, "Descreva a tarefa").max(200), venceEm: z.iso.date("Data inválida").nullable(), responsavel: z.uuid().nullable(), lembreteDias: z.number().int().min(0).max(15).default(1) });
export type NovaTarefa = z.infer<typeof tarefaSchema>;
