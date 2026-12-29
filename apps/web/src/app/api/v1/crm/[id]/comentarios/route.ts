import { apagarComentario, comentar } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, erroDeReferencia, ErroApi, idValido, podeEditar, rotaPrivada } from "@/lib/server";
export const POST = rotaPrivada(async (s, req, p) => {
  podeEditar(s);
  const id = idValido(p.id, "Cartão não encontrado."), { texto } = z.object({ texto: z.string().trim().min(1, "Escreva um comentário").max(5000) }).parse(await corpo(req, 25_000));
  await erroDeReferencia(comSessao(s, (db) => comentar(db, s, id, texto)));
  return Response.json({ ok: true }, { status: 201 });
});
export const DELETE = rotaPrivada(async (s, req, p) => {
  const id = idValido(p.id, "Cartão não encontrado."), c = z.object({ id: z.uuid() }).parse(await corpo(req, 500));
  if (!(await comSessao(s, (db) => apagarComentario(db, id, c.id)))) throw new ErroApi(404, "Só quem escreveu pode apagar o comentário.");
  return Response.json({ ok: true });
});
