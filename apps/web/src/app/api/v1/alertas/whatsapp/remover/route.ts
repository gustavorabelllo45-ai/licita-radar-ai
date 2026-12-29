import { removerWhatsapp } from "@licita/db";
import { comSessao, rotaPrivada } from "@/lib/server";
export const POST = rotaPrivada(async (s) => { await comSessao(s, removerWhatsapp); return Response.json({ ok: true }); });
