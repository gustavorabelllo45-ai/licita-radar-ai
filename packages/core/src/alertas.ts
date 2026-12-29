import { z } from "zod";
import type { TipoMudanca } from "./changes";
import { ufSchema } from "./profile";

const hora = z.number().int().min(0).max(24);
export const TIPOS_ALERTA = { nova: "Nova oportunidade compatível", urgencia: "Prazo perto do fim", alteracao: "Alteração ou retificação", situacao: "Suspensão ou cancelamento", analise: "Análise de edital pronta", tarefa: "Tarefa do CRM perto do prazo" } as const;
export type TipoAlerta = keyof typeof TIPOS_ALERTA;

export const preferenciasSchema = z.object({
  email: z.boolean().default(true), whatsapp: z.boolean().default(true),
  tipos: z.array(z.enum(Object.keys(TIPOS_ALERTA) as [TipoAlerta])).default(Object.keys(TIPOS_ALERTA) as TipoAlerta[]),
  frequencia: z.enum(["imediato", "diario"]).default("diario"),
  horaResumo: hora.max(23).default(8), urgentesNaHora: z.boolean().default(true),
  horaInicio: hora.max(23).default(7), horaFim: hora.min(1).default(20), fimDeSemana: z.boolean().default(false),
  estados: z.array(ufSchema).max(27).default([]), modalidades: z.array(z.number().int().min(1).max(99)).max(20).default([]),
  scoreMinimo: z.number().int().min(40).max(100).default(60), valorMinimo: z.number().nonnegative().max(1e13).nullable().default(null),
  diasUrgencia: z.number().int().min(1).max(15).default(3),
}).refine((p) => p.horaInicio < p.horaFim, { message: "O fim deve ser depois do início", path: ["horaFim"] })
  .refine((p) => p.horaResumo >= p.horaInicio && p.horaResumo < p.horaFim, { message: "O resumo deve cair dentro do horário de recebimento", path: ["horaResumo"] });
export type Preferencias = z.infer<typeof preferenciasSchema>;

/** Mudar o texto exige nova versão: ela fica gravada com o consentimento. */
export const CONSENTIMENTO_WHATSAPP = { versao: "2026-12-29", texto: "Aceito receber no WhatsApp alertas sobre licitações do Licita Radar AI. Posso parar quando quiser, nesta tela ou respondendo SAIR." };

/** Celular brasileiro em formato internacional, só dígitos; null se não for válido. */
export function celular(v: string): string | null {
  const d = v.replace(/\D/g, "").replace(/^0+/, ""), n = d.length === 11 ? `55${d}` : d;
  return /^55[1-9][1-9]9\d{8}$/.test(n) ? n : null;
}

const TZ = "America/Sao_Paulo";
export function agoraLocal(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour), fimDeSemana: p.weekday === "Sat" || p.weekday === "Sun" };
}
type Pendente = { tipo: TipoAlerta; dados: { mudanca?: string } };
export const urgente = (n: Pendente) => n.tipo === "urgencia" || n.tipo === "situacao" || n.tipo === "tarefa" || n.dados.mudanca === "prazo";
/** O que sai agora: tudo no resumo do dia, só os urgentes fora dele, ou nada. */
export function decidirEnvio<T extends Pendente>(p: Preferencias, pendentes: T[], agora: Date, resumoFeitoHoje: boolean): { itens: T[]; resumo: boolean } {
  const l = agoraLocal(agora), nada = { itens: [], resumo: false };
  if (!pendentes.length || (l.fimDeSemana && !p.fimDeSemana) || l.hora < p.horaInicio || l.hora >= p.horaFim) return nada;
  if (p.frequencia === "imediato") return { itens: pendentes, resumo: false };
  if (!resumoFeitoHoje && l.hora >= p.horaResumo) return { itens: pendentes, resumo: true };
  return p.urgentesNaHora ? { itens: pendentes.filter(urgente), resumo: false } : nada;
}

export const MUDANCAS: Record<TipoMudanca | "documento_alterado", string> = {
  retificacao: "Retificação", prazo: "Prazo alterado", valor: "Valor alterado", suspensao: "Suspensa", revogacao: "Revogada", anulacao: "Anulada", exclusao: "Excluída", reativacao: "Retomada", documento: "Novo documento", documento_alterado: "Documento alterado",
};
export const CAMPOS_MUDANCA: Record<string, string> = { encerramentoPropostas: "Encerramento", aberturaPropostas: "Abertura", valorEstimado: "Valor estimado", objeto: "Objeto", informacaoComplementar: "Informação complementar", situacao: "Situação", modalidade: "Modalidade", modoDisputa: "Modo de disputa", documento: "Documento", srp: "Registro de preços", municipio: "Município", uf: "Estado" };
export const mostrarValor = (campo: string, v: unknown): string => v == null ? "não informado"
  : campo.endsWith("Propostas") ? new Date(String(v)).toLocaleString("pt-BR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" })
  : campo === "valorEstimado" ? Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : typeof v === "boolean" ? (v ? "sim" : "não") : String(v);
export const descreverMudanca = (campos: Record<string, { de: unknown; para: unknown }>) => Object.entries(campos).map(([c, x]) => {
  const corta = (s: string) => (s.length > 160 ? `${s.slice(0, 157)}…` : s);
  return `${CAMPOS_MUDANCA[c] ?? c}: ${x.de != null ? `de ${corta(mostrarValor(c, x.de))} para ` : ""}${corta(mostrarValor(c, x.para))}`;
});
