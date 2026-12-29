import { preferenciasSchema } from "@licita/core";
import { auditar, lerPreferencias, salvarPreferencias } from "@licita/db";
import { comSessao, corpo, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s) => Response.json(await comSessao(s, lerPreferencias)));
export const PUT = rotaPrivada(async (s, req) => {
  const p = preferenciasSchema.parse(await corpo(req));
  await comSessao(s, async (db) => { await salvarPreferencias(db, p); await auditar(db, s.tenant_id, s.user_id, "alertas.preferencias", { email: p.email, whatsapp: p.whatsapp, frequencia: p.frequencia }); });
  return Response.json({ ok: true });
});
