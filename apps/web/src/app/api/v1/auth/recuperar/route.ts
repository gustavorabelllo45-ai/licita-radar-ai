import { z } from "zod";
import { corpo, enviarLink, ip, limitar, rota } from "@/lib/server";
/** Responde igual exista ou não a conta. */
export const POST = rota(async (req) => {
  const { email } = z.object({ email: z.email("E-mail inválido").max(254) }).parse(await corpo(req, 2000));
  await limitar(`recuperar-ip:${await ip()}`, 60, 3600);
  await limitar(`recuperar:${email.toLowerCase()}`, 3, 3600);
  enviarLink(email, "senha");
  return Response.json({ ok: true });
});
