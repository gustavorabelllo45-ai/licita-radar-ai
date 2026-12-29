import { linkControle, mercadoSchema } from "@licita/core";
import { auditar, lerContratos } from "@licita/db";
import { csv } from "@/lib/csv";
import { data, dataHora } from "@/lib/format";
import { exigirInteligencia, recorteDe } from "@/lib/mercado";
import { comSessao, limitar, rotaPrivada } from "@/lib/server";
export const GET = rotaPrivada(async (s, req) => {
  exigirInteligencia(s); await limitar(`csv:${s.tenant_id}`, 10);
  const f = mercadoSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  const l = await comSessao(s, async (db) => { const x = await lerContratos(db, (await recorteDe(db, s.tenant_id, f)).r, f.ordem, 5000); await auditar(db, s.tenant_id, s.user_id, "inteligencia.exportacao", { tipo: "contratos", linhas: x.length }); return x; });
  const dia = (v: string | null) => v && data(v);
  return csv("contratos", [...(s.is_demo ? ["DADOS FICTÍCIOS"] : []), "Objeto", "Órgão", "CNPJ do órgão", "UF", "Município", "Fornecedor", "CNPJ do fornecedor", "Valor (R$)", "Assinatura", "Início", "Fim", "Publicação", "Fonte", "Coletado em"], l.map((c) => [...(s.is_demo ? ["fictício"] : []), c.objeto, c.orgao_nome, c.orgao_cnpj, c.uf, c.municipio, c.fornecedor_nome, c.fornecedor_ni, c.valor, dia(c.assinado_em), dia(c.vigencia_inicio), dia(c.vigencia_fim), data(c.publicado_em), linkControle(c.numero_controle), dataHora(c.coletado_em)]));
});
