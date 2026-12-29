import { alvos, coletar, detalhar } from "./collect";
import { lerPendentes } from "./documentos";
import { ctx, env } from "./config";

// Uma passada completa, fora da fila: útil para diagnóstico e primeira carga.
let falhas = 0;
for (const a of await alvos(ctx.pool, env.COLLECT_MODALIDADES, env.COLLECT_UFS))
  await coletar(ctx, a, env.COLLECT_LOOKBACK_DAYS).catch(() => { falhas++; });
await detalhar(ctx);
await lerPendentes(ctx);
await ctx.pool.end();
if (falhas) { ctx.log.error({ falhas }, "coleta terminou com falhas"); process.exitCode = 1; }
