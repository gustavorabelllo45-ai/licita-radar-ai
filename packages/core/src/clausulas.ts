import type { Fase } from "./analise";
import { normalizar } from "./text";

/** Item do edital aberto no ponto da leitura: a cláusula, o item, o subitem e a alínea em volta de um trecho. */
interface No { nivel: number; titulo: boolean; texto: string }
type Momento = Exclude<Fase, "proposta" | "conferir">;

/** O que o título de uma cláusula diz sobre o momento em que o documento é pedido. */
const TITULOS: [Momento, RegExp][] = [
  ["pagamento", /\b(pagamentos?|liquidacao|medicao|medicoes|faturamento)\b/],
  ["habilitacao", /\b(habilitacao|qualificacao (tecnic|economic)\w+|regularidade (fiscal|social|trabalhista)|requisitos (da|de) contratacao|selecao do fornecedor|participacao)\b/],
  ["contratacao", /\b(assinatura|formalizacao|celebracao|instrumento contratual|(obrigacoes|deveres|responsabilidades) d\w+ (contrata|fornecedor|detentor|parte)\w*|obrigacoes e responsabilidades|vigencia|prorrogacao|gestao|fiscalizacao|execucao|recebimento|termo de contrato|ata de registro|condicoes d[eo] contrat\w+)\b/],
];
/** O que a frase de um item diz sobre o momento. */
const FRASES: [Momento, RegExp][] = [
  ["pagamento", /\b(pagamentos?|notas? fisca(l|is)|faturas?|faturamento|liquidacao|medicao|medicoes|cobranca|quitacao|mes (seguinte|subsequente) ao da prestacao)\b/],
  ["habilitacao", /\b(habilitacao|qualificacao (tecnic|economic)\w+|(licitantes?|proponentes?|interessad[ao]s?) (\w+ ){0,3}(devera\w*|apresent\w+)|para o licitante|empresa licitante|participar d\w+ (licitacao|certame|pregao))\b/],
  ["contratacao", /\b(assinatura (eletronica )?d\w+ (\w+ ){0,3}(contrato|ata|instrumento)|(ato|ocasiao|momento) da (assinatura|contratacao)|(assinar|firmar|celebrar|formalizar|prorrogar) (\w+ ){0,5}(contrato|ata|termo|vigencia)|(celebracao|formalizacao|prorrogacao) d\w+ (\w+ ){0,2}(contrat\w+|ata|nota)|adjudicatari\w+|durante (toda )?a (vigencia|execucao)|recebimento definitivo|ordem de inicio|inicio (do contrato|da execucao|dos servicos))\b/],
];
/** "O pagamento será efetuado…": a frase fala de pagamento, cite o que citar depois. */
const DO_PAGAMENTO = /^(\w+ ){0,5}(o|os) pagamentos? (\w+ ){0,2}(sera|serao|devera|deverao|ocorrera|ocorrerao)\b/;
/** "A contratada deverá" dentro dos requisitos: o título aponta quem disputa, a frase aponta quem já contratou. */
const CONTRATADA = /\b(contratad[ao]|fornecedora?|detentora?) (\w+ ){0,3}(devera|deve|fica|obriga|apresentar)/;
const acha = (l: [Momento, RegExp][], t: string) => l.filter(([, r]) => r.test(t)).map(([m]) => m);

const MARCA = /^\s*(?:(cl[áa]usula|se[çc][ãa]o|cap[íi]tulo|t[íi]tulo|anexo)\b|(\d{1,2}(?:\.\d{1,2}){0,5})(?![\d/,]|\.\d)\s*[.)]?\s*[-–—:]?\s*(?=[^\d\s])|([a-z]{1,2}(?:\.?\d{1,2})?)\s*[).]\s|([IVXL]+)\s*[-–—.)]\s)/i;
const MAX = 700;

/** Percorre o documento linha a linha e guarda a trilha de itens abertos. Uma instância por documento. */
export class Clausulas {
  private pilha: No[] = [];
  /** Lê uma página e devolve, para cada palavra normalizada, a trilha do item em que ela está. */
  ler(texto: string): (palavra: number) => No[] {
    const linhas = texto.replace(/([;:.])\s+(?=(?:\d{1,2}(?:\.\d{1,2}){1,5}\.?|[a-z]\)|CL[ÁA]USULA)\s+[^\d\s])/g, "$1\n").split("\n");
    const inicios: { palavra: number; trilha: No[] }[] = [];
    let palavra = 0;
    for (const linha of linhas) {
      const normal = normalizar(linha), n = normal ? normal.split(" ").length : 0;
      if (!n) continue;
      this.abrir(linha, normal);
      inicios.push({ palavra, trilha: this.pilha.map((x) => ({ ...x })) });
      palavra += n;
    }
    return (p) => { let r = inicios[0]?.trilha ?? []; for (const x of inicios) { if (x.palavra > p) break; r = x.trilha; } return r; };
  }
  private abrir(linha: string, normal: string) {
    const m = MARCA.exec(linha), letras = linha.replace(/[^\p{L}]/gu, ""), maiuscula = letras.length > 3 && letras === letras.toUpperCase();
    let nivel: number | null = null;
    if (m?.[1]) nivel = maiuscula || /^\s*(cl[áa]usula|se[çc][ãa]o)\s+\S+\s*([-–—:.]|$|d[aeo]s?\b)/i.test(linha) ? (/anexo/i.test(m[1]) ? 0 : 1) : null;
    else if (m?.[2]) { const partes = m[2].split(".").length; if (partes > 1 || /^\s*\d{1,2}\s*[.)–—:-]/.test(linha) || maiuscula) nivel = 1 + partes; }
    else if (m?.[4] && m[4] === m[4].toUpperCase()) nivel = 20;
    else if (m?.[3]) nivel = 21;
    const curta = linha.trim().length <= 110 && !/[;,]\s*$/.test(linha);
    if (nivel === null && maiuscula && curta && acha(TITULOS, normal).length) nivel = 1.5;
    if (nivel === null) { const u = this.pilha.at(-1); if (u && u.texto.length < MAX) u.texto += ` ${normal}`; return; }
    while (this.pilha.length && this.pilha.at(-1)!.nivel >= nivel) this.pilha.pop();
    this.pilha.push({ nivel, titulo: nivel < 20 && curta && (maiuscula || nivel <= 2 && !/\.\s*$/.test(linha) && normal.split(" ").length <= 9), texto: normal });
  }
}

/**
 * Momento em que o documento é pedido, pela posição dele no edital: primeiro a frase do próprio item, depois a dos itens que o contêm, por fim o título da cláusula.
 * Devolve "conferir" quando nada disso decide ou quando os indícios se contradizem.
 */
export function momentoNaClausula(trilha: No[]): Momento | "conferir" {
  let duvida: Momento[] | null = null, contratada = false;
  for (const no of [...trilha].reverse()) {
    if (!no.titulo && DO_PAGAMENTO.test(no.texto) && (!duvida || duvida.includes("pagamento"))) return "pagamento";
    const l = acha(no.titulo ? TITULOS : FRASES, no.texto), r: Momento[] = duvida ? l.filter((x) => duvida!.includes(x)) : l;
    if (r.length === 1) return no.titulo && contratada && r[0] === "habilitacao" ? "conferir" : r[0]!;
    if (r.length > 1) duvida = r;
    contratada ||= CONTRATADA.test(no.texto);
    // o título da cláusula encerra a busca: o que vem antes dele trata de outro assunto
    if (no.titulo && !duvida && no.nivel <= 2) break;
  }
  return "conferir";
}
