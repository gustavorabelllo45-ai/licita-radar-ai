import { ufSchema } from "@licita/core";
import { LicitaAi } from "@licita/ai";
import { criarPool } from "@licita/db";
import { ComprasClient, PncpClient } from "@licita/sources";
import pino from "pino";
import { z } from "zod";

const lista = z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));
export const env = z.object({
  DATABASE_WORKER_URL: z.string().min(1), REDIS_URL: z.string().default("redis://localhost:6379"), LOG_LEVEL: z.string().default("info"),
  COLLECT_CRON: z.string().default("7 * * * *"), COLLECT_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  COLLECT_MODALIDADES: z.string().default("4,5,6,7,8,12").transform((s) => s.split(",").map(Number)).pipe(z.array(z.number().int().min(1).max(13)).min(1)),
  COLLECT_UFS: lista.pipe(z.array(ufSchema)),
  ARQUIVOS_DIR: z.string().default("data/arquivos"), DOCUMENTO_MAX_MB: z.coerce.number().int().min(1).max(500).default(80),
  IA_API_KEY: z.string().optional().transform((v) => v || undefined), IA_BASE_URL: z.url().default("https://api.anthropic.com"),
  IA_MODELO: z.string().default("claude-opus-5-6"), IA_MAX_CARACTERES: z.coerce.number().int().min(10_000).default(600_000),
}).parse(process.env);

const log = pino({ level: env.LOG_LEVEL });
const aoTentar = (i: object) => log.warn(i, "fonte instável, repetindo");
export const ctx = { log, pool: criarPool(env.DATABASE_WORKER_URL), pncp: new PncpClient({ aoTentar }), compras: new ComprasClient({ aoTentar }),
  arquivos: env.ARQUIVOS_DIR, maxBytes: env.DOCUMENTO_MAX_MB * 1024 * 1024, modelo: env.IA_MODELO,
  ia: env.IA_API_KEY ? new LicitaAi({ apiKey: env.IA_API_KEY, baseURL: env.IA_BASE_URL, modelo: env.IA_MODELO, maxCaracteres: env.IA_MAX_CARACTERES }) : null };
