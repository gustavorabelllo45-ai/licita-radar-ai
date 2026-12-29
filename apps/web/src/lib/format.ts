const TZ = "America/Sao_Paulo";
export const brl = (v: number | null | undefined) => v == null ? "Não informado" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const brlCurto = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
export const numero = (v: number) => v.toLocaleString("pt-BR");
export const data = (v: Date | string | null) => v ? new Date(v).toLocaleDateString("pt-BR", { timeZone: TZ }) : "Não informado";
export const dataHora = (v: Date | string | null) => v ? new Date(v).toLocaleString("pt-BR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }) : "Não informado";
export function restante(v: Date | null) {
  if (!v) return { texto: "Sem prazo informado", urgente: false };
  const h = (v.getTime() - Date.now()) / 36e5;
  if (h <= 0) return { texto: "Encerrada", urgente: false };
  if (h < 24) return { texto: `${Math.max(1, Math.floor(h))} h restantes`, urgente: true };
  const d = Math.floor(h / 24);
  return { texto: `${d} ${d === 1 ? "dia restante" : "dias restantes"}`, urgente: d < 5 };
}
export const CLASSES: Record<string, string> = { alta: "Alta compatibilidade", boa: "Boa oportunidade", analisar: "Necessita análise", baixa: "Baixa compatibilidade" };
export const MUDANCAS: Record<string, string> = {
  retificacao: "Retificação", prazo: "Prazo alterado", valor: "Valor alterado", suspensao: "Suspensa", revogacao: "Revogada", anulacao: "Anulada", exclusao: "Excluída", reativacao: "Retomada", documento: "Novo documento", documento_alterado: "Documento alterado",
};
export const FONTES: Record<string, string> = { PNCP: "PNCP", COMPRAS_GOV: "Compras.gov.br", DEMO: "Dados fictícios" };
