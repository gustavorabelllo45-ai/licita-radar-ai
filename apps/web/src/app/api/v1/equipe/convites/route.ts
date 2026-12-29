import { auditar, cancelarConvite, criarConvite, novoToken } from "@licita/db";
import { z } from "zod";
import { canaisAtivos, comSessao, conferirEquipe, corpo, ErroApi, infra, limitar, rotaPrivada } from "@/lib/server";
const schema = z.object({ email: z.email("E-mail inválido").max(254), papel: z.enum(["admin", "analista", "leitor"]) });
export const POST = rotaPrivada(async (s, req) => {
  await limitar(`convite:${s.tenant_id}`, 20, 3600);
  const d = schema.parse(await corpo(req, 1000)), { token, hash } = novoToken(), porEmail = (await canaisAtivos()).email;
  conferirEquipe(await comSessao(s, async (db) => {
    const r = await criarConvite(db, d.email, d.papel, hash, porEmail);
    if (r === "ok") await auditar(db, s.tenant_id, s.user_id, "equipe.convite", { papel: d.papel });
    return r;
  }));
  // Quem convida só vê o link quando não há e-mail; nesse caso o endereço do convidado não conta como confirmado.
  if (!porEmail) return Response.json({ link: `${process.env.APP_ORIGIN ?? "http://localhost:3000"}/convite#t=${token}` }, { status: 201 });
  try { await infra().mensagens.add("convite", { tipo: "convite", para: d.email, empresa: s.empresa, quem: s.nome, token }); }
  catch { throw new ErroApi(503, "O convite foi criado, mas o e-mail não saiu. Convide de novo em instantes."); }
  return Response.json({ ok: true }, { status: 201 });
});
export const DELETE = rotaPrivada(async (s, req) => {
  const { id } = z.object({ id: z.uuid() }).parse(await corpo(req, 500));
  if (!(await comSessao(s, (db) => cancelarConvite(db, id)))) throw new ErroApi(403, "Não foi possível cancelar este convite.");
  return Response.json({ ok: true });
});
