import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCIA_S = 300;
/** Assinatura no padrão Standard Webhooks (Svix): HMAC de "id.horário.corpo". O horário limita a repetição de um aviso capturado. */
export function assinaturaValida(segredo: string, h: Headers, corpo: string, agora = Date.now()): boolean {
  const id = h.get("svix-id"), hora = h.get("svix-timestamp"), chave = Buffer.from(segredo.trim().replace(/^whsec_/, ""), "base64");
  if (!id || !hora || !/^\d+$/.test(hora) || !chave.length || Math.abs(agora / 1000 - Number(hora)) > TOLERANCIA_S) return false;
  const certa = Buffer.from(`v1,${createHmac("sha256", chave).update(`${id}.${hora}.${corpo}`).digest("base64")}`);
  // durante a troca do segredo chegam várias assinaturas; basta uma
  return (h.get("svix-signature") ?? "").split(" ").some((a) => { const b = Buffer.from(a); return b.length === certa.length && timingSafeEqual(b, certa); });
}

interface Evento { type?: string; created_at?: string; data?: { to?: unknown; message_id?: string; bounce?: { type?: string } } }
/** Só interessa o que é definitivo. Caixa cheia e servidor fora do ar são passageiros, e o provedor já tenta de novo. */
export function lerEvento(e: Evento): { tipo: "devolucao" | "denuncia"; para: string[]; em: Date; mensagem: string | null } | null {
  const tipo = e?.type === "email.complained" ? "denuncia" : e?.type === "email.suppressed" || (e?.type === "email.bounced" && e.data?.bounce?.type?.toLowerCase() === "permanent") ? "devolucao" : null;
  const em = new Date(e?.created_at ?? NaN), para = Array.isArray(e?.data?.to) ? e.data.to.filter((x): x is string => typeof x === "string").map((x) => x.trim()).slice(0, 50) : [];
  return tipo && para.length && !Number.isNaN(em.getTime()) ? { tipo, para, em, mensagem: typeof e.data?.message_id === "string" ? e.data.message_id : null } : null;
}
