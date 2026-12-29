import pg from "pg";
import { migrate } from "../packages/db/src/migrate";

export const OWNER = process.env.TEST_OWNER_URL ?? "postgres://licita_owner:dev@localhost:5432/postgres";
const banco = (papel: string, senha: string) => { const u = new URL(OWNER); u.username = papel; u.password = senha; u.pathname = "/licita_test"; return u.href; };
const dono = new URL(OWNER);
export const URLS = { owner: banco(dono.username, dono.password), app: banco("licita_app", "teste-app"), worker: banco("licita_worker", "teste-worker") };

export default async function () {
  const c = new pg.Client({ connectionString: OWNER });
  await c.connect();
  await c.query("drop database if exists licita_test with (force)");
  await c.query("create database licita_test");
  await c.end();
  await migrate(URLS.owner, { app: "teste-app", worker: "teste-worker" });
}
