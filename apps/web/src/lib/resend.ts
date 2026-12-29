import { createHmac, timingSafeEqual } from "node:crypto";
import type { EventoEmail } from "@licita/db";

const TOLERANCIA_S = 300;
/** Assinatura no padrão Standard Webhooks (Svix): HMAC de "id.horário.corpo". O horário limita a repetição de um aviso capturado. */
export function assinaturaValida(segredo: string, h: Headers, corpo: string, agora = Date.now()): boolean {
  const id = h.get("svix-id"), hora = h.get("svix-timestamp"), chave = Buffer.from(segredo.trim().replace(/^whsec_/, ""), "base64");
  if (!id || !hora || !/^\d+$/.test(hora) || !chave.length || Math.abs(agora / 1000 - Number(hora)) > TOLERANCIA_S) return false;
  const certa = Buffer.from(`v1,${createHmac("sha256", chave).update(`${id}.${hora}.${corpo}`).digest("base64")}`);
  // durante a troca do segredo chegam várias assinaturas; basta uma
  return (h.get("svix-signature") ?? "").split(" ").some((a) => { const b = Buffer.from(a); return b.length === certa.length && timingSafeEqual(b, certa); });
}

interface Evento { type?: string; created_at?: string; data?: { to?: unknown; message_id?: unknown; bounce?: Detalhe; suppressed?: Detalhe; failed?: { reason?: unknown } } }
interface Detalhe { type?: unknown; subType?: unknown; message?: unknown }
/** Problema da mensagem, não do endereço: entra no histórico sem contar para o bloqueio. */
const CONTEUDO = new Set(["contentrejected", "messagetoolarge", "attachmentrejected"]);
const TIPOS: Record<string, EventoEmail["tipo"]> = { "email.complained": "spam", "email.suppressed": "hard", "email.delivery_delayed": "atraso", "email.failed": "erro" };
export function lerEvento(e: Evento, id: string): EventoEmail[] {
  const d = e?.data, b = d?.bounce ?? d?.suppressed, sub = typeof b?.subType === "string" ? b.subType.toLowerCase() : "";
  const tipo = e?.type === "email.bounced" ? (String(b?.type).toLowerCase() === "permanent" ? "hard" as const : CONTEUDO.has(sub) ? "erro" as const : "soft" as const) : TIPOS[e?.type ?? ""];
  const em = new Date(e?.created_at ?? NaN);
  if (!tipo || Number.isNaN(em.getTime()) || !Array.isArray(d?.to)) return [];
  const motivo = [b?.subType ?? b?.type, b?.message ?? d.failed?.reason].filter((x) => typeof x === "string" && x).join(": ") || null;
  return d.to.filter((x): x is string => typeof x === "string" && x.includes("@")).slice(0, 50).map((email) => ({ evento: id, email: email.trim(), tipo, motivo, em, mensagem: typeof d.message_id === "string" ? d.message_id : null }));
}
