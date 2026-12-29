import { auditar, mudarPapel, removerMembro } from "@licita/db";
import { z } from "zod";
import { comSessao, conferirEquipe, corpo, idValido, rotaPrivada } from "@/lib/server";
const NAO = "Pessoa não encontrada.";
export const PATCH = rotaPrivada(async (s, req, p) => {
  const id = idValido(p.id, NAO), { papel } = z.object({ papel: z.enum(["owner", "admin", "analista", "leitor"]) }).parse(await corpo(req, 500));
  conferirEquipe(await comSessao(s, async (db) => { const r = await mudarPapel(db, id, papel); if (r === "ok") await auditar(db, s.tenant_id, s.user_id, "equipe.papel", { usuario: id, papel }); return r; }));
  return Response.json({ ok: true });
});
export const DELETE = rotaPrivada(async (s, _r, p) => {
  const id = idValido(p.id, NAO);
  conferirEquipe(await comSessao(s, async (db) => { const r = await removerMembro(db, id); if (r === "ok") await auditar(db, s.tenant_id, id === s.user_id ? null : s.user_id, "equipe.removido", { usuario: id }); return r; }));
  return Response.json({ ok: true });
});
