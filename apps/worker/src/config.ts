import { ufSchema } from "@licita/core";
import { criarPool } from "@licita/db";
import { ComprasClient, PncpClient } from "@licita/sources";
import pino from "pino";
import { z } from "zod";

const lista = z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));
export const env = z.object({
  DATABASE_WORKER_URL: z.string().min(1), REDIS_URL: z.string().default("redis://localhost:6379"), LOG_LEVEL: z.string().default("info"),
  COLLECT_CRON: z.string().default("*/30 * * * *"), COLLECT_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  COLLECT_MODALIDADES: z.string().default("4,5,6,7,8,12").transform((s) => s.split(",").map(Number)).pipe(z.array(z.number().int().min(1).max(13)).min(1)),
  COLLECT_UFS: lista.pipe(z.array(ufSchema)),
}).parse(process.env);

const log = pino({ level: env.LOG_LEVEL });
const aoTentar = (i: object) => log.warn(i, "fonte instável, repetindo");
export const ctx = { log, pool: criarPool(env.DATABASE_WORKER_URL), pncp: new PncpClient({ aoTentar }), compras: new ComprasClient({ aoTentar }) };
