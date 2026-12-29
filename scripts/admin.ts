// Concede ou retira a administração da plataforma: npm run admin -- conceder|retirar pessoa@empresa.com
// Só por aqui, com a credencial do dono do banco: nenhuma tela ou API muda esse acesso.
import pg from "pg";
const [acao, email] = process.argv.slice(2);
if (!["conceder", "retirar"].includes(acao ?? "") || !email) throw new Error("Uso: npm run admin -- conceder|retirar pessoa@empresa.com");
const c = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL });
await c.connect();
const r = await c.query("update users set admin_plataforma=$2 where lower(email)=lower($1) returning id", [email, acao === "conceder"]);
console.log(r.rowCount ? `Administração ${acao === "conceder" ? "concedida" : "retirada"}.` : "Conta não encontrada.");
await c.end();
if (!r.rowCount) process.exitCode = 1;
