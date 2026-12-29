import { TIPOS_ALERTA, type TipoAlerta } from "@licita/core";
import { lerAlertas } from "@licita/db";
import { z } from "zod";
import { comSessao, rotaPrivada } from "@/lib/server";
const schema = z.object({ tipo: z.enum(Object.keys(TIPOS_ALERTA) as [TipoAlerta]).optional(), naoLidos: z.enum(["true", "false"]).optional().transform((v) => v === "true"), pagina: z.coerce.number().int().min(1).max(1000).default(1) });
export const GET = rotaPrivada(async (s, req) => {
  const f = schema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await comSessao(s, (db) => lerAlertas(db, s.limites.score, { ...f, porPagina: 30 })));
});
