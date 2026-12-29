import { createHmac, timingSafeEqual } from "node:crypto";
import { pararWhatsapp, statusWhatsapp } from "@licita/db";
import { infra } from "@/lib/server";

const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const STATUS = { delivered: "entregue", read: "lida", failed: "falha" } as const;
const PARAR = new Set(["sair", "parar", "pare", "cancelar", "stop", "descadastrar"]);

/** Verificação do endereço, feita pela Meta ao cadastrar o webhook. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, token = process.env.WHATSAPP_VERIFY_TOKEN;
  return token && q.get("hub.mode") === "subscribe" && igual(q.get("hub.verify_token") ?? "", token)
    ? new Response(q.get("hub.challenge") ?? "", { headers: { "content-type": "text/plain" } }) : new Response(null, { status: 403 });
}
interface Aviso { entry?: { changes?: { value?: {
  statuses?: { id?: string; status?: string; recipient_user_id?: string; errors?: { code?: number; title?: string }[] }[];
  messages?: { from?: string; from_user_id?: string; context?: { id?: string }; text?: { body?: string }; button?: { text?: string } }[];
} }[] }[] }
/** Estados de entrega e pedidos de saída. Só vale com a assinatura da Meta sobre o corpo exato. */
export async function POST(req: Request) {
  const segredo = process.env.WHATSAPP_APP_SECRET;
  if (!segredo) return new Response(null, { status: 404 });
  const corpo = await req.text();
  if (corpo.length > 3_500_000) return new Response(null, { status: 413 });
  if (!igual(req.headers.get("x-hub-signature-256") ?? "", `sha256=${createHmac("sha256", segredo).update(corpo).digest("hex")}`)) return new Response(null, { status: 401 });
  let j: Aviso;
  try { j = JSON.parse(corpo); } catch { return new Response(null, { status: 400 }); }
  try {
    for (const v of (j.entry ?? []).flatMap((e) => e.changes ?? []).map((c) => c.value)) {
      for (const s of v?.statuses ?? []) {
        const st = STATUS[s.status as keyof typeof STATUS], e = s.errors?.[0];
        if (st && s.id) await statusWhatsapp(infra().pool, s.id, st, e ? `${e.code ?? ""} ${e.title ?? ""}`.trim() : null, s.recipient_user_id ?? null);
      }
      for (const m of v?.messages ?? []) {
        if (!PARAR.has((m.text?.body ?? m.button?.text ?? "").trim().toLowerCase().replace(/[.!]+$/, ""))) continue;
        const n = await pararWhatsapp(infra().pool, { telefone: m.from, bsuid: m.from_user_id, mensagem: m.context?.id });
        // sem correspondência, alguém pediu para sair e continuaria recebendo: exige atenção
        console[n ? "log" : "error"](JSON.stringify({ level: n ? "info" : "error", msg: n ? "WhatsApp desativado por resposta" : "pedido de saída sem número correspondente", quantidade: n }));
      }
    }
  } catch (e) {
    // erro faz a Meta reenviar; as operações podem repetir sem efeito duplicado
    console.error(JSON.stringify({ level: "error", msg: "webhook do WhatsApp", erro: (e as Error).message }));
    return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 200 });
}
