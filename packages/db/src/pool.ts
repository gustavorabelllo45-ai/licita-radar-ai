import pg from "pg";
// numeric e bigint como number: valores de licitação cabem com folga em 2^53
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(20, Number);
// date como texto, sem deslocar pelo fuso
pg.types.setTypeParser(1082, (v) => v);

export type Pool = pg.Pool;
export type Db = Pick<pg.PoolClient, "query">;
export const criarPool = (connectionString: string, max = 10) => new pg.Pool({ connectionString, max, statement_timeout: 30_000 });

export async function transacao<T>(pool: Pool, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally { c.release(); }
}

/** Único caminho da web para dados de cliente: fixa o tenant só dentro da transação. */
export const comTenant = <T>(pool: Pool, tenantId: string, fn: (db: pg.PoolClient) => Promise<T>, userId = "") =>
  transacao(pool, async (db) => {
    await db.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [tenantId, userId]);
    return fn(db);
  });
