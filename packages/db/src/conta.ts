import type { Papel } from "@licita/core";
import type { Sessao } from "./auth";
import type { Db, Pool } from "./pool";

export interface Membro { user_id: string; nome: string; email: string; papel: Papel; ultimo_acesso: Date | null }
export const lerEquipe = async (db: Db) => (await db.query("select * from app.equipe()")).rows as Membro[];
export const lerConvites = async (db: Db) => (await db.query("select id, email, papel, expira_em, expira_em < now() as expirado from invites order by criado_em desc")).rows as { id: string; email: string; papel: Papel; expira_em: Date; expirado: boolean }[];
export type ResultadoEquipe = "ok" | "sem_permissao" | "demonstracao" | "membro" | "limite" | "inexistente" | "ultimo_dono";
const uma = async (db: Db | Pool, sql: string, v: unknown[]) => (await db.query(`select ${sql} as r`, v)).rows[0].r;
export const criarConvite = (db: Db, email: string, papel: Papel, hash: Buffer, porEmail: boolean): Promise<ResultadoEquipe> => uma(db, "app.convite_criar($1,$2,$3,$4)", [email, papel, hash, porEmail]);
export const cancelarConvite = (db: Db, id: string): Promise<boolean> => uma(db, "app.convite_cancelar($1)", [id]);
export const mudarPapel = (db: Db, usuario: string, papel: Papel): Promise<ResultadoEquipe> => uma(db, "app.equipe_papel($1,$2)", [usuario, papel]);
export const removerMembro = (db: Db, usuario: string): Promise<ResultadoEquipe> => uma(db, "app.equipe_remover($1)", [usuario]);
export const minhasEmpresas = async (db: Db) => (await db.query("select * from app.minhas_empresas()")).rows as { tenant_id: string; nome: string; papel: Papel }[];

export interface Plano { code: string; nome: string; preco_mensal: number | null; limites: Sessao["limites"] }
export const lerPlanos = async (db: Db) => (await db.query("select code, nome, preco_mensal, limites from plans order by ordem")).rows as Plano[];
export const lerConsumo = async (db: Db) => (await db.query("select * from app.consumo()")).rows[0] as { usuarios: number; convites: number; analises: number; cartoes: number };
export const pedidoDePlano = async (db: Db) => (await db.query("select plano from plan_requests where status='aberto'")).rows[0]?.plano as string | undefined;
export const pedirPlano = (db: Db, plano: string): Promise<"ok" | "sem_permissao" | "demonstracao" | "inexistente" | "atual"> => uma(db, "app.pedir_plano($1)", [plano]);
export const encerrarTestes = (pool: Pool): Promise<number> => uma(pool, "app.encerrar_testes()", []);

// ---------- Administração da plataforma: o banco recusa quem não é administrador ----------
export const STATUS_ASSINATURA = { teste: "Em teste", ativa: "Ativa", atrasada: "Pagamento atrasado", encerrada: "Teste encerrado", suspensa: "Suspensa" } as const;
export type StatusAssinatura = keyof typeof STATUS_ASSINATURA;
export interface ResumoAdmin {
  empresas: number; ativas: number; teste: number; teste_acabando: number; novas_30d: number; receita_prevista: number | null; ativas_sem_preco: number; pedidos: number; analises_mes: number; custo_ia_mes: number;
  emails_mes: number; whatsapp_mes: number; falhas_mes: number; por_plano: { nome: string; total: number }[]; acessos: { dia: string; total: number }[];
}
export interface EmpresaAdmin {
  id: string; nome: string; plano: string; status: StatusAssinatura; periodo_ate: Date | null; is_demo: boolean; criado_em: Date; contato: string | null; usuarios: number; limite_usuarios: number; analises: number; limite_analises: number; cartoes: number; envios: number; ultimo_acesso: Date | null; pedido: string | null; total: number;
}
export const adminResumo = (db: Db): Promise<ResumoAdmin> => uma(db, "app.admin_resumo()", []);
export const adminEmpresas = async (db: Db, f: { busca?: string; status?: StatusAssinatura; pagina: number; porPagina: number }) => (await db.query("select * from app.admin_empresas($1,$2,$3,$4)", [f.busca || null, f.status ?? null, f.porPagina, (f.pagina - 1) * f.porPagina])).rows as EmpresaAdmin[];
export const adminAssinatura = (db: Db, empresa: string, a: { plano: string; status: StatusAssinatura; ate: string | null }): Promise<boolean> => uma(db, "app.admin_assinatura($1,$2,$3,(($4::date + 1)::timestamp at time zone 'America/Sao_Paulo') - interval '1 second')", [empresa, a.plano, a.status, a.ate]);
export const adminPlano = (db: Db, code: string, p: { preco: number | null; usuarios: number; analises: number; cartoes: number | null }): Promise<boolean> => uma(db, "app.admin_plano($1,$2,$3,$4,$5)", [code, p.preco, p.usuarios, p.analises, p.cartoes]);

export type TipoEventoEmail = "hard" | "soft" | "atraso" | "spam" | "erro" | "desbloqueio";
export interface EmailAdmin {
  totais: Partial<Record<TipoEventoEmail, number>>; descadastros: number; enviados: number; total_bloqueados: number;
  bloqueados: { email: string; motivo: "hard" | "soft" | "spam"; desde: string }[]; recentes: { id: number; email: string; tipo: TipoEventoEmail; motivo: string | null; ocorrido_em: string }[];
}
export const adminEmail = (db: Db): Promise<EmailAdmin> => uma(db, "app.admin_email()", []);
export const adminDesbloquear = (db: Db, email: string): Promise<boolean> => uma(db, "app.admin_email_desbloquear($1)", [email]);

// ---------- LGPD ----------
export type ResultadoExclusao = "ok" | "sem_permissao" | "demonstracao" | "ultimo_dono";
export const exportarPessoa = (db: Db): Promise<Record<string, unknown>> => uma(db, "app.exportar_pessoa()", []);
/** null se a pessoa não for dona. */
export const exportarEmpresa = (db: Db): Promise<Record<string, unknown> | null> => uma(db, "app.exportar_empresa()", []);
export const excluirPessoa = (db: Db): Promise<ResultadoExclusao> => uma(db, "app.excluir_pessoa()", []);
export const excluirEmpresa = (db: Db): Promise<ResultadoExclusao> => uma(db, "app.excluir_empresa()", []);
export const limparVencidos = (pool: Pool): Promise<number> => uma(pool, "app.limpar_vencidos()", []);
