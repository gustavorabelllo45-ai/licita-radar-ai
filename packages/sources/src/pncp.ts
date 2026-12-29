import type { Contrato, Documento, Item, Premio, RegistroColetado } from "@licita/core";
import { z } from "zod";
import { bool, data, dinheiro, lerPagina, linkHttp, linkPncp, num, situacao, str, type Pagina } from "./comum";
import { itemComResultado, normalizarContrato, normalizarPremio, resultado } from "./contratos";
import { HttpFonte, type HttpOpcoes } from "./http";

/** Códigos de modalidade do PNCP. */
export const MODALIDADES: Record<number, string> = {
  1: "Leilão - Eletrônico", 2: "Diálogo Competitivo", 3: "Concurso", 4: "Concorrência - Eletrônica", 5: "Concorrência - Presencial",
  6: "Pregão - Eletrônico", 7: "Pregão - Presencial", 8: "Dispensa", 9: "Inexigibilidade", 10: "Manifestação de Interesse",
  11: "Pré-qualificação", 12: "Credenciamento", 13: "Leilão - Presencial",
};
export type StreamContrato = "publicacao" | "atualizacao";
export type StreamPncp = "proposta" | "publicacao" | "atualizacao";

const contratacao = z.object({
  numeroControlePNCP: z.string().min(1),
  anoCompra: z.coerce.number().int(), sequencialCompra: z.coerce.number().int(),
  orgaoEntidade: z.object({ cnpj: z.string(), razaoSocial: z.string(), esferaId: str }),
  unidadeOrgao: z.object({ codigoUnidade: str, nomeUnidade: str, ufSigla: str, municipioNome: str, codigoIbge: str }).nullish(),
  numeroCompra: str, processo: str, modalidadeId: z.coerce.number().int(), modalidadeNome: str, modoDisputaNome: str,
  tipoInstrumentoConvocatorioNome: str, srp: bool, objetoCompra: z.string().min(1), informacaoComplementar: str,
  valorTotalEstimado: num, valorTotalHomologado: num, situacaoCompraId: z.union([z.string(), z.number()]).nullish(),
  dataPublicacaoPncp: str, dataAberturaProposta: str, dataEncerramentoProposta: str,
  dataAtualizacao: str, dataAtualizacaoGlobal: str, linkSistemaOrigem: str,
});

export function normalizarPncp(bruto: unknown, endpoint: string): RegistroColetado {
  const c = contratacao.parse(bruto);
  const u = c.unidadeOrgao;
  return {
    fonte: "PNCP", externalId: c.numeroControlePNCP, endpoint, payload: bruto,
    oportunidade: {
      canonicalKey: c.numeroControlePNCP, numeroControlePncp: c.numeroControlePNCP,
      orgaoCnpj: c.orgaoEntidade.cnpj, orgaoNome: c.orgaoEntidade.razaoSocial.trim(), esfera: c.orgaoEntidade.esferaId,
      unidadeCodigo: u?.codigoUnidade ?? null, unidadeNome: u?.nomeUnidade ?? null, uf: u?.ufSigla ?? null,
      municipio: u?.municipioNome ?? null, municipioIbge: u?.codigoIbge ?? null,
      numeroCompra: c.numeroCompra, ano: c.anoCompra, sequencial: c.sequencialCompra, processo: c.processo,
      modalidadeId: c.modalidadeId, modalidade: c.modalidadeNome ?? MODALIDADES[c.modalidadeId] ?? `Modalidade ${c.modalidadeId}`,
      modoDisputa: c.modoDisputaNome, instrumento: c.tipoInstrumentoConvocatorioNome, srp: c.srp,
      objeto: c.objetoCompra.trim(), informacaoComplementar: c.informacaoComplementar,
      valorEstimado: dinheiro(c.valorTotalEstimado), valorHomologado: dinheiro(c.valorTotalHomologado),
      situacao: situacao(c.situacaoCompraId),
      publicadoEm: data(c.dataPublicacaoPncp), aberturaPropostas: data(c.dataAberturaProposta), encerramentoPropostas: data(c.dataEncerramentoProposta),
      atualizadoNaFonte: data(c.dataAtualizacaoGlobal ?? c.dataAtualizacao),
      linkOficial: linkPncp(c.orgaoEntidade.cnpj, c.anoCompra, c.sequencialCompra), linkSistemaOrigem: linkHttp(c.linkSistemaOrigem),
    },
  };
}

const arquivo = z.object({
  sequencialDocumento: z.coerce.string(), titulo: str, tipoDocumentoNome: str, url: z.string(), dataPublicacaoPncp: str,
  statusAtivo: z.boolean().default(true),
});
const item = z.object({
  numeroItem: z.coerce.number().int(), descricao: z.string(), materialOuServicoNome: str, quantidade: num, unidadeMedida: str,
  valorUnitarioEstimado: num, valorTotal: num, criterioJulgamentoNome: str, tipoBeneficioNome: str,
});
const compacta = (d: string) => d.replaceAll("-", "");

export interface ConsultaPncp { stream: StreamPncp; inicio: string; fim: string; modalidade: number; uf?: string; pagina: number }

export class PncpClient {
  private readonly http: HttpFonte;
  constructor(o: Partial<HttpOpcoes> = {}, private readonly tamanhoPagina = 50) {
    this.http = new HttpFonte({ baseUrl: "https://pncp.gov.br", intervaloMs: 350, ...o });
  }

  /** `proposta` = abertas com encerramento até `fim`; as demais usam o intervalo início–fim (AAAA-MM-DD). */
  async contratacoes(c: ConsultaPncp): Promise<Pagina> {
    const caminho = `/api/consulta/v1/contratacoes/${c.stream}`;
    const bruto = await this.http.json(caminho, {
      dataInicial: c.stream === "proposta" ? undefined : compacta(c.inicio), dataFinal: compacta(c.fim),
      codigoModalidadeContratacao: c.modalidade, uf: c.uf, pagina: c.pagina, tamanhoPagina: this.tamanhoPagina,
    });
    return lerPagina(bruto, "data", (r) => normalizarPncp(r, caminho));
  }

  /** Contratos publicados ou atualizados em um dia (AAAA-MM-DD). `ignorados` são os de receita. */
  async contratos(stream: StreamContrato, dia: string, pagina: number) {
    const bruto = await this.http.json(`/api/consulta/v1/contratos${stream === "atualizacao" ? "/atualizacao" : ""}`, { dataInicial: compacta(dia), dataFinal: compacta(dia), pagina, tamanhoPagina: 500 });
    const p = lerPagina<Contrato | null>(bruto, "data", normalizarContrato), registros = p.registros.filter((c) => c !== null);
    return { ...p, registros, ignorados: p.registros.length - registros.length };
  }

  /** Vencedores e preços unitários homologados, até `maxItens` itens por compra. */
  async resultados(cnpj: string, ano: number, seq: number, maxItens: number): Promise<{ premios: Premio[]; parcial: boolean }> {
    const base = this.base(cnpj, ano, seq), itens = (await this.todas(`${base}/itens`, itemComResultado)).filter((i) => i.temResultado), premios: Premio[] = [];
    for (const i of itens.slice(0, maxItens))
      for (const r of z.array(resultado).parse((await this.http.json(`${base}/itens/${i.numeroItem}/resultados`)) ?? [])) { const p = normalizarPremio(i, r); if (p) premios.push(p); }
    return { premios, parcial: itens.length > maxItens };
  }

  private base(cnpj: string, ano: number, seq: number) {
    if (!/^[0-9A-Z]{14}$/.test(cnpj)) throw new Error("CNPJ do órgão inválido");
    return `/api/pncp/v1/orgaos/${cnpj}/compras/${Math.trunc(ano)}/${Math.trunc(seq)}`;
  }

  private async todas<T extends z.ZodType>(caminho: string, esquema: T): Promise<z.infer<T>[]> {
    const out: z.infer<T>[] = [];
    let anterior = "";
    for (let pagina = 1; pagina <= 40; pagina++) {
      const lote = z.array(esquema).parse((await this.http.json(caminho, { pagina, tamanhoPagina: 50 })) ?? []);
      // se a fonte ignorar a paginação, a mesma página se repete
      const marca = JSON.stringify(lote[0] ?? null);
      if (!lote.length || marca === anterior) break;
      out.push(...lote);
      if (lote.length < 50) break;
      anterior = marca;
    }
    return out;
  }

  async documentos(cnpj: string, ano: number, seq: number): Promise<Documento[]> {
    const lista = await this.todas(`${this.base(cnpj, ano, seq)}/arquivos`, arquivo);
    return lista.filter((a) => a.statusAtivo).flatMap((a) => {
      const url = linkHttp(a.url);
      return url ? [{ externalId: a.sequencialDocumento, titulo: a.titulo ?? "Documento", tipo: a.tipoDocumentoNome, url, publicadoEm: data(a.dataPublicacaoPncp) }] : [];
    });
  }

  /** Baixa o arquivo publicado. Só do próprio PNCP e sempre por HTTPS. */
  baixar(url: string, maxBytes: number): Promise<Uint8Array> { return this.http.arquivo(url.replace(/^http:\/\/pncp\.gov\.br\//, "https://pncp.gov.br/"), maxBytes); }

  async itens(cnpj: string, ano: number, seq: number): Promise<Item[]> {
    return (await this.todas(`${this.base(cnpj, ano, seq)}/itens`, item)).map((i) => ({
      numero: i.numeroItem, descricao: i.descricao, tipo: i.materialOuServicoNome, quantidade: i.quantidade, unidade: i.unidadeMedida,
      valorUnitario: dinheiro(i.valorUnitarioEstimado), valorTotal: dinheiro(i.valorTotal), criterioJulgamento: i.criterioJulgamentoNome, beneficio: i.tipoBeneficioNome,
    }));
  }
}
