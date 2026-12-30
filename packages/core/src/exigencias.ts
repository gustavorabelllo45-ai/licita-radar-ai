import type { DocumentoExigido, PaginaLida } from "./analise";
import { normalizar } from "./text";

/**
 * Documentos de habilitação mais comuns. `edital` precisa ser específico (só a exigência, não a menção);
 * `cadastro` reconhece o nome que a empresa digitou no perfil.
 */
export const HABILITACAO: { id: string; nome: string; edital: RegExp; cadastro: RegExp }[] = [
  { id: "fgts", nome: "Regularidade do FGTS", edital: /(regularidade|certificado|certidao).{0,90}(\bfgts\b|f g t s|fundo de garantia)/, cadastro: /fgts|fundo de garantia/ },
  { id: "federal", nome: "Certidão federal e dívida ativa da União", edital: /regularidade.{0,60}(fazenda (publica )?(nacional|federal)|(creditos tributarios|tributos) federais|divida ativa da uniao)|cert\w+.{0,160}(tributos federais|creditos tributarios federais|divida ativa da uniao)|fazenda federal relativa a/, cadastro: /federal|uniao|pgfn|receita|fazenda nacional/ },
  { id: "estadual", nome: "Regularidade estadual", edital: /regularidade.{0,90}fazenda (\w+ ){0,3}estadual|cert\w+.{0,60}(tributos estaduais|icms)|fazenda estadual.{0,30}certidao|certidao emitida pela fazenda estadual/, cadastro: /estadual|icms/ },
  { id: "municipal", nome: "Regularidade municipal", edital: /regularidade.{0,50}fazenda (\w+ ){0,5}municipal|cert\w+.{0,120}(tributos (municipais|mobiliarios)|issqn)/, cadastro: /municipa|issqn?\b|mobiliari/ },
  { id: "cndt", nome: "Certidão trabalhista (CNDT)", edital: /certid\w+ negativa.{0,40}trabalhista|debitos (inadimplidos )?(perante|trabalhistas)|\bcndt\b|regularidade perante a justica do trabalho/, cadastro: /trabalhista|cndt/ },
  { id: "falencia", nome: "Certidão negativa de falência", edital: /certid\w+.{0,40}falencia/, cadastro: /falencia|recuperacao judicial|concordata/ },
  { id: "balanco", nome: "Balanço patrimonial", edital: /balanco patrimonial.{0,120}(exercicio|apresenta|demonstra)|apresenta.{0,60}balanco patrimonial/, cadastro: /balanco/ },
  { id: "atestado", nome: "Atestado de capacidade técnica", edital: /atestados?\b.{0,80}(fornecid|emitid|expedid)|comprovacao.{0,150}atestado|(apresentacao de|comprovad\w por( meio de)?) atestados?( s)? de capacidade|(?<!exceto para )atestados?( s)? de capacidade tecnic\w+( operacional)? que (comprov|demonstr)/, cadastro: /atestado|capacidade tecnica/ },
  { id: "rntrc", nome: "Registro na ANTT (RNTRC)", edital: /\brntrc\b|registro nacional d\w+ transportador\w*/, cadastro: /rntrc|antt/ },
  { id: "conselho", nome: "Registro em conselho profissional", edital: /(registro|inscricao) (da (empresa|licitante) )?(no|na|junto ao|perante o) (\w+ ){0,3}(conselho|entidade profissional|crea|cau|crq)\b/, cadastro: /conselho|\bcrea\b|\bcau\b|\bcrq\b/ },
  { id: "sanitaria", nome: "Licença sanitária", edital: /(licenca|alvara) (de funcionamento )?(da vigilancia )?sanitari|autorizacao de funcionamento.{0,40}anvisa/, cadastro: /sanitari|anvisa/ },
];

/** Frase do texto original em volta da posição achada no texto normalizado (palavra a palavra). */
function contexto(texto: string, normal: string, indice: number, tamanho: number) {
  const inicio = normal.slice(0, indice).split(" ").length - 1, n = normal.slice(indice, indice + tamanho).trim().split(" ").length;
  const palavras = texto.split(/\s+/).flatMap((p) => normalizar(p).split(" ").filter(Boolean).map((_, i) => (i ? "" : p)));
  const i = Math.max(0, inicio - 6);
  return palavras.slice(i, inicio + n + 14).filter(Boolean).join(" ").slice(0, 400);
}

/** Busca por termos, sem IA: indica o que o texto cita como exigência e onde. */
export function documentosExigidos(paginas: (PaginaLida & { documento: string })[]): DocumentoExigido[] {
  const out = new Map<string, DocumentoExigido>();
  for (const p of paginas) {
    const normal = normalizar(p.texto);
    for (const h of HABILITACAO) {
      if (out.has(h.id)) continue;
      const m = h.edital.exec(normal);
      if (m) out.set(h.id, { id: h.id, nome: h.nome, documento: p.documento, unidade: p.unidade, numero: p.numero, trecho: contexto(p.texto, normal, m.index, m[0].length) });
    }
  }
  return HABILITACAO.flatMap((h) => out.get(h.id) ?? []);
}
export interface Conferencia extends DocumentoExigido { situacao: "consta" | "vencido" | "nao_consta"; validade: string | null }
/** Compara o que o edital cita com o que a empresa cadastrou. Não atesta habilitação: não lê as certidões. */
export function conferirDocumentos(exigidos: DocumentoExigido[], certidoes: { nome: string; validade: string | null }[], ate: string): Conferencia[] {
  return exigidos.map((e) => {
    const minhas = certidoes.filter((c) => documentoDoCadastro(c.nome).includes(e.id));
    const valida = minhas.find((c) => !c.validade || c.validade >= ate);
    const c = valida ?? minhas[0];
    return { ...e, situacao: valida ? "consta" : c ? "vencido" : "nao_consta", validade: c?.validade ?? null };
  });
}
export const documentoDoCadastro = (nome: string) => HABILITACAO.filter((h) => h.cadastro.test(normalizar(nome))).map((h) => h.id);
