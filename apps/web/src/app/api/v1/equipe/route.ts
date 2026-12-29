import { lerConvites, lerEquipe } from "@licita/db";
import { comSessao, gestor, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s) => Response.json(await comSessao(s, async (db) => ({ membros: await lerEquipe(db), convites: gestor(s) ? await lerConvites(db) : [] }))));
