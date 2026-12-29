import { cadastrar } from "@licita/db";
import { z } from "zod";
import { corpo, enviarLink, ErroApi, gravarCookie, infra, ip, limitar, rota } from "@/lib/server";
const schema = z.object({
  nome: z.string().trim().min(2, "Informe seu nome").max(120), empresa: z.string().trim().min(2, "Informe a empresa").max(200),
  email: z.email("E-mail inválido").max(254), senha: z.string().min(12, "Use ao menos 12 caracteres").max(200),
  termos: z.literal(true, "É preciso aceitar o tratamento de dados"),
});
export const POST = rota(async (req) => {
  await limitar(`cadastro:${await ip()}`, 20, 3600);
  const d = schema.parse(await corpo(req, 4000));
  const s = await cadastrar(infra().pool, d);
  if (!s) throw new ErroApi(409, "Já existe uma conta com este e-mail.", { email: "E-mail já cadastrado" });
  await gravarCookie(s.token);
  enviarLink(d.email, "email");
  return Response.json({ ok: true }, { status: 201 });
});
