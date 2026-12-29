import { trocarEmpresa } from "@licita/db";
import { cookies } from "next/headers";
import { z } from "zod";
import { COOKIE, corpo, ErroApi, infra, rotaPrivada } from "@/lib/server";
export const POST = rotaPrivada(async (_s, req) => {
  const { id } = z.object({ id: z.uuid() }).parse(await corpo(req, 500));
  if (!(await trocarEmpresa(infra().pool, (await cookies()).get(COOKIE)!.value, id))) throw new ErroApi(404, "Empresa não encontrada.");
  return Response.json({ ok: true });
});
