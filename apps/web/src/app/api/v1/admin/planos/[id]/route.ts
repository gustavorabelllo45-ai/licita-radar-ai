import { adminPlano, auditar } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, ErroApi, rotaAdmin } from "@/lib/server";
const n = (max: number) => z.number().int("Use um número inteiro").min(0).max(max);
export const PUT = rotaAdmin(async (s, req, p) => {
  const d = z.object({ preco: z.number().min(0).max(100_000).nullable(), usuarios: n(1000).min(1, "Ao menos 1"), analises: n(100_000), cartoes: n(100_000).nullable() }).parse(await corpo(req, 1000));
  if (!(await comSessao(s, async (db) => (await adminPlano(db, p.id!, d)) && (await auditar(db, s.tenant_id, s.user_id, "plataforma.plano", { plano: p.id, ...d }), true)))) throw new ErroApi(404, "Plano não encontrado.");
  return Response.json({ ok: true });
});
