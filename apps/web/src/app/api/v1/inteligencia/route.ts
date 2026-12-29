import { mercadoSchema } from "@licita/core";
import { lerCobertura, lerMercado } from "@licita/db";
import { exigirInteligencia, recorteDe } from "@/lib/mercado";
import { comSessao, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s, req) => {
  exigirInteligencia(s);
  const f = mercadoSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await comSessao(s, async (db) => { const { r } = await recorteDe(db, s.tenant_id, f); return { recorte: r, cobertura: await lerCobertura(db), ...await lerMercado(db, r) }; }));
});
