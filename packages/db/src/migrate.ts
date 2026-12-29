import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const PADRAO = process.env.MIGRATIONS_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "../migrations");

/** Aplica migrações pendentes, uma transação por arquivo. Recusa arquivo já aplicado que tenha mudado. */
export async function migrate(ownerUrl: string, senhas: { app: string; worker: string }, dir = PADRAO) {
  const db = new pg.Client({ connectionString: ownerUrl });
  await db.connect();
  try {
    await db.query("select pg_advisory_lock(727001)");
    await db.query("create table if not exists schema_migrations (arquivo text primary key, hash text not null, aplicado_em timestamptz default now())");
    await db.query("alter table schema_migrations enable row level security");
    const aplicadas = new Map((await db.query("select arquivo, hash from schema_migrations")).rows.map((r) => [r.arquivo, r.hash]));
    const novas: string[] = [];
    for (const arquivo of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
      const sql = await readFile(path.join(dir, arquivo), "utf8");
      const hash = createHash("sha256").update(sql).digest("hex");
      const anterior = aplicadas.get(arquivo);
      if (anterior === hash) continue;
      if (anterior) throw new Error(`Migração ${arquivo} foi alterada depois de aplicada; crie uma nova.`);
      await db.query("begin");
      try {
        await db.query(sql);
        await db.query("insert into schema_migrations (arquivo, hash) values ($1,$2)", [arquivo, hash]);
        await db.query("commit");
      } catch (e) {
        await db.query("rollback");
        throw e;
      }
      novas.push(arquivo);
    }
    for (const [papel, senha] of [["licita_app", senhas.app], ["licita_worker", senhas.worker]] as const)
      await db.query(`alter role ${papel} password ${pg.escapeLiteral(senha)}`);
    return novas;
  } finally {
    await db.end();
  }
}

/** Um endereço errado aqui quebraria login, links de e-mail e certificado sem aviso claro. */
export function conferirOrigem(origem: string) {
  let u: URL; try { u = new URL(origem); } catch { throw new Error("DOMINIO inválido: use só o nome, como exemplo.com.br"); }
  if (u.origin !== origem || !/^(?!www\.)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(u.hostname)) throw new Error("DOMINIO deve ser só o nome, em minúsculas, sem https://, sem barra e sem www: exemplo.com.br");
}

if (process.argv[1] && /migrate\.(ts|js)$/.test(process.argv[1])) {
  const { DATABASE_OWNER_URL, DB_APP_PASSWORD, DB_WORKER_PASSWORD } = process.env;
  if (!DATABASE_OWNER_URL || !DB_APP_PASSWORD || !DB_WORKER_PASSWORD)
    throw new Error("Defina DATABASE_OWNER_URL, DB_APP_PASSWORD e DB_WORKER_PASSWORD");
  // em produção (https), senha de exemplo ou curta não passa
  if (process.env.APP_ORIGIN?.startsWith("https:") && [DB_APP_PASSWORD, DB_WORKER_PASSWORD].some((s) => s === "troque-esta-senha" || s.length < 20))
    throw new Error("Em produção, DB_APP_PASSWORD e DB_WORKER_PASSWORD precisam ter ao menos 20 caracteres e não podem ser as do exemplo");
  const origem = process.env.APP_ORIGIN;
  if (origem?.startsWith("https:")) conferirOrigem(origem);
  const novas = await migrate(DATABASE_OWNER_URL, { app: DB_APP_PASSWORD, worker: DB_WORKER_PASSWORD });
  console.log(novas.length ? `Aplicadas: ${novas.join(", ")}` : "Banco já atualizado.");
}
