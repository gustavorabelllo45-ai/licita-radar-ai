import { entrar } from "@licita/db";
import { z } from "zod";
import { corpo, ErroApi, gravarCookie, infra, ip, limitar, rota } from "@/lib/server";
const schema = z.object({ email: z.email().max(254), senha: z.string().min(1).max(200) });
export const POST = rota(async (req) => {
  const d = schema.parse(await corpo(req, 2000));
  await limitar(`login-ip:${await ip()}`, 60);
  await limitar(`login:${d.email.toLowerCase()}`, 10, 900);
  const s = await entrar(infra().pool, d.email, d.senha);
  if (!s) throw new ErroApi(401, "E-mail ou senha incorretos.");
  if (s === "suspensa") throw new ErroApi(403, "O acesso desta empresa está suspenso. Fale com o suporte.");
  await gravarCookie(s.token);
  return Response.json({ ok: true });
});
