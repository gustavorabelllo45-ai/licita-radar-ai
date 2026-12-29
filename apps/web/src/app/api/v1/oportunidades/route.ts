import { filtrosSchema } from "@licita/core";
import { buscarOportunidades } from "@licita/db";
import { comSessao, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s, req) => {
  const f = filtrosSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await comSessao(s, (db) => buscarOportunidades(db, f, s.limites.score)));
});
