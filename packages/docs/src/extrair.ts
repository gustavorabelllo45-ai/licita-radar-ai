import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { PaginaLida } from "@licita/core";
import { strFromU8, unzipSync } from "fflate";

const rodar = promisify(execFile);
export interface Limites { ocrPaginas: number; arquivosZip: number; bytesZip: number; paginas: number }
export const LIMITES: Limites = { ocrPaginas: 80, arquivosZip: 100, bytesZip: 200 * 1024 * 1024, paginas: 3000 };
export interface Leitura { formato: string; status: "lido" | "parcial" | "sem_texto" | "nao_suportado"; paginas: PaginaLida[]; avisos: string[] }

/** Menos que isto numa página de PDF indica imagem, mesmo com um carimbo de assinatura em texto. */
const MINIMO_TEXTO = 150;
const BLOCO = 3500;
const util = (s: string) => s.replace(/\s/g, "").length;
export const limparTexto = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000e-\u001f]/g, "").replace(/\r/g, "").replace(/[ \t]{3,}/g, "  ").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

export function formatoDe(b: Uint8Array): string {
  const s = strFromU8(b.subarray(0, 8), true);
  if (strFromU8(b.subarray(0, 1024), true).includes("%PDF-")) return "pdf";
  if (s.startsWith("PK\u0003\u0004")) return "zip";
  if (s.startsWith("Rar!")) return "rar";
  if (s.startsWith("7z\u00bc\u00af")) return "7z";
  if (s.startsWith("\u00d0\u00cf\u0011\u00e0")) return "office-antigo";
  if (s.startsWith("{\\rtf")) return "rtf";
  return "desconhecido";
}

// processos externos recebem só o PATH: um documento malicioso não alcança credenciais pelo ambiente
const opcoes = (ms: number) => ({ timeout: ms, killSignal: "SIGKILL" as const, maxBuffer: 80 * 1024 * 1024, env: { PATH: process.env.PATH ?? "/usr/bin:/bin", OMP_THREAD_LIMIT: "1" } });

async function lerPdf(b: Uint8Array, arquivo: string, orc: { ocr: number }, avisos: string[]): Promise<PaginaLida[]> {
  const dir = await mkdtemp(path.join(tmpdir(), "licita-"));
  try {
    const pdf = path.join(dir, "a.pdf");
    await writeFile(pdf, b);
    const { stdout } = await rodar("pdftotext", ["-layout", "-enc", "UTF-8", pdf, "-"], opcoes(120_000));
    const textos = stdout.split("\f");
    textos.pop();
    const paginas = textos.map((t, i): PaginaLida => ({ arquivo, unidade: "página", numero: i + 1, texto: limparTexto(t), ocr: false }));
    const fila = paginas.filter((p) => util(p.texto) < MINIMO_TEXTO);
    const puladas = fila.splice(Math.max(0, orc.ocr)).filter((p) => util(p.texto) < 40).length;
    orc.ocr -= fila.length;
    let falhas = 0;
    const trabalhar = async () => {
      for (let p = fila.shift(); p; p = fila.shift()) {
        try {
          const base = path.join(dir, `p${p.numero}`);
          // lado maior fixo (cerca de 200 dpi em A4): página de dimensão absurda não estoura a memória
          await rodar("pdftoppm", ["-f", `${p.numero}`, "-l", `${p.numero}`, "-singlefile", "-scale-to", "2400", "-gray", "-png", pdf, base], opcoes(60_000));
          const lido = limparTexto((await rodar("tesseract", [`${base}.png`, "-", "-l", "por"], opcoes(90_000))).stdout);
          await rm(`${base}.png`, { force: true });
          if (util(lido) > util(p.texto)) { p.texto = lido; p.ocr = true; }
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new Error("Ferramenta de OCR ausente (tesseract ou pdftoppm)");
          falhas++;
        }
      }
    };
    await Promise.all([trabalhar(), trabalhar()]);
    if (puladas) avisos.push(`${puladas} página(s) digitalizada(s) além do limite de OCR não foram lidas em ${arquivo}.`);
    if (falhas) avisos.push(`O OCR falhou em ${falhas} página(s) de ${arquivo}.`);
    return paginas;
  } finally { await rm(dir, { recursive: true, force: true }); }
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const xml = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (t, e: string) => {
  if (e[0] !== "#") return ENTIDADES[e] ?? t;
  const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
});
const tags = (s: string) => xml(s.replace(/<[^>]*>/g, ""));

function emBlocos(texto: string, arquivo: string): PaginaLida[] {
  const out: PaginaLida[] = [];
  let atual = "";
  const fechar = () => { if (atual.trim()) out.push({ arquivo, unidade: "bloco", numero: out.length + 1, texto: limparTexto(atual), ocr: false }); atual = ""; };
  for (const linha of texto.split("\n")) { if (atual.length + linha.length > BLOCO) fechar(); atual += linha + "\n"; }
  fechar();
  return out;
}
const lerDocx = (z: Record<string, Uint8Array>, arquivo: string) =>
  emBlocos(tags(strFromU8(z["word/document.xml"]!).replace(/<w:tab\/>/g, "\t").replace(/<\/w:tc>/g, "  ").replace(/<\/w:p>|<w:br\/>/g, "\n")), arquivo);
const lerOdt = (z: Record<string, Uint8Array>, arquivo: string) =>
  emBlocos(tags(strFromU8(z["content.xml"]!).replace(/<\/table:table-cell>/g, "  ").replace(/<\/text:(p|h)>/g, "\n")), arquivo);
function lerXlsx(z: Record<string, Uint8Array>, arquivo: string): PaginaLida[] {
  const textos = z["xl/sharedStrings.xml"] ? strFromU8(z["xl/sharedStrings.xml"]).split("<si>").slice(1).map((s) => tags(s).trim()) : [];
  return Object.keys(z).filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((k, i): PaginaLida => {
    const linhas = strFromU8(z[k]!).split("<row").slice(1, 5001).map((r) => r.split("<c ").slice(1).map((c) => {
      const v = /<v>([^<]*)<\/v>/.exec(c)?.[1];
      return /^[^>]*t="s"/.test(c) ? textos[Number(v)] ?? "" : /^[^>]*t="inlineStr"/.test(c) ? tags(c.slice(c.indexOf(">") + 1)) : xml(v ?? "");
    }).filter(Boolean).join(" | "));
    return { arquivo, unidade: "planilha", numero: i + 1, texto: limparTexto(linhas.filter(Boolean).join("\n")), ocr: false };
  });
}

async function lerUm(b: Uint8Array, arquivo: string, orc: { ocr: number; zip: number; arquivos: number }, avisos: string[], nivel: number): Promise<{ formato: string; paginas: PaginaLida[] } | null> {
  const formato = formatoDe(b);
  if (formato === "pdf") return { formato, paginas: await lerPdf(b, arquivo, orc, avisos) };
  if (formato !== "zip") return null;
  // o tamanho declarado limita a memória antes de descompactar (zip bomb)
  const z = unzipSync(b, { filter: (f) => {
    if (f.name.endsWith("/")) return false;
    if (orc.arquivos <= 0 || f.originalSize > orc.zip) { avisos.push(`${f.name} excede o limite de descompactação e não foi lido.`); return false; }
    orc.arquivos--; orc.zip -= f.originalSize;
    return true;
  } });
  if (z["word/document.xml"]) return { formato: "docx", paginas: lerDocx(z, arquivo) };
  if (z["xl/workbook.xml"]) return { formato: "xlsx", paginas: lerXlsx(z, arquivo) };
  if (z["content.xml"] && z["mimetype"]) return { formato: "odt", paginas: lerOdt(z, arquivo) };
  if (nivel >= 2) { avisos.push(`${arquivo}: pacote dentro de pacote não foi aberto.`); return null; }
  const paginas: PaginaLida[] = [];
  for (const nome of Object.keys(z).sort()) {
    const curto = nome.split("/").at(-1)!;
    try {
      const r = await lerUm(z[nome]!, curto, orc, avisos, nivel + 1);
      if (r) paginas.push(...r.paginas); else avisos.push(`${curto}: formato não lido.`);
    } catch (e) { if ((e as Error).message.startsWith("Ferramenta")) throw e; avisos.push(`${curto}: arquivo danificado ou protegido.`); }
  }
  return { formato: "zip", paginas };
}

/** Extrai o texto por página. Tudo que não foi lido vira aviso, nunca silêncio. */
export async function extrair(b: Uint8Array, arquivo: string, limites: Partial<Limites> = {}): Promise<Leitura> {
  const l = { ...LIMITES, ...limites }, avisos: string[] = [];
  const r = await lerUm(b, arquivo, { ocr: l.ocrPaginas, zip: l.bytesZip, arquivos: l.arquivosZip }, avisos, 0);
  if (!r) return { formato: formatoDe(b), status: "nao_suportado", paginas: [], avisos: [...avisos, "Formato não lido automaticamente. Abra o original."] };
  if (r.paginas.length > l.paginas) avisos.push(`Lidas ${l.paginas} de ${r.paginas.length} páginas.`);
  const paginas = r.paginas.slice(0, l.paginas);
  return { formato: r.formato, paginas, avisos, status: !paginas.some((p) => util(p.texto) >= 40) ? "sem_texto" : avisos.length ? "parcial" : "lido" };
}
