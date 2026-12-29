import http from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { criarPool, type Pool } from "@licita/db";
import { URLS } from "./setup";

// DADOS FICTÍCIOS. Imitam o formato das APIs; órgãos, CNPJs e valores não existem.
// instante único por execução: recalcular a cada chamada mudaria as datas na virada do segundo e simularia uma alteração
const AGORA = Date.now();
export const emDias = (n: number) => new Date(AGORA + n * 864e5 - 3 * 36e5).toISOString().slice(0, 19);

export const pncp = (seq: number, mudar: Record<string, unknown> = {}) => ({
  numeroControlePNCP: `00000000000191-1-${String(seq).padStart(6, "0")}/2026`, anoCompra: 2026, sequencialCompra: seq,
  orgaoEntidade: { cnpj: "00000000000191", razaoSocial: "PREFEITURA FICTÍCIA DE TESTE", esferaId: "M", poderId: "E" },
  unidadeOrgao: { codigoUnidade: "1", nomeUnidade: "Secretaria de Teste", ufSigla: "SP", ufNome: "São Paulo", municipioNome: "Campinas", codigoIbge: "3509502" },
  numeroCompra: String(seq), processo: `P-${seq}`, modalidadeId: 6, modalidadeNome: "Pregão - Eletrônico", modoDisputaNome: "Aberto",
  tipoInstrumentoConvocatorioNome: "Edital", srp: false, objetoCompra: `Contratação de serviços de transporte rodoviário de cargas nº ${seq}`, informacaoComplementar: "",
  valorTotalEstimado: 100000, valorTotalHomologado: null, situacaoCompraId: "1", situacaoCompraNome: "Divulgada no PNCP",
  dataPublicacaoPncp: emDias(0), dataAberturaProposta: emDias(0), dataEncerramentoProposta: emDias(15), dataAtualizacao: emDias(0), dataAtualizacaoGlobal: emDias(0),
  linkSistemaOrigem: "https://exemplo.invalid/compra", ...mudar,
});
export const compras = (seq: number, mudar: Record<string, unknown> = {}) => ({
  idCompra: `9999990500${seq}2026`, numeroControlePNCP: `00000000000191-1-${String(seq).padStart(6, "0")}/2026`, anoCompraPncp: 2026, sequencialCompraPncp: seq,
  orgaoEntidadeCnpj: "00000000000191", orgaoEntidadeRazaoSocial: "Prefeitura Ficticia (Compras)", unidadeOrgaoUfSigla: "SP", unidadeOrgaoMunicipioNome: "Campinas",
  unidadeOrgaoCodigoIbge: 3509502, modalidadeIdPncp: 6, modalidadeNome: "Pregão", objetoCompra: "Redação diferente do mesmo objeto", processo: `P-${seq}`,
  situacaoCompraIdPncp: 1, valorTotalEstimado: 100000, contratacaoExcluida: false, dataPublicacaoPncp: emDias(0), dataAtualizacaoPncp: emDias(0), dataEncerramentoPropostaPncp: emDias(15), ...mudar,
});

export const contrato = (seq: number, mudar: Record<string, unknown> = {}) => ({
  numeroControlePNCP: `00000000000191-2-${String(seq).padStart(6, "0")}/2026`, numeroControlePncpCompra: `00000000000191-1-${String(seq).padStart(6, "0")}/2026`, orgaoEntidade: { cnpj: "00000000000191", razaoSocial: "PREFEITURA FICTÍCIA DE TESTE" },
  unidadeOrgao: { nomeUnidade: "Secretaria de Teste", ufSigla: "SP", municipioNome: "Campinas" }, tipoContrato: { id: 1, nome: "Contrato (termo inicial)" }, categoriaProcesso: { id: 8, nome: "Serviços" }, numeroContratoEmpenho: String(seq), receita: false,
  tipoPessoa: "PJ", niFornecedor: "11222333000181", nomeRazaoSocialFornecedor: "TRANSPORTADORA FICTÍCIA LTDA", objetoContrato: `Serviço de transporte rodoviário de cargas ${seq}`, valorInicial: 1000 * seq, valorGlobal: 1000 * seq,
  dataAssinatura: emDias(-20).slice(0, 10), dataVigenciaInicio: emDias(-200).slice(0, 10), dataVigenciaFim: emDias(60).slice(0, 10), dataPublicacaoPncp: emDias(-5), dataAtualizacaoGlobal: emDias(-5), dataAtualizacao: emDias(-5), ...mudar,
});

type Resposta = { status?: number; body?: unknown; headers?: Record<string, string>; atrasoMs?: number };
export async function servidor(responder: (url: URL, n: number) => Resposta) {
  const chamadas: URL[] = [];
  const s = http.createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    chamadas.push(url);
    const r = responder(url, chamadas.length);
    setTimeout(() => {
      res.writeHead(r.status ?? 200, { "content-type": "application/json", ...r.headers });
      res.end(r.body === undefined ? undefined : typeof r.body === "string" ? r.body : JSON.stringify(r.body));
    }, r.atrasoMs ?? 0);
  });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  return { baseUrl: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, chamadas, fechar: () => new Promise<void>((ok) => { s.closeAllConnections(); s.close(() => ok()); }) };
}
/** Página no formato do PNCP (`data`) ou Compras (`resultado`). */
export const pagina = (todos: unknown[], url: URL, chave: "data" | "resultado" = "data") => {
  const p = Number(url.searchParams.get("pagina")), t = Number(url.searchParams.get("tamanhoPagina"));
  return { [chave]: todos.slice((p - 1) * t, p * t), totalRegistros: todos.length, totalPaginas: Math.ceil(todos.length / t), numeroPagina: p };
};

export const rapido = { intervaloMs: 0, esperaBaseMs: 1 };
export const dono = () => new pg.Pool({ connectionString: URLS.owner, max: 2 });
export const poolApp = () => criarPool(URLS.app, 4);
export const poolWorker = () => criarPool(URLS.worker, 6);
export const limparBanco = (p: pg.Pool | Pool) => p.query("truncate opportunities, contracts, contract_days, awards, award_fetches, collection_runs, collection_cursors, tenants, users cascade");
