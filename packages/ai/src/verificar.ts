import { FATOS, NAO_IDENTIFICADO, normalizar, type Analise, type ChaveFato, type Citacao, type PaginaLida, type RespostaIa } from "@licita/core";

type Pagina = PaginaLida & { documento: string };
const numeros = (s: string) => (s.match(/\d+/g) ?? []).map((n) => n.replace(/^0+(?=\d)/, ""));

/**
 * Barreira entre a IA e a tela. Trecho que não existe no documento é descartado, e com ele a afirmação.
 * Número que não aparece no trecho citado marca o item para conferência.
 */
export function verificar(r: RespostaIa, paginas: Pagina[]): Analise {
  const normais = paginas.map((p) => normalizar(p.texto));
  const todosNumeros = new Set(paginas.flatMap((p) => numeros(p.texto)));
  let descartados = 0;

  const localizar = (ref: string, trecho: string): Citacao | null => {
    const partes = trecho.split(/\s*(?:\[?\.{3}\]?|…)\s*/).map(normalizar).filter(Boolean);
    if (!partes.length || partes.some((t) => t.length < 12)) return null;
    const naPagina = (i: number) => normais[i] !== undefined && partes.every((x) => normais[i]!.includes(x));
    // só se nenhuma página contém o trecho inteiro ele pode estar atravessando a quebra
    const naQuebra = (i: number) => {
      const p = paginas[i], q = paginas[i + 1];
      return !!p && !!q && p.arquivo === q.arquivo && p.documento === q.documento && partes.every((x) => `${normais[i]} ${normais[i + 1]}`.includes(x));
    };
    const dita = Number(/^P?(\d+)$/i.exec(ref.trim())?.[1] ?? 0) - 1;
    const i = naPagina(dita) ? dita : [naPagina, naQuebra].reduce((r, f) => (r >= 0 ? r : normais.findIndex((_, k) => f(k))), -1);
    if (i < 0) return null;
    const p = paginas[i]!;
    return { documento: p.documento, arquivo: p.arquivo, unidade: p.unidade, numero: p.numero, ocr: p.ocr, trecho: trecho.replace(/\s+/g, " ").trim().slice(0, 600) };
  };
  const conferirItem = <T extends { texto: string; citacoes: { ref: string; trecho: string }[] }>(x: T) => {
    const citacoes = x.citacoes.flatMap((c) => localizar(c.ref, c.trecho) ?? []);
    const citados = new Set(citacoes.flatMap((c) => numeros(c.trecho)));
    return { ...x, texto: x.texto.trim(), citacoes, conferir: numeros(x.texto).some((n) => !citados.has(n)) };
  };
  const lista = <T extends { texto: string; citacoes: { ref: string; trecho: string }[] }>(l: T[]) => l.map(conferirItem).filter((x) => {
    const ok = x.citacoes.length > 0 && x.texto !== "";
    if (!ok) descartados++;
    return ok;
  });

  const fatos = Object.fromEntries((Object.keys(FATOS) as ChaveFato[]).map((k) => {
    const f = r.fatos[k], v = conferirItem(f);
    if (f.identificado && v.texto && v.citacoes.length) return [k, { identificado: true, texto: v.texto, conferir: v.conferir, citacoes: v.citacoes }];
    if (f.identificado) descartados++;
    return [k, { identificado: false, texto: NAO_IDENTIFICADO, conferir: false, citacoes: [] }];
  })) as unknown as Analise["fatos"];
  return {
    // o resumo não tem citação própria: basta um número estranho ao documento para não ser mostrado
    resumo: r.resumo.trim() && numeros(r.resumo).every((n) => todosNumeros.has(n)) ? r.resumo.trim() : null,
    fatos, habilitacao: lista(r.habilitacao), documentos: lista(r.documentos), exigencias_tecnicas: lista(r.exigencias_tecnicas),
    penalidades: lista(r.penalidades), riscos: lista(r.riscos), descartados,
    paginasLidas: paginas.length, paginasTotal: paginas.length, paginasOcr: paginas.filter((p) => p.ocr).length,
  };
}
