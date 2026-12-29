import { detalharOportunidade } from "@licita/db";
import { z } from "zod";
import { comSessao, ErroApi, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s, _req, { id }) => {
  const o = z.uuid().safeParse(id).success ? await comSessao(s, (db) => detalharOportunidade(db, id!, s.limites.score)) : null;
  if (!o) throw new ErroApi(404, "Licitação não encontrada.");
  return Response.json(o);
});
