import type { Oportunidade } from "./types";
import type { Perfil } from "./profile";
import { normalizar, termos } from "./text";

export type Estado = "atendido" | "parcial" | "nao_atendido" | "sem_informacao";
export interface Criterio { id: string; nome: string; maximo: number; pontos: number; estado: Estado; justificativa: string }
export interface Resultado {
  score: number; classificacao: "alta" | "boa" | "analisar" | "baixa";
  /** Percentual do peso total que pôde ser avaliado com dados reais. */
  confianca: number; criterios: Criterio[]; avisos: string[];
}
type Avaliacao = { fator: number | null; justificativa: string };
export type OportunidadeScore = Pick<Oportunidade,
  "objeto" | "informacaoComplementar" | "uf" | "municipio" | "valorEstimado" | "encerramentoPropostas" | "situacao">;

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Palavras amplas demais para, sozinhas, indicarem aderência plena. */
const GENERICOS = new Set(["distribuicao", "transporte", "gestao", "fornecimento", "manutencao", "locacao", "carga"].flatMap(termos));

/** 1 = expressão no texto; 0,7 = todas as palavras, separadas; 0,5 = só uma palavra genérica; 0 = não encontrado. */
export function aderenciaTermo(termo: string, texto: string[]): number {
  const t = termos(termo);
  if (!t.length || !t.every((x) => texto.includes(x))) return 0;
  if (t.length === 1) return GENERICOS.has(t[0]!) ? 0.5 : 1;
  for (let i = 0; i + t.length <= texto.length; i++) {
    const janela = texto.slice(i, i + t.length + 1);
    if (t.every((x) => janela.includes(x))) return 1;
  }
  return 0.7;
}

function servicos(p: Perfil, o: OportunidadeScore): Avaliacao {
  const oferta = [...new Set([...p.servicos, ...p.produtos, ...p.palavrasChave])];
  if (!oferta.length) return { fator: null, justificativa: "Cadastre serviços, produtos ou palavras-chave para avaliar." };
  const texto = termos(`${o.objeto} ${o.informacaoComplementar ?? ""}`);
  const excluido = p.termosExcluidos.find((t) => aderenciaTermo(t, texto) >= 0.7 || (termos(t).length === 1 && aderenciaTermo(t, texto) > 0));
  if (excluido) return { fator: 0, justificativa: `O objeto contém o termo excluído "${excluido}".` };
  const achados = oferta.map((t) => ({ t, f: aderenciaTermo(t, texto) })).filter((x) => x.f > 0).sort((a, b) => b.f - a.f);
  if (!achados.length) return { fator: 0, justificativa: "Nenhum serviço, produto ou palavra-chave aparece no objeto." };
  return { fator: achados[0]!.f, justificativa: `Encontrado no objeto: ${achados.slice(0, 4).map((x) => x.t).join(", ")}.` };
}

function geografia(p: Perfil, o: OportunidadeScore): Avaliacao {
  if (p.atendeBrasil) return { fator: 1, justificativa: "Empresa atende todo o Brasil." };
  if (!p.estados.length) return { fator: null, justificativa: "Cadastre os estados atendidos." };
  if (!o.uf) return { fator: null, justificativa: "A fonte não informou o estado." };
  if (!(p.estados as string[]).includes(o.uf)) return { fator: 0, justificativa: `${o.uf} está fora dos estados atendidos.` };
  if (!p.municipios.length) return { fator: 1, justificativa: `${o.uf} está entre os estados atendidos.` };
  if (!o.municipio) return { fator: 0.5, justificativa: `${o.uf} é atendido, mas o município não foi informado.` };
  return p.municipios.some((m) => normalizar(m) === normalizar(o.municipio!))
    ? { fator: 1, justificativa: `${o.municipio}/${o.uf} está entre os municípios atendidos.` }
    : { fator: 0.5, justificativa: `${o.uf} é atendido, mas ${o.municipio} não está na lista de municípios.` };
}

function operacional(p: Perfil, o: OportunidadeScore): Avaliacao {
  if (p.maiorContratoExecutado == null) return { fator: null, justificativa: "Informe o maior contrato já executado para comparar o porte." };
  if (!o.valorEstimado) return { fator: null, justificativa: "Valor estimado não informado ou sigiloso." };
  const r = o.valorEstimado / p.maiorContratoExecutado;
  const base = `Estimado em ${brl(o.valorEstimado)}; maior contrato executado: ${brl(p.maiorContratoExecutado)}.`;
  return { fator: r <= 1 ? 1 : r <= 2 ? 0.5 : 0, justificativa: base };
}

function documental(p: Perfil, _o: OportunidadeScore, hoje: Date): Avaliacao {
  const vencidas = p.certidoes.filter((c) => c.validade && c.validade < diaBrasilia(hoje));
  if (vencidas.length) return { fator: 0.25, justificativa: `Certidões vencidas no cadastro: ${vencidas.map((c) => c.nome).join(", ")}.` };
  return { fator: null, justificativa: "As exigências técnicas e documentais só podem ser avaliadas com a leitura do edital." };
}

function financeiro(p: Perfil, o: OportunidadeScore): Avaliacao {
  if (p.valorMinimo == null && p.valorMaximo == null) return { fator: null, justificativa: "Cadastre a faixa de valores de contrato desejada." };
  if (!o.valorEstimado) return { fator: null, justificativa: "Valor estimado não informado ou sigiloso." };
  const v = o.valorEstimado;
  if (p.valorMinimo != null && v < p.valorMinimo) return { fator: 0, justificativa: `${brl(v)} está abaixo do mínimo desejado (${brl(p.valorMinimo)}).` };
  if (p.valorMaximo != null && v > p.valorMaximo) return { fator: 0, justificativa: `${brl(v)} está acima do máximo desejado (${brl(p.valorMaximo)}).` };
  return { fator: 1, justificativa: `${brl(v)} está dentro da faixa desejada.` };
}

function prazo(_p: Perfil, o: OportunidadeScore, hoje: Date): Avaliacao {
  if (!o.encerramentoPropostas) return { fator: null, justificativa: "A fonte não informou o prazo de propostas." };
  const dias = (Date.parse(o.encerramentoPropostas) - hoje.getTime()) / 864e5;
  if (dias < 0) return { fator: 0, justificativa: "O prazo de propostas já encerrou." };
  const n = Math.floor(dias);
  return { fator: dias >= 10 ? 1 : dias >= 5 ? 0.6 : dias >= 2 ? 0.3 : 0, justificativa: n < 1 ? "Encerra em menos de 24 horas." : `Restam ${n} dia(s) para enviar a proposta.` };
}

export const diaBrasilia = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

const CRITERIOS: [string, string, number, (p: Perfil, o: OportunidadeScore, hoje: Date) => Avaliacao][] = [
  ["servicos", "Serviços e objeto", 30, servicos],
  ["geografia", "Geografia", 15, geografia],
  ["operacional", "Capacidade operacional", 15, operacional],
  ["documental", "Técnica e documental", 20, documental],
  ["financeiro", "Faixa financeira", 10, financeiro],
  ["prazo", "Prazo e viabilidade", 10, prazo],
];

/**
 * Compatibilidade comercial (nunca habilitação jurídica). CNAE não pontua de propósito.
 * Critério sem dados vale metade dos pontos, aparece como "sem informação" e reduz a confiança.
 */
export function calcularScore(p: Perfil, o: OportunidadeScore, hoje = new Date()): Resultado {
  const criterios = CRITERIOS.map(([id, nome, maximo, avaliar]): Criterio => {
    const { fator, justificativa } = avaliar(p, o, hoje);
    return {
      id, nome, maximo, justificativa, pontos: Math.round((fator ?? 0.5) * maximo * 10) / 10,
      estado: fator == null ? "sem_informacao" : fator === 1 ? "atendido" : fator === 0 ? "nao_atendido" : "parcial",
    };
  });
  const confianca = criterios.reduce((s, c) => s + (c.estado === "sem_informacao" ? 0 : c.maximo), 0);
  let score = Math.round(criterios.reduce((s, c) => s + c.pontos, 0));
  const avisos: string[] = [];
  const limitar = (max: number, motivo: string) => { if (score > max) { score = max; avisos.push(motivo); } };
  if (confianca < 60) limitar(79, "Limitado a 79: há poucos dados para afirmar alta compatibilidade.");
  if (criterios[0]!.estado === "nao_atendido") limitar(39, "Limitado a 39: o objeto não corresponde ao que a empresa oferece.");
  if (criterios[5]!.estado === "nao_atendido" && o.encerramentoPropostas && Date.parse(o.encerramentoPropostas) < hoje.getTime())
    limitar(39, "Limitado a 39: prazo encerrado.");
  if (o.situacao !== "divulgada") limitar(39, `Limitado a 39: licitação ${o.situacao}.`);
  return { score, confianca, criterios, avisos, classificacao: score >= 80 ? "alta" : score >= 60 ? "boa" : score >= 40 ? "analisar" : "baixa" };
}
