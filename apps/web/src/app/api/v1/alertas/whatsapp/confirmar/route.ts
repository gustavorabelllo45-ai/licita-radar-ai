import { createHash } from "node:crypto";
import { confirmarWhatsapp } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, ErroApi, rotaPrivada } from "@/lib/server";
const ERRO = { errado: "Código incorreto.", expirado: "O código expirou. Peça outro.", bloqueado: "Muitas tentativas. Peça outro código." };
export const POST = rotaPrivada(async (s, req) => {
  const { codigo } = z.object({ codigo: z.string().trim().regex(/^\d{6}$/, "Digite os 6 números") }).parse(await corpo(req, 1000));
  const r = await comSessao(s, (db) => confirmarWhatsapp(db, createHash("sha256").update(codigo).digest()));
  if (r !== "ok") throw new ErroApi(422, ERRO[r], { codigo: ERRO[r] });
  return Response.json({ ok: true });
});
