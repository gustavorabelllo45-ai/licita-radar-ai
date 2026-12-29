import { z } from "zod";

export const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"] as const;
export const ufSchema = z.enum(UFS);

export function cnpjValido(v: string): boolean {
  // Aceita também o CNPJ alfanumérico (raiz e filial com letras, dígitos verificadores numéricos).
  const c = v.replace(/[.\-/\s]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{12}\d{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += (c.charCodeAt(i) - 48) * (((n - 1 - i) % 8) + 2);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}

const lista = (max: number) => z.array(z.string().trim().min(2).max(120)).max(max).default([]);
const texto = (max: number) => z.string().trim().max(max).nullable().default(null);
const valor = z.number().nonnegative().max(1e13).nullable().default(null);
const cnae = z.string().regex(/^\d{7}$/, "CNAE deve ter 7 dígitos");

export const perfilSchema = z.object({
  razaoSocial: texto(200),
  nomeFantasia: texto(200),
  cnpj: z.string().refine(cnpjValido, "CNPJ inválido").transform((v) => v.replace(/[.\-/\s]/g, "").toUpperCase()).nullable().default(null),
  cnaePrincipal: cnae.nullable().default(null),
  cnaesSecundarios: z.array(cnae).max(99).default([]),
  endereco: texto(300),
  atendeBrasil: z.boolean().default(false),
  estados: z.array(ufSchema).max(27).default([]),
  municipios: lista(500),
  servicos: lista(50),
  produtos: lista(50),
  palavrasChave: lista(50),
  termosExcluidos: lista(50),
  capacidadeOperacional: texto(2000),
  maiorContratoExecutado: valor,
  faixaFaturamento: z.enum(["ate_360k", "360k_4_8m", "4_8m_300m", "acima_300m"]).nullable().default(null),
  certidoes: z.array(z.object({ nome: z.string().trim().min(2).max(120), validade: z.iso.date().nullable() })).max(50).default([]),
  valorMinimo: valor,
  valorMaximo: valor,
}).refine((p) => p.valorMinimo == null || p.valorMaximo == null || p.valorMinimo <= p.valorMaximo, {
  message: "O valor mínimo não pode ser maior que o máximo", path: ["valorMaximo"],
});
export type Perfil = z.infer<typeof perfilSchema>;
