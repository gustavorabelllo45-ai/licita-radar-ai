import { alvos, coletar, detalhar } from "./collect";
import { recalcular } from "@licita/db";
import { atualizarExigidos, lerPendentes } from "./documentos";
import { ctx, env } from "./config";

// `npm run recalcular`: reaplica as regras de exigências e de compatibilidade ao que já foi coletado, sem rede e sem IA.
if (process.argv.includes("recalcular")) {
  const { rows } = await ctx.pool.query("select id from opportunities where documentos_exigidos is not null and not is_demo");
  for (const r of rows) await atualizarExigidos(ctx, r.id);
  ctx.log.info({ exigencias: rows.length, scores: await recalcular(ctx.pool) }, "regras reaplicadas");
  await ctx.pool.end();
  process.exit();
}

// Uma passada completa, fora da fila: útil para diagnóstico e primeira carga.
let falhas = 0;
for (const a of await alvos(ctx.pool, env.COLLECT_MODALIDADES, env.COLLECT_UFS))
  await coletar(ctx, a, env.COLLECT_LOOKBACK_DAYS).catch(() => { falhas++; });
await detalhar(ctx);
await lerPendentes(ctx);
await ctx.pool.end();
if (falhas) { ctx.log.error({ falhas }, "coleta terminou com falhas"); process.exitCode = 1; }
