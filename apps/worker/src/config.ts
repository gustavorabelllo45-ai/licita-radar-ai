import { ufSchema } from "@licita/core";
import { LicitaAi } from "@licita/ai";
import { criarPool } from "@licita/db";
import { Email, WhatsApp } from "@licita/notify";
import { ComprasClient, PncpClient } from "@licita/sources";
import pino from "pino";
import { z } from "zod";

const opcional = z.string().optional().transform((v) => v?.trim() || undefined);
const lista = z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));
export const env = z.object({
  DATABASE_WORKER_URL: z.string().min(1), REDIS_URL: z.string().default("redis://localhost:6379"), LOG_LEVEL: z.string().default("info"),
  COLLECT_CRON: z.string().default("7 * * * *"), COLLECT_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  COLLECT_MODALIDADES: z.string().default("4,5,6,7,8,12").transform((s) => s.split(",").map(Number)).pipe(z.array(z.number().int().min(1).max(13)).min(1)),
  COLLECT_UFS: lista.pipe(z.array(ufSchema)),
  CONTRATOS_DIAS: z.coerce.number().int().min(0).max(1825).default(365),
  ARQUIVOS_DIR: z.string().default("data/arquivos"), DOCUMENTO_MAX_MB: z.coerce.number().int().min(1).max(500).default(80),
  IA_API_KEY: z.string().optional().transform((v) => v || undefined), IA_BASE_URL: z.url().default("https://api.anthropic.com"),
  IA_MODELO: z.string().default("claude-opus-5-6"), IA_MAX_CARACTERES: z.coerce.number().int().min(10_000).default(600_000),
  APP_ORIGIN: z.url().default("http://localhost:3000").transform((u) => u.replace(/\/$/, "")),
  SMTP_URL: opcional, EMAIL_DE: opcional, OPERADOR_EMAIL: opcional, FONTE_PARADA_HORAS: z.coerce.number().int().min(1).default(6),
  WHATSAPP_TOKEN: opcional, WHATSAPP_NUMERO_ID: opcional, WHATSAPP_API_URL: z.url().default("https://graph.facebook.com/v26.0"),
  WHATSAPP_MODELO_ALERTA: z.string().default("licita_alerta"), WHATSAPP_MODELO_CODIGO: z.string().default("licita_codigo"), WHATSAPP_MAX_DIA: z.coerce.number().int().min(1).default(5),
}).refine((e) => !e.SMTP_URL === !e.EMAIL_DE, "Defina SMTP_URL e EMAIL_DE juntos").refine((e) => !e.WHATSAPP_TOKEN === !e.WHATSAPP_NUMERO_ID, "Defina WHATSAPP_TOKEN e WHATSAPP_NUMERO_ID juntos").parse(process.env);

const log = pino({ level: env.LOG_LEVEL });
const aoTentar = (i: object) => log.warn(i, "fonte instável, repetindo");
export const ctx = { log, pool: criarPool(env.DATABASE_WORKER_URL), pncp: new PncpClient({ aoTentar }), compras: new ComprasClient({ aoTentar }),
  arquivos: env.ARQUIVOS_DIR, maxBytes: env.DOCUMENTO_MAX_MB * 1024 * 1024, modelo: env.IA_MODELO,
  ia: env.IA_API_KEY ? new LicitaAi({ apiKey: env.IA_API_KEY, baseURL: env.IA_BASE_URL, modelo: env.IA_MODELO, maxCaracteres: env.IA_MAX_CARACTERES }) : null,
  origem: env.APP_ORIGIN, whatsappMaxDia: env.WHATSAPP_MAX_DIA,
  email: env.SMTP_URL && env.EMAIL_DE ? new Email({ url: env.SMTP_URL, de: env.EMAIL_DE }) : null,
  whatsapp: env.WHATSAPP_TOKEN && env.WHATSAPP_NUMERO_ID ? new WhatsApp({ url: env.WHATSAPP_API_URL, token: env.WHATSAPP_TOKEN, numeroId: env.WHATSAPP_NUMERO_ID, modeloAlerta: env.WHATSAPP_MODELO_ALERTA, modeloCodigo: env.WHATSAPP_MODELO_CODIGO }) : null };
