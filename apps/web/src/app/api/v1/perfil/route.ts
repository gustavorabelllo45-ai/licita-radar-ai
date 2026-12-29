import { perfilSchema } from "@licita/core";
import { auditar, lerPerfil, salvarPerfil } from "@licita/db";
import { z } from "zod";
import { comSessao, corpo, ErroApi, infra, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s) => Response.json(await comSessao(s, (db) => lerPerfil(db, s.tenant_id))));
export const PUT = rotaPrivada(async (s, req) => {
  if (s.papel !== "owner" && s.papel !== "admin") throw new ErroApi(403, "Só administradores podem alterar o perfil da empresa.");
  const { versao, dados } = z.object({ versao: z.number().int(), dados: z.unknown() }).parse(await corpo(req));
  const perfil = perfilSchema.parse(dados);
  const nova = await comSessao(s, async (db) => {
    const v = await salvarPerfil(db, s.tenant_id, versao, perfil);
    if (v) await auditar(db, s.tenant_id, s.user_id, "perfil.atualizado", { versao: v });
    return v;
  });
  if (!nova) throw new ErroApi(409, "O perfil foi alterado por outra pessoa. Recarregue a página.");
  let recalculo = true;
  try { await infra().scores.add("recalcular", { tenantId: s.tenant_id }, { removeOnComplete: true, removeOnFail: 100 }); }
  catch (e) { recalculo = false; console.error(JSON.stringify({ level: "error", msg: "fila de scores indisponível", erro: (e as Error).message })); }
  return Response.json({ versao: nova, recalculo });
});
