import type { Oportunidade } from "./types";
import type { Perfil } from "./profile";
import { APELIDOS, EQUIVALENCIAS, FORA_DA_LOGISTICA, PADROES_LOGISTICA } from "./equivalencias";
import { CONCEITOS } from "./vocabulario";
import type { DocumentoExigido } from "./analise";
import { conferirDocumentos, daHabilitacao } from "./exigencias";
import { normalizar, PAUSA, radical, termos, termosComPausa } from "./text";

export type Estado = "atendido" | "parcial" | "nao_atendido" | "sem_informacao";
export interface Criterio { id: string; nome: string; maximo: number; pontos: number; estado: Estado; justificativa: string }
export interface Resultado {
  score: number; classificacao: "alta" | "boa" | "analisar" | "baixa";
  /** Percentual do peso total que pôde ser avaliado com dados reais. */
  confianca: number; criterios: Criterio[]; avisos: string[];
  /** Nota sem o corte por suspensão ou cancelamento: diz se a licitação interessava antes de mudar. */
  notaSemSituacao: number;
}
type Avaliacao = { fator: number | null; justificativa: string };
export type OportunidadeScore = Pick<Oportunidade,
  "objeto" | "informacaoComplementar" | "uf" | "municipio" | "valorEstimado" | "encerramentoPropostas" | "situacao"> & { /** null = documentos ainda não lidos */ documentosExigidos?: DocumentoExigido[] | null };

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Palavras amplas demais para, sozinhas, indicarem aderência plena. */
const GENERICOS = new Set(["distribuicao", "transporte", "gestao", "fornecimento", "manutencao", "locacao", "carga", "logistica", "armazenamento", "entrega"].flatMap(termos));

/** Formalidades que abrem o objeto sem dizer o que se contrata. */
const FORMALIDADES = new Set("realizar executar constitui licitacao registro preco futura eventual futuro pessoa juridica fisica continuado continua regime execucao objeto presente tem como pregao concorrencia eletronico formalizacao constituicao abertura processo licitatorio procedimento srp ata parcelada objetivando finalidade selecao proposta vantajosa".split(" ").flatMap(termos));
const TAMANHO_NUCLEO = 7, ALCANCE = 12;
const COMPRA = new Set(["aquisicao", "compra", "fornecimento", "fornecedora"].flatMap(termos));

/** 1 = expressão no texto; 0,7 = todas as palavras, próximas mas separadas; 0,5 = só uma palavra genérica; 0 = não encontrado. */
export function aderenciaTermo(termo: string, texto: string[]): number {
  const t = termos(termo);
  if (!t.length || !t.every((x) => texto.includes(x))) return 0;
  if (t.length === 1) return GENERICOS.has(t[0]!) ? 0.5 : 1;
  // a ordem importa: "transporte de equipamentos" não é "equipamento de transporte"
  const cabe = (alcance: number) => texto.some((x, i) => {
    if (x !== t[0] || (i > 0 && texto[i + 1] === PAUSA)) return false; // item de lista, a não ser que abra o objeto
    let k = 0;
    for (const y of texto.slice(i).filter((y) => y !== PAUSA).slice(0, alcance)) if (y === t[k]) k++;
    return k === t.length;
  });
  return cabe(t.length + 1) ? 1 : cabe(ALCANCE) ? 0.7 : 0;
}

interface Equivalente { expressoes: string[]; abre: Set<string>; padrao?: RegExp; exceto?: RegExp; fora?: RegExp; bens: boolean }
const chave = (t: string) => termos(t).join(" ");
const equivalentes = new Map<string, Equivalente>([
  ...Object.entries(EQUIVALENCIAS).flatMap(([k, expressoes]) => [k, ...(APELIDOS[k] ?? [])].map((t): [string, Equivalente] => [chave(t), { expressoes: t === k ? expressoes : [k, ...expressoes], abre: new Set(), padrao: PADROES_LOGISTICA[k], fora: FORA_DA_LOGISTICA, bens: false }])),
  ...CONCEITOS.flatMap((c) => c.chaves.map((k): [string, Equivalente] => [chave(k), { expressoes: c.expressoes ?? [], abre: new Set((c.abre ?? []).flatMap(termos)), padrao: c.padrao, exceto: c.exceto, fora: c.fora, bens: c.bens ?? false }])),
]);
/** Aceita a oferta com complemento: "Transporte de cargas fracionadas" vale como "Transporte de cargas". */
function conceitoDe(oferta: string): Equivalente | undefined {
  for (let t = termos(oferta), n = t.length; n >= Math.min(2, t.length); n--) { const q = equivalentes.get(t.slice(0, n).join(" ")); if (q) return q; }
  return undefined;
}
/** Palavras que podem vir antes da que abre o objeto: "obra comum de reforma", "engenharia para construção". */
const ANTES = new Set(["obra", "comum", "engenharia", "continuada", "fornecimento", "aquisicao"].flatMap(termos));

/** Trechos de praxe que empurram o objeto real para fora do núcleo. */
const PREAMBULO = /sistema de registro de pre[çc]os?|sele[çc][ãa]o d\w+ propostas?.{0,80}?vantajos\w+( para a administra[çc][ãa]o( p[úu]blica)?)?|(com |o )?(fornecimento|emprego|inclus[ãa]o) de (todos? os? )?materia\w+[^.;]{0,40}?m[ãa]o[- ]de[- ]obra|sob (o )?regime de (empreitada|execu[çc][ãa]o)[^,;.]*|servi[çc]os? t[ée]cnicos? (profissiona\w+ )?especializados?|contrata[çc][ãa]o (semi-?)?integrada/gi;

/** Editais começam pelo que se contrata; depois vêm finalidade ("para…", "destinado a…") e atividades acessórias. */
export function nucleoDoObjeto(objeto: string): string[] {
  const uteis = (s: string) => termosComPausa(s).filter((t) => t === PAUSA || (t.length > 2 && !/^\d+$/.test(t) && !FORMALIDADES.has(t)));
  let nucleo: string[] = [];
  for (const parte of objeto.replace(/^\s*\[[^\]]*\]\s*-?/, "").replace(PREAMBULO, " ").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\bservicos? integrad[oa]s?\b/, "").split(/\b(?=(?:para|destinad[oa]s?|visando)\b)/)) {
    if (nucleo.filter((t) => t !== PAUSA).length >= 2) break;
    nucleo = [...nucleo, ...uteis(parte)];
  }
  while (nucleo[0] === PAUSA) nucleo.shift();
  let n = 0;
  return nucleo.filter((t) => t === PAUSA ? n < TAMANHO_NUCLEO : n++ < TAMANHO_NUCLEO);
}

/** Até aqui, a menção não basta para chamar de boa oportunidade. */
const INDICIO_FRACO = 0.5;
/** Abaixo disso é termo amplo citado de passagem: ruído. */
const MENCAO_MINIMA = 0.3;

/** Termo amplo só diz algo quando abre o objeto: "distribuição de malotes" sim, "emissão e distribuição de vale" não. */
const INICIO = 2;
const amploNoMeio = (t: string, nucleo: string[]) => { const x = termos(t); return x.length === 1 && GENERICOS.has(x[0]!) && !nucleo.filter((y) => y !== PAUSA).slice(0, INICIO).includes(x[0]!); };

/** Ofertas da empresa reconhecidas no objeto, da mais para a menos aderente. `expressao` é o texto que casou. */
function achar(oferta: string[], nucleo: string[], objeto: string[], texto: string[], livres: string[], original: string) {
  const normal = normalizar(original), comeco = objeto.slice(0, ALCANCE), abertura = nucleo.filter((x) => x !== PAUSA).slice(0, 4), fim = abertura.findIndex((x) => !ANTES.has(x)), abre = abertura.slice(0, fim < 0 ? abertura.length : fim + 1);
  const equivale = (t: string) => {
    const q = conceitoDe(t);
    if (!q || q.exceto?.test(normal)) return [];
    const item = (e: string, f: number) => ({ t, expressao: e, f: f * 0.9, rotulo: `${e} (equivale a ${t})` });
    const inicio = abre.some((x) => q.abre.has(x)) ? abre.find((x) => q.abre.has(x)) : undefined, m = q.padrao?.exec(normal), marca = m?.[1] ?? m?.[0];
    return [...q.expressoes.map((e) => item(e, Math.max(aderenciaTermo(e, nucleo), / para /.test(e) && aderenciaTermo(e, comeco) === 1 ? 1 : 0))), ...(inicio ? [item(normal.split(" ").find((w) => radical(w) === inicio) ?? inicio, 1)] : []), ...(marca ? [item(marca.slice(0, 40), 1)] : [])];
  };
  return oferta.flatMap((t) => {
    // a palavra é a mesma, o negócio é outro: "reforma da recepção". Palavra-chave é escolha explícita e não passa por aqui
    if (!livres.includes(t) && conceitoDe(t)?.fora?.test(normal)) return [];
    const direto = { t, expressao: t, f: !livres.includes(t) && amploNoMeio(t, nucleo) ? 0 : Math.max(aderenciaTermo(t, nucleo), aderenciaTermo(t, objeto) * 0.5, aderenciaTermo(t, texto) * 0.3), rotulo: t };
    const outros = equivale(t);
    const melhor = [direto, ...outros].reduce((m, x) => (x.f > m.f ? x : m));
    return melhor.f >= MENCAO_MINIMA ? [melhor] : [];
  }).sort((x, y) => y.f - x.f);
}
/** Expressões para buscar contratações semelhantes. Usa o mesmo reconhecimento da nota; menção fraca só entra se não houver outra. */
export function termosDoObjeto(oferta: string[], objeto: string): string[] {
  const o = termosComPausa(objeto), a = achar(oferta, nucleoDoObjeto(objeto), o, o, oferta, objeto), fortes = a.filter((x) => x.f > INDICIO_FRACO);
  return [...new Set((fortes.length ? fortes : a).flatMap((x) => [x.expressao, x.t]))];
}

function servicos(p: Perfil, o: OportunidadeScore): Avaliacao {
  const oferta = [...new Set([...p.servicos, ...p.produtos, ...p.palavrasChave])];
  if (!oferta.length) return { fator: null, justificativa: "Cadastre serviços, produtos ou palavras-chave para avaliar." };
  const texto = termosComPausa(`${o.objeto}; ${o.informacaoComplementar ?? ""}`);
  const carga = texto.includes("carg");
  const excluido = p.termosExcluidos.find((t) => aderenciaTermo(t, texto) >= 0.7 || (!carga && (equivalentes.get(chave(t))?.expressoes ?? []).some((e) => aderenciaTermo(e, texto) === 1)) || (termos(t).length === 1 && aderenciaTermo(t, texto) > 0));
  if (excluido) return { fator: 0, justificativa: `O objeto contém o termo excluído "${excluido}".` };
  const objeto = termosComPausa(o.objeto), nucleo = nucleoDoObjeto(o.objeto), compra = COMPRA.has(nucleo[0] ?? "");
  // numa compra de bens, o serviço citado é a finalidade ou a entrega, não o que se contrata
  const achados = achar(oferta.filter((t) => !compra || p.produtos.includes(t) || p.palavrasChave.includes(t) || conceitoDe(t)?.bens), nucleo, objeto, texto, p.palavrasChave, o.objeto); // palavra-chave é escolha explícita do cliente
  if (!achados.length) return { fator: 0, justificativa: "Nenhum serviço, produto ou palavra-chave seu é o foco do objeto." };
  const vistos = new Set<string>(), unicos = achados.filter((x) => { const k = chave(x.expressao); return !vistos.has(k) && !!vistos.add(k); });
  const fator = achados[0]!.f, lista = unicos.slice(0, 4).map((x) => x.rotulo).join(", ");
  return { fator, justificativa: fator > INDICIO_FRACO ? `Encontrado no objeto: ${lista}.` : `Indício fraco, por termo amplo ou atividade acessória: ${lista}. Confira o objeto.` };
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

function documental(p: Perfil, o: OportunidadeScore, hoje: Date): Avaliacao {
  const exigidos = daHabilitacao(o.documentosExigidos ?? []);
  if (exigidos.length) {
    if (!p.certidoes.length) return { fator: null, justificativa: `O edital cita ${exigidos.length} documento(s) de habilitação. Cadastre suas certidões e atestados para comparar.` };
    const fim = o.encerramentoPropostas ? new Date(Math.max(Date.parse(o.encerramentoPropostas), hoje.getTime())) : hoje;
    const c = conferirDocumentos(exigidos, p.certidoes, diaBrasilia(fim));
    const nomes = (s: string) => c.filter((x) => x.situacao === s).map((x) => x.nome).join(", ");
    const consta = c.filter((x) => x.situacao === "consta").length, vencidos = nomes("vencido"), faltam = nomes("nao_consta");
    return { fator: consta / c.length, justificativa: [`${consta} de ${c.length} documentos citados no edital constam no seu cadastro dentro da validade.`, vencidos && `Vencidos ou a vencer antes do prazo: ${vencidos}.`, faltam && `Não constam no cadastro: ${faltam}.`].filter(Boolean).join(" ") };
  }
  const vencidas = p.certidoes.filter((c) => c.validade && c.validade < diaBrasilia(hoje));
  if (vencidas.length) return { fator: 0.25, justificativa: `Certidões vencidas no cadastro: ${vencidas.map((c) => c.nome).join(", ")}.` };
  return { fator: null, justificativa: o.documentosExigidos ? "Os documentos foram lidos, mas não localizamos exigências de habilitação conhecidas. Confira o edital." : "As exigências técnicas e documentais só podem ser avaliadas com a leitura do edital." };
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
  else if (criterios[0]!.estado === "parcial" && criterios[0]!.pontos <= INDICIO_FRACO * criterios[0]!.maximo)
    limitar(59, "Limitado a 59: a relação com o objeto é apenas um indício.");
  if (criterios[5]!.estado === "nao_atendido" && o.encerramentoPropostas && Date.parse(o.encerramentoPropostas) < hoje.getTime())
    limitar(39, "Limitado a 39: prazo encerrado.");
  const notaSemSituacao = score;
  if (o.situacao !== "divulgada") limitar(39, `Limitado a 39: licitação ${o.situacao}.`);
  return { score, notaSemSituacao, confianca, criterios, avisos, classificacao: score >= 80 ? "alta" : score >= 60 ? "boa" : score >= 40 ? "analisar" : "baixa" };
}
