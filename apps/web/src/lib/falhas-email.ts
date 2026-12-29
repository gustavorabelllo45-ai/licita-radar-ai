import type { TipoEventoEmail } from "@licita/db";
export const FALHA_EMAIL: Record<TipoEventoEmail, string> = {
  hard: "Endereço recusado ou inexistente", soft: "Falha passageira no destino", atraso: "Entrega atrasada", spam: "Marcado como spam", erro: "Mensagem não enviada", desbloqueio: "Desbloqueado pela administração",
};
