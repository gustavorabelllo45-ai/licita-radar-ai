import { painel } from "@licita/db";
import { comSessao, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s) => Response.json(await comSessao(s, (db) => painel(db, s.limites.score))));
