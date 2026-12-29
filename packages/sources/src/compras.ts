import type { RegistroColetado } from "@licita/core";
import { z } from "zod";
import { bool, data, dinheiro, lerPagina, linkPncp, num, situacao, str, type Pagina } from "./comum";
import { HttpFonte, type HttpOpcoes } from "./http";

/** Compras.gov.br usa códigos próprios de modalidade na consulta. Chave: código PNCP. */
export const MODALIDADE_COMPRAS: Record<number, number> = { 4: 3, 5: 3, 6: 5, 7: 5, 8: 6, 9: 7, 12: 12 };

const contratacao = z.object({
  idCompra: z.coerce.string().min(1), numeroControlePNCP: str, anoCompraPncp: num, sequencialCompraPncp: num,
  orgaoEntidadeCnpj: str, orgaoEntidadeRazaoSocial: z.string().min(1), orgaoEntidadeEsferaId: str,
  unidadeOrgaoCodigoUnidade: str, unidadeOrgaoNomeUnidade: str, unidadeOrgaoUfSigla: str, unidadeOrgaoMunicipioNome: str, unidadeOrgaoCodigoIbge: str,
  numeroCompra: str, processo: str, modalidadeIdPncp: num, modalidadeNome: z.string().min(1), modoDisputaNomePncp: str, srp: bool,
  objetoCompra: z.string().min(1), informacaoComplementar: str, situacaoCompraIdPncp: z.union([z.string(), z.number()]).nullish(),
  valorTotalEstimado: num, valorTotalHomologado: num, contratacaoExcluida: bool,
  dataPublicacaoPncp: str, dataAberturaPropostaPncp: str, dataEncerramentoPropostaPncp: str, dataAtualizacaoPncp: str,
});

export function normalizarCompras(bruto: unknown, endpoint: string): RegistroColetado {
  const c = contratacao.parse(bruto);
  return {
    fonte: "COMPRAS_GOV", externalId: c.idCompra, endpoint, payload: bruto,
    oportunidade: {
      // o número de controle do PNCP é o que une as duas fontes
      canonicalKey: c.numeroControlePNCP ?? `COMPRAS_GOV:${c.idCompra}`, numeroControlePncp: c.numeroControlePNCP,
      orgaoCnpj: c.orgaoEntidadeCnpj, orgaoNome: c.orgaoEntidadeRazaoSocial.trim(), esfera: c.orgaoEntidadeEsferaId,
      unidadeCodigo: c.unidadeOrgaoCodigoUnidade, unidadeNome: c.unidadeOrgaoNomeUnidade, uf: c.unidadeOrgaoUfSigla,
      municipio: c.unidadeOrgaoMunicipioNome, municipioIbge: c.unidadeOrgaoCodigoIbge,
      numeroCompra: c.numeroCompra, ano: c.anoCompraPncp, sequencial: c.sequencialCompraPncp, processo: c.processo,
      modalidadeId: c.modalidadeIdPncp, modalidade: c.modalidadeNome.trim(), modoDisputa: c.modoDisputaNomePncp, instrumento: null, srp: c.srp,
      objeto: c.objetoCompra.trim(), informacaoComplementar: c.informacaoComplementar,
      valorEstimado: dinheiro(c.valorTotalEstimado), valorHomologado: dinheiro(c.valorTotalHomologado),
      situacao: c.contratacaoExcluida ? "excluida" : situacao(c.situacaoCompraIdPncp),
      publicadoEm: data(c.dataPublicacaoPncp), aberturaPropostas: data(c.dataAberturaPropostaPncp),
      encerramentoPropostas: data(c.dataEncerramentoPropostaPncp), atualizadoNaFonte: data(c.dataAtualizacaoPncp),
      linkOficial: c.orgaoEntidadeCnpj && c.anoCompraPncp && c.sequencialCompraPncp ? linkPncp(c.orgaoEntidadeCnpj, c.anoCompraPncp, c.sequencialCompraPncp) : null,
      linkSistemaOrigem: null,
    },
  };
}

export class ComprasClient {
  private readonly http: HttpFonte;
  constructor(o: Partial<HttpOpcoes> = {}, private readonly tamanhoPagina = 100) {
    this.http = new HttpFonte({ baseUrl: "https://dadosabertos.compras.gov.br", intervaloMs: 500, ...o });
  }
  /** `modalidade` no código próprio do Compras.gov.br (ver MODALIDADE_COMPRAS). */
  async contratacoes(c: { inicio: string; fim: string; modalidade: number; uf?: string; pagina: number }): Promise<Pagina> {
    const caminho = "/modulo-contratacoes/1_consultarContratacoes_PNCP_14133";
    const bruto = await this.http.json(caminho, {
      dataPublicacaoPncpInicial: c.inicio, dataPublicacaoPncpFinal: c.fim, codigoModalidade: c.modalidade,
      unidadeOrgaoUfSigla: c.uf, pagina: c.pagina, tamanhoPagina: this.tamanhoPagina,
    });
    return lerPagina(bruto, "resultado", (r) => normalizarCompras(r, caminho));
  }
}
