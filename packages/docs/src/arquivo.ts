import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const caminho = (dir: string, sha: string) => {
  if (!/^[0-9a-f]{64}$/.test(sha)) throw new Error("Identificador de arquivo inválido");
  return path.join(dir, sha.slice(0, 2), sha);
};
/** Guarda o original pelo conteúdo: versões iguais ocupam um arquivo só e nada é sobrescrito. */
export async function guardar(dir: string, b: Uint8Array): Promise<string> {
  const sha = sha256(b), destino = caminho(dir, sha);
  if (await stat(destino).catch(() => null)) return sha;
  await mkdir(path.dirname(destino), { recursive: true });
  const tmp = `${destino}.${randomUUID()}`;
  await writeFile(tmp, b);
  await rename(tmp, destino);
  return sha;
}
export const abrir = (dir: string, sha: string) => readFile(caminho(dir, sha));
