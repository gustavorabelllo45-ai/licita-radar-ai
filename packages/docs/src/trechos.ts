import type { PaginaLida, Trecho } from "@licita/core";

const DATA = /\d{1,2}[\/.]\d{1,2}[\/.]\d{4}|\d{1,2}º? de [a-zç]+ de \d{4}/i, PRAZO = /\d+ ?(\([^)]*\) ?)?(dias|meses|horas|anos)/i, PCT = /\d ?(\([^)]*\) ?)?%/;
/** `busca` localiza; `forte` põe na frente os trechos que trazem o dado, não só o assunto. */
const TEMAS: { tema: string; busca: RegExp; forte?: RegExp }[] = [
  { tema: "Sessão e prazo das propostas", busca: /data da sess[aã]o|abertura da sess[aã]o|sess[aã]o p[uú]blica|recebimento das propostas|envio das? propostas?|in[ií]cio da disputa/i, forte: DATA },
  { tema: "Critério de julgamento", busca: /crit[eé]rio de julgamento|julgamento pelo|menor pre[cç]o por|maior desconto/i, forte: /menor pre[cç]o|maior desconto|t[eé]cnica e pre[cç]o|maior lance/i },
  { tema: "Qualificação técnica", busca: /atestados?|capacidade t[eé]cnica|qualifica[cç][aã]o t[eé]cnica|aptid[aã]o para|registro (no|em) conselho|\bRNTRC\b|\bANTT\b/i, forte: /comprova|m[ií]nim|\d ?%|RNTRC|ANTT/i },
  { tema: "Qualificação econômica", busca: /balan[cç]o patrimonial|patrim[oô]nio l[ií]quido|liquidez|certid[aã]o negativa de fal[eê]ncia|capital social m[ií]nimo/i, forte: /\d ?%|superior|m[ií]nim|exerc[ií]cio/i },
  { tema: "Garantias", busca: /garantia (de|da|para) (proposta|execu[cç][aã]o|contrata[cç][aã]o)|garantia contratual|seguro.garantia/i, forte: /\d ?%|n[aã]o haver[aá]|n[aã]o ser[aá]|dispensad/i },
  { tema: "Vistoria", busca: /vistoria|visita t[eé]cnica/i, forte: /facultativ|obrigat|n[aã]o h[aá]|agendad|declara/i },
  { tema: "Prazo contratual", busca: /vig[eê]ncia (da|do) (contrat|ata)|prazo de (vig[eê]ncia|execu[cç][aã]o)/i, forte: PRAZO },
  { tema: "Pagamento", busca: /pagamento (ser[aá]|dever[aá]|ocorrer)|prazo (de|para) (o )?pagamento/i, forte: PRAZO },
  { tema: "Multas e sanções", busca: /multa|impedimento de licitar|inidoneidade/i, forte: PCT },
  { tema: "Subcontratação e consórcio", busca: /subcontrat|cons[oó]rcio/i, forte: /n[aã]o poder[aá]|vedad|permitid|admitid|n[aã]o ser[aá]/i },
];

/** Cláusulas da página: separa por item numerado ou linha em branco e junta as quebras de linha. */
function clausulas(texto: string): string[] {
  return texto.split(/\n(?=\s*(?:\d+(?:\.\d+)+\.?|[a-z]\)|[IVX]+ ?[-–.])\s)|\n\s*\n/).map((c) => c.replace(/\s+/g, " ").trim()).filter((c) => c.length > 25 && !/\.{6,}|_{6,}/.test(c)
    && !(c.length < 140 && c === c.toUpperCase() && !DATA.test(c) && !c.includes(":")));
}

/** Localiza cláusulas-chave por termos, sem IA e sem interpretar: mostra o texto do edital com a página. */
export function localizarTrechos(paginas: PaginaLida[], porTema = 3): Trecho[] {
  const partes = paginas.flatMap((p) => clausulas(p.texto).map((c) => ({ p, c })));
  return TEMAS.flatMap(({ tema, busca, forte }) => {
    const vistos = new Set<string>();
    return partes.map(({ p, c }, ordem) => ({ p, c, ordem, i: c.search(busca) })).filter((x) => x.i >= 0)
      .map((x) => {
        const corte = x.i > 300 ? `… ${x.c.slice(x.i - 120)}` : x.c;
        const trecho = corte.length > 480 ? `${corte.slice(0, 480).replace(/\s\S*$/, "")} …` : corte;
        return { ...x, trecho, peso: (forte?.test(trecho) ? 2 : 0) + (x.i < 160 ? 1 : 0) };
      })
      .filter((x, _, todos) => x.peso >= 2 || !todos.some((t) => t.peso >= 2))
      .sort((a, b) => b.peso - a.peso || a.ordem - b.ordem)
      .filter((x) => { const k = x.trecho.toLowerCase().replace(/[^a-zà-ú]/g, "").slice(0, 90); return !vistos.has(k) && vistos.add(k); })
      .slice(0, porTema).map(({ p, trecho }): Trecho => ({ tema, arquivo: p.arquivo, unidade: p.unidade, numero: p.numero, ocr: p.ocr, trecho }));
  });
}
