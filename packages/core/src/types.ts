export type Fonte = "PNCP" | "COMPRAS_GOV" | "DEMO";
export type Situacao = "divulgada" | "suspensa" | "revogada" | "anulada" | "excluida";

/** Licitação normalizada, igual para qualquer fonte. Datas em ISO 8601 com fuso. */
export interface Oportunidade {
  canonicalKey: string;
  numeroControlePncp: string | null;
  orgaoCnpj: string | null;
  orgaoNome: string;
  esfera: string | null;
  unidadeCodigo: string | null;
  unidadeNome: string | null;
  uf: string | null;
  municipio: string | null;
  municipioIbge: string | null;
  numeroCompra: string | null;
  ano: number | null;
  sequencial: number | null;
  processo: string | null;
  modalidadeId: number | null;
  modalidade: string;
  modoDisputa: string | null;
  instrumento: string | null;
  srp: boolean | null;
  objeto: string;
  informacaoComplementar: string | null;
  valorEstimado: number | null;
  valorHomologado: number | null;
  situacao: Situacao;
  publicadoEm: string | null;
  aberturaPropostas: string | null;
  encerramentoPropostas: string | null;
  atualizadoNaFonte: string | null;
  linkOficial: string | null;
  linkSistemaOrigem: string | null;
}

export interface RegistroColetado {
  fonte: Fonte;
  externalId: string;
  endpoint: string;
  payload: unknown;
  oportunidade: Oportunidade;
}

export interface Documento { externalId: string; titulo: string; tipo: string | null; url: string; publicadoEm: string | null }
export interface Item {
  numero: number; descricao: string; tipo: string | null; quantidade: number | null; unidade: string | null;
  valorUnitario: number | null; valorTotal: number | null; criterioJulgamento: string | null; beneficio: string | null;
}
