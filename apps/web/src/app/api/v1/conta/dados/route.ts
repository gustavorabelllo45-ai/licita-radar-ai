import { auditar, exportarEmpresa, exportarPessoa } from "@licita/db";
import { z } from "zod";
import { comSessao, ErroApi, limitar, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s, req) => {
  const tipo = z.enum(["pessoa", "empresa"]).parse(new URL(req.url).searchParams.get("tipo"));
  await limitar(`exportar:${s.user_id}`, 10, 3600);
  const dados = await comSessao(s, async (db) => { const x = await (tipo === "pessoa" ? exportarPessoa : exportarEmpresa)(db); if (x) await auditar(db, s.tenant_id, s.user_id, "conta.exportacao", { tipo }); return x; });
  if (!dados) throw new ErroApi(403, "Só o dono da conta pode baixar os dados da empresa.");
  return new Response(JSON.stringify({ gerado_em: new Date().toISOString(), ...(s.is_demo ? { aviso: "DADOS FICTÍCIOS" } : {}), ...dados }, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="dados-${tipo}.json"`, "cache-control": "private, no-store" } });
});
