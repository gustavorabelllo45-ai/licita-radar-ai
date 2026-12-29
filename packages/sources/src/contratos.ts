import type { Contrato, Premio } from "@licita/core";
import { z } from "zod";
import { bool, data, dinheiro, num, str } from "./comum";

const dia = str.transform((v) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null));
/** Pessoa física entra sem documento e sem nome: basta para contar e somar. */
const fornecedor = (tipo: string | null, ni: string | null, bruto: string | null) => {
  // a razão social de microempreendedor costuma terminar com o CPF
  const nome = bruto?.replace(/\s*-?\s*\b(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})\b/g, "").trim() || null;
  const t = tipo ?? "NI", doc = ni?.replace(/[.\-/\s]/g, "").toUpperCase() ?? "";
  if (t === "PF" || /^\d{11}$/.test(doc)) return { fornecedorTipo: "PF", fornecedorNi: null, fornecedorNome: "Pessoa física" };
  return t === "PJ" && /^[0-9A-Z]{14}$/.test(doc) ? { fornecedorTipo: "PJ", fornecedorNi: doc, fornecedorNome: nome ?? "Nome não informado" } : { fornecedorTipo: t === "PJ" ? "NI" : t, fornecedorNi: null, fornecedorNome: nome ?? "Não informado" };
};
const contrato = z.object({
  numeroControlePNCP: z.string().min(1), numeroControlePncpCompra: str, orgaoEntidade: z.object({ cnpj: z.string().min(1), razaoSocial: z.string() }),
  unidadeOrgao: z.object({ nomeUnidade: str, ufSigla: str, municipioNome: str }).nullish(), tipoContrato: z.object({ nome: str }).nullish(), categoriaProcesso: z.object({ nome: str }).nullish(),
  numeroContratoEmpenho: str, receita: bool, tipoPessoa: str, niFornecedor: str, nomeRazaoSocialFornecedor: str, objetoContrato: z.string().trim().min(1),
  valorInicial: num, valorGlobal: num, dataAssinatura: dia, dataVigenciaInicio: dia, dataVigenciaFim: dia, dataPublicacaoPncp: z.string(), dataAtualizacaoGlobal: str, dataAtualizacao: str,
});
/** null quando o contrato é de receita: o órgão recebe em vez de pagar, e o valor não é preço de compra. */
export function normalizarContrato(bruto: unknown): Contrato | null {
  const c = contrato.parse(bruto), u = c.unidadeOrgao, publicadoEm = data(c.dataPublicacaoPncp);
  if (!publicadoEm) throw new Error("dataPublicacaoPncp inválida");
  if (c.receita) return null;
  return { numeroControle: c.numeroControlePNCP, compraControle: c.numeroControlePncpCompra, orgaoCnpj: c.orgaoEntidade.cnpj, orgaoNome: c.orgaoEntidade.razaoSocial.trim(), unidadeNome: u?.nomeUnidade ?? null, uf: u?.ufSigla ?? null, municipio: u?.municipioNome ?? null,
    ...fornecedor(c.tipoPessoa, c.niFornecedor, c.nomeRazaoSocialFornecedor), objeto: c.objetoContrato.slice(0, 1500), tipo: c.tipoContrato?.nome ?? null, categoria: c.categoriaProcesso?.nome ?? null, numero: c.numeroContratoEmpenho,
    valor: dinheiro(c.valorGlobal) ?? dinheiro(c.valorInicial), assinadoEm: c.dataAssinatura, vigenciaInicio: c.dataVigenciaInicio, vigenciaFim: c.dataVigenciaFim, publicadoEm, atualizadoNaFonte: data(c.dataAtualizacaoGlobal ?? c.dataAtualizacao) };
}
export const itemComResultado = z.object({ numeroItem: z.coerce.number().int(), descricao: z.string(), materialOuServicoNome: str, unidadeMedida: str, quantidade: num, valorUnitarioEstimado: num, temResultado: bool });
export const resultado = z.object({ sequencialResultado: z.coerce.number().int(), tipoPessoa: str, niFornecedor: str, nomeRazaoSocialFornecedor: str, quantidadeHomologada: num, valorUnitarioHomologado: num, dataResultado: dia, dataCancelamento: str });
export function normalizarPremio(i: z.infer<typeof itemComResultado>, r: z.infer<typeof resultado>): Premio | null {
  const v = dinheiro(r.valorUnitarioHomologado);
  if (!v || r.dataCancelamento) return null;
  const f = fornecedor(r.tipoPessoa, r.niFornecedor, r.nomeRazaoSocialFornecedor);
  return { item: i.numeroItem, sequencial: r.sequencialResultado, descricao: i.descricao.slice(0, 2000), tipo: i.materialOuServicoNome, unidade: i.unidadeMedida, quantidade: r.quantidadeHomologada, valorEstimado: dinheiro(i.valorUnitarioEstimado), valorHomologado: v, fornecedorNi: f.fornecedorNi, fornecedorNome: f.fornecedorNome, resultadoEm: r.dataResultado };
}
