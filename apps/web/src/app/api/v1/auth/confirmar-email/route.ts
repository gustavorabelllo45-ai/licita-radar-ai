import { confirmarEmail } from "@licita/db";
import { z } from "zod";
import { corpo, ErroApi, infra, ip, limitar, rota } from "@/lib/server";
export const POST = rota(async (req) => {
  await limitar(`confirmar:${await ip()}`, 60, 900);
  const { token } = z.object({ token: z.string().max(100) }).parse(await corpo(req, 2000));
  if (!(await confirmarEmail(infra().pool, token))) throw new ErroApi(400, "Este link expirou ou já foi usado. Peça outro em Alertas, Preferências.");
  return Response.json({ ok: true });
});
