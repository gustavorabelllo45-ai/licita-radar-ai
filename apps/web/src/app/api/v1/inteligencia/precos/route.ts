import { linkControle, mercadoSchema } from "@licita/core";
import { auditar, lerPrecos } from "@licita/db";
import { vencedor } from "@/components/mercado";
import { csv } from "@/lib/csv";
import { data } from "@/lib/format";
import { exigirInteligencia } from "@/lib/mercado";
import { comSessao, ErroApi, limitar, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s, req) => {
  exigirInteligencia(s); await limitar(`csv:${s.tenant_id}`, 10);
  const f = mercadoSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  if (!f.q) throw new ErroApi(422, "Informe o item que deseja buscar.");
  const termos = f.q.split(",").map((x) => x.trim()).filter(Boolean);
  const p = await comSessao(s, async (db) => { const x = await lerPrecos(db, termos, f.uf ?? null, 5000); await auditar(db, s.tenant_id, s.user_id, "inteligencia.exportacao", { tipo: "precos", linhas: x.itens.length }); return x; });
  return csv("precos-homologados", [...(s.is_demo ? ["DADOS FICTÍCIOS"] : []), "Item", "Unidade", "Quantidade", "Estimado unitário (R$)", "Homologado unitário (R$)", "Vencedor", "CNPJ do vencedor", "Órgão", "UF", "Resultado em", "Fonte"], p.itens.map((x) => [...(s.is_demo ? ["fictício"] : []), x.descricao, x.und, x.quantidade, x.estimado, x.homologado, vencedor(x), x.fornecedor_ni, x.orgao, x.uf, x.data && data(x.data), linkControle(x.compra_controle)]));
});
