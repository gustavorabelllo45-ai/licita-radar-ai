import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { versaoParaBaixar } from "@licita/db";
import { z } from "zod";
import { comSessao, ErroApi, rotaPrivada } from "@/lib/server";

const EXT: Record<string, string> = { pdf: "pdf", docx: "docx", xlsx: "xlsx", odt: "odt", zip: "zip", rar: "rar", "7z": "7z", rtf: "rtf", txt: "txt" };
/** Cópia guardada de uma versão. Sempre como anexo: o navegador nunca executa conteúdo do edital. */
export const GET = rotaPrivada(async (s, _req, { id }) => {
  const v = z.uuid().safeParse(id).success ? await comSessao(s, (db) => versaoParaBaixar(db, id!)) : undefined;
  if (!v || !/^[0-9a-f]{64}$/.test(v.sha256)) throw new ErroApi(404, "Documento não encontrado.");
  const arquivo = path.join(/* turbopackIgnore: true */ process.env.ARQUIVOS_DIR ?? "data/arquivos", v.sha256.slice(0, 2), v.sha256), info = await stat(arquivo).catch(() => null);
  if (!info) throw new ErroApi(404, "A cópia deste documento não está disponível. Abra o original no PNCP.");
  const nome = `${v.titulo.replace(/\.(pdf|docx?|xlsx?|zip|rar)$/i, "").slice(0, 120)} (versão ${v.versao}).${EXT[v.formato] ?? "bin"}`;
  return new Response(Readable.toWeb(createReadStream(arquivo)) as ReadableStream, { headers: {
    "content-type": "application/octet-stream", "content-length": String(info.size), "cache-control": "private, max-age=3600",
    "content-disposition": `attachment; filename="documento.${EXT[v.formato] ?? "bin"}"; filename*=UTF-8''${encodeURIComponent(nome).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` } });
});
