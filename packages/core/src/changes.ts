import type { Oportunidade, Situacao } from "./types";

export type TipoMudanca = "retificacao" | "prazo" | "valor" | "suspensao" | "revogacao" | "anulacao" | "exclusao" | "reativacao" | "documento";
export interface Mudanca { tipo: TipoMudanca; campos: Record<string, { de: unknown; para: unknown }> }

const GRUPOS: [TipoMudanca, (keyof Oportunidade)[]][] = [
  ["prazo", ["aberturaPropostas", "encerramentoPropostas"]],
  ["valor", ["valorEstimado"]],
  ["retificacao", ["objeto", "informacaoComplementar", "modalidade", "modoDisputa", "srp", "municipio", "uf"]],
];
const SITUACAO: Record<Situacao, TipoMudanca> = {
  suspensa: "suspensao", revogada: "revogacao", anulada: "anulacao", excluida: "exclusao", divulgada: "reativacao",
};
const DATAS = new Set(["aberturaPropostas", "encerramentoPropostas"]);

const igual = (campo: string, a: unknown, b: unknown) =>
  DATAS.has(campo) && typeof a === "string" && typeof b === "string" ? Date.parse(a) === Date.parse(b) : (a ?? null) === (b ?? null);

/** Mudanças relevantes para o cliente entre duas versões da mesma fonte. */
export function detectarMudancas(antes: Oportunidade, depois: Oportunidade): Mudanca[] {
  const out: Mudanca[] = [];
  if (antes.situacao !== depois.situacao)
    out.push({ tipo: SITUACAO[depois.situacao], campos: { situacao: { de: antes.situacao, para: depois.situacao } } });
  for (const [tipo, campos] of GRUPOS) {
    const diff = campos.filter((c) => !igual(c, antes[c], depois[c]));
    if (diff.length) out.push({ tipo, campos: Object.fromEntries(diff.map((c) => [c, { de: antes[c] ?? null, para: depois[c] ?? null }])) });
  }
  return out;
}
