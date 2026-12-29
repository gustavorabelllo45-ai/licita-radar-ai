import { marcarLidos } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, rotaPrivada } from "@/lib/server";
export const POST = rotaPrivada(async (s, req) => {
  const { ids } = z.object({ ids: z.array(z.uuid()).max(500).nullable() }).parse(await corpo(req));
  return Response.json({ marcados: await comSessao(s, (db) => marcarLidos(db, ids)) });
});
