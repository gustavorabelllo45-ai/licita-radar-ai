import { adminAssinatura, STATUS_ASSINATURA, type StatusAssinatura } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, ErroApi, idValido, rotaAdmin } from "@/lib/server";
const schema = z.object({ plano: z.enum(["basico", "pro", "premium"]), status: z.enum(Object.keys(STATUS_ASSINATURA) as [StatusAssinatura]), ate: z.iso.date("Data inválida").nullable() })
  .refine((d) => d.status !== "teste" || d.ate, { path: ["ate"], message: "Informe até quando vai o teste" });
export const PUT = rotaAdmin(async (s, req, p) => {
  const id = idValido(p.id, "Empresa não encontrada."), d = schema.parse(await corpo(req, 1000));
  if (id === s.tenant_id && d.status === "suspensa") throw new ErroApi(409, "Você não pode suspender a empresa em que está agora.");
  if (!(await comSessao(s, (db) => adminAssinatura(db, id, d)))) throw new ErroApi(404, "Empresa não encontrada ou de demonstração.");
  return Response.json({ ok: true });
});
