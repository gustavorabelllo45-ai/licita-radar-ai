import { criarCartao, detalharOportunidade, lerQuadro } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, ErroApi, LIMITE_CRM, podeEditar, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s) => Response.json(await comSessao(s, (db) => lerQuadro(db, s.limites.score))));
export const POST = rotaPrivada(async (s, req) => {
  podeEditar(s);
  const { oportunidade } = z.object({ oportunidade: z.uuid() }).parse(await corpo(req, 1000));
  const r = await comSessao(s, async (db) => (await detalharOportunidade(db, oportunidade, false)) && criarCartao(db, s, oportunidade));
  if (!r) throw new ErroApi(404, "Licitação não encontrada.");
  if (r === "limite") throw new ErroApi(403, LIMITE_CRM);
  return Response.json(r, { status: r.novo ? 201 : 200 });
});
