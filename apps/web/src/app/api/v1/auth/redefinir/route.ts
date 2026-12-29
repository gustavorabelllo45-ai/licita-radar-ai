import { redefinirSenha } from "@licita/db";
import { z } from "zod";
import { corpo, ErroApi, infra, ip, limitar, rota } from "@/lib/server";
export const POST = rota(async (req) => {
  await limitar(`redefinir:${await ip()}`, 30, 900);
  const { token, senha } = z.object({ token: z.string().max(100), senha: z.string().min(12, "Use ao menos 12 caracteres").max(200) }).parse(await corpo(req, 2000));
  if (!(await redefinirSenha(infra().pool, token, senha))) throw new ErroApi(400, "Este link expirou ou já foi usado. Peça um novo.");
  return Response.json({ ok: true });
});
