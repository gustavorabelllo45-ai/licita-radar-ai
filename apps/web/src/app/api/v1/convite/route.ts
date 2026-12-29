import { aceitarConvite, verConvite } from "@licita/db";
import { z } from "zod";
import { corpo, ErroApi, gravarCookie, infra, ip, limitar, rota } from "@/lib/server";
const VENCIDO = "Este convite expirou, foi cancelado ou já foi usado. Peça outro a quem convidou.";
/** Sem senha, só mostra o convite; com senha, aceita. O token vai no corpo para não ficar em logs. */
export const POST = rota(async (req) => {
  await limitar(`convite-ip:${await ip()}`, 60, 900);
  const d = z.object({ token: z.string().min(20).max(100), senha: z.string().min(1).max(200).optional(), nome: z.string().trim().min(2, "Informe seu nome").max(120).optional(), termos: z.boolean().optional() }).parse(await corpo(req, 2000));
  const c = await verConvite(infra().pool, d.token);
  if (!c) throw new ErroApi(404, VENCIDO);
  if (d.senha === undefined) return Response.json(c);
  if (c.tem_conta) await limitar(`login:${c.email.toLowerCase()}`, 10, 900);
  else z.object({ nome: z.string({ error: "Informe seu nome" }), senha: z.string().min(12, "Use ao menos 12 caracteres"), termos: z.literal(true, "É preciso aceitar o tratamento de dados") }).parse(d);
  const r = await aceitarConvite(infra().pool, d.token, { senha: d.senha, nome: d.nome });
  if (r === "senha") throw new ErroApi(401, "Senha incorreta.", { senha: "Senha incorreta" });
  if (r === "limite") throw new ErroApi(403, "A equipe já está completa no plano atual. Avise quem convidou.");
  if (typeof r === "string") throw new ErroApi(409, VENCIDO);
  await gravarCookie(r.token);
  return Response.json({ ok: true });
});
