import { meuEmailDevolvido } from "@licita/db";
import { canaisAtivos, comSessao, enviarLink, ErroApi, limitar, rotaPrivada } from "@/lib/server";
export const POST = rotaPrivada(async (s) => {
  if (s.is_demo) throw new ErroApi(403, "A conta de demonstração não envia mensagens.");
  if (!(await canaisAtivos()).email) throw new ErroApi(503, "O envio de e-mails está indisponível no momento.");
  await limitar(`confirmacao:${s.user_id}`, 3, 3600);
  // insistir em endereço que devolve prejudica a entrega de todos os clientes
  if (await comSessao(s, meuEmailDevolvido)) await limitar(`confirmacao-devolvido:${s.user_id}`, 1, 86_400);
  enviarLink(s.email, "email");
  return Response.json({ ok: true });
});
