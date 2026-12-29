import { cookies } from "next/headers";
import { sair } from "@licita/db";
import { COOKIE, infra, rota } from "@/lib/server";
export const POST = rota(async () => {
  const c = await cookies(), t = c.get(COOKIE)?.value;
  if (t) await sair(infra().pool, t);
  c.delete(COOKIE);
  return Response.json({ ok: true });
});
