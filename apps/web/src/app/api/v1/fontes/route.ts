import { estadoColeta } from "@licita/db";
import { comSessao, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s) => Response.json(await comSessao(s, estadoColeta)));
