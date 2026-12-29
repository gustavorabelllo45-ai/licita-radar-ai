import { tarefaSchema } from "@licita/core";
import { apagarTarefa, concluirTarefa, criarTarefa } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, erroDeReferencia, ErroApi, idValido, podeEditar, rotaPrivada } from "@/lib/server";
const NAO = "Cartão não encontrado.";
export const POST = rotaPrivada(async (s, req, p) => {
  podeEditar(s);
  const id = idValido(p.id, NAO), t = tarefaSchema.parse(await corpo(req, 2000));
  await erroDeReferencia(comSessao(s, (db) => criarTarefa(db, s, id, t)));
  return Response.json({ ok: true }, { status: 201 });
});
export const PATCH = rotaPrivada(async (s, req, p) => {
  podeEditar(s);
  const id = idValido(p.id, NAO), t = z.object({ id: z.uuid(), concluida: z.boolean() }).parse(await corpo(req, 500));
  return Response.json({ alterada: await comSessao(s, (db) => concluirTarefa(db, s, id, t.id, t.concluida)) });
});
export const DELETE = rotaPrivada(async (s, req, p) => {
  podeEditar(s);
  const id = idValido(p.id, NAO), t = z.object({ id: z.uuid() }).parse(await corpo(req, 500));
  if (!(await comSessao(s, (db) => apagarTarefa(db, id, t.id)))) throw new ErroApi(404, "Tarefa não encontrada.");
  return Response.json({ ok: true });
});
