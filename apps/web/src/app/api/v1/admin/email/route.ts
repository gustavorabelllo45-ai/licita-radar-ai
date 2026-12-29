import { adminDesbloquear, adminEmail } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, ErroApi, rotaAdmin } from "@/lib/server";
export const GET = rotaAdmin(async (s) => Response.json(await comSessao(s, adminEmail)));
export const DELETE = rotaAdmin(async (s, req) => {
  const { email } = z.object({ email: z.string().max(254) }).parse(await corpo(req, 1000));
  if (!(await comSessao(s, (db) => adminDesbloquear(db, email)))) throw new ErroApi(404, "Endereço não está bloqueado ou foi bloqueado por denúncia de spam.");
  return Response.json({ ok: true });
});
