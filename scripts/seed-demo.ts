// Cria a conta de demonstração da Cadência Logística com licitações FICTÍCIAS.
// Contas demo só enxergam registros demo (política no banco), então nada se mistura aos dados reais.
import { randomBytes } from "node:crypto";
import pg from "pg";
import { perfilSchema, type Oportunidade, type RegistroColetado } from "@licita/core";
import { criarExemplos } from "./exemplo-analise";
import { destinatarios, gerarAlertas, cadastrar, criarPool, ingerir, recalcular } from "@licita/db";

const { DATABASE_OWNER_URL, DATABASE_URL, DATABASE_WORKER_URL } = process.env;
if (!DATABASE_OWNER_URL || !DATABASE_URL || !DATABASE_WORKER_URL) throw new Error("Defina DATABASE_OWNER_URL, DATABASE_URL e DATABASE_WORKER_URL");
const owner = new pg.Client({ connectionString: DATABASE_OWNER_URL }), app = criarPool(DATABASE_URL, 1), worker = criarPool(DATABASE_WORKER_URL, 4);
const email = process.env.DEMO_EMAIL ?? "demo@cadencia.example", senha = process.env.DEMO_SENHA ?? randomBytes(12).toString("base64url");
await owner.connect();

const LOCAIS: [string, string][] = [["SP", "São Paulo"], ["SP", "Campinas"], ["SP", "Santos"], ["SP", "Guarulhos"], ["SP", "Ribeirão Preto"], ["MG", "Belo Horizonte"], ["RJ", "Rio de Janeiro"], ["PR", "Curitiba"], ["RS", "Porto Alegre"], ["BA", "Salvador"], ["PE", "Recife"], ["GO", "Goiânia"], ["DF", "Brasília"], ["CE", "Fortaleza"], ["AM", "Manaus"], ["PA", "Belém"], ["SC", "Joinville"], ["ES", "Vitória"], ["MT", "Cuiabá"], ["MA", "São Luís"]];
const OBJETOS = ["Contratação de serviços de transporte rodoviário de cargas entre almoxarifados", "Prestação de serviços de armazenagem e gestão de estoque de materiais", "Serviço de logística reversa de equipamentos de informática inservíveis",
  "Movimentação de mercadorias e separação e expedição de kits escolares", "Distribuição de medicamentos para unidades básicas de saúde", "Serviços logísticos integrados de recebimento, guarda e distribuição de insumos", "Operação de fulfillment para distribuição de material didático",
  "Aquisição de gêneros alimentícios para merenda", "Transporte escolar de alunos da rede municipal", "Manutenção predial preventiva e corretiva", "Aquisição de pneus para a frota municipal", "Locação de caminhões com motorista para transporte de cargas"];
const MODALIDADES: [number, string][] = [[6, "Pregão - Eletrônico"], [6, "Pregão - Eletrônico"], [6, "Pregão - Eletrônico"], [8, "Dispensa"], [4, "Concorrência - Eletrônica"], [12, "Credenciamento"]];
const iso = (dias: number) => new Date(Math.floor(Date.now() / 36e5) * 36e5 + dias * 864e5).toISOString();

function ficticia(i: number): RegistroColetado {
  const [uf, municipio] = LOCAIS[i % 3 === 0 ? i % 5 : (i * 7) % LOCAIS.length]!, [modalidadeId, modalidade] = MODALIDADES[(i * 5) % 6]!;
  const o: Oportunidade = {
    canonicalKey: `DEMO-${i}`, numeroControlePncp: null, orgaoCnpj: null, orgaoNome: `Órgão Fictício de ${municipio} (demonstração)`, esfera: "M", unidadeCodigo: null, unidadeNome: "Unidade fictícia de compras",
    uf, municipio, municipioIbge: null, numeroCompra: `DEMO ${i}`, ano: null, sequencial: null, processo: null, modalidadeId, modalidade, modoDisputa: "Aberto", instrumento: "Edital", srp: i % 4 === 0,
    objeto: `${OBJETOS[(i * 11) % OBJETOS.length]} [fictício ${i}]`, informacaoComplementar: "Registro criado para demonstração. Não corresponde a uma licitação real.",
    valorEstimado: i % 9 === 0 ? null : 25_000 * (1 + ((i * 37) % 90)), valorHomologado: null, situacao: "divulgada", publicadoEm: iso(-((i * 13) % 29) - 0.05), aberturaPropostas: iso(-1), encerramentoPropostas: iso(1 + ((i * 17) % 34)),
    atualizadoNaFonte: iso(-2), linkOficial: null, linkSistemaOrigem: null };
  return { fonte: "DEMO", externalId: `DEMO-${i}`, endpoint: "scripts/seed-demo.ts", payload: { ficticio: true, ...o }, oportunidade: o };
}
/** Alertas sobre as licitações fictícias, só na tela: a conta demo nunca envia mensagens. */
async function criarAlertas(tenant: string) {
  await owner.query("update notification_preferences set alertas_desde = now() - interval '30 days' where tenant_id=$1", [tenant]);
  let n = 0;
  for (const d of await destinatarios(worker)) if (d.tenant_id === tenant && d.is_demo) n += await gerarAlertas(worker, d);
  return n;
}
try {
  const arquivos = process.env.ARQUIVOS_DIR ?? "data/arquivos";
  const existente = (await owner.query("select t.id from users u join memberships m on m.user_id=u.id join tenants t on t.id=m.tenant_id where lower(u.email)=lower($1) and t.is_demo", [email])).rows[0];
  if (!existente && (await owner.query("select 1 from users where lower(email)=lower($1)", [email])).rowCount) throw new Error(`A conta ${email} já existe e não é de demonstração; nada foi alterado.`);
  if (existente) console.log(`A conta já existe. Análises fictícias acrescentadas: ${await criarExemplos(owner, worker, existente.id, arquivos)}. Alertas fictícios: ${await criarAlertas(existente.id)}.`);
  else {
  const c = (await cadastrar(app, { email, senha, nome: "Usuário de demonstração", empresa: "Cadência Logística (demo)" }))!;
  // Só segmentos de interesse e SP. CNAE, certidões, capacidade e valores ficam vazios até a empresa informar.
  const perfil = perfilSchema.parse({ nomeFantasia: "Cadência Logística", estados: ["SP"], servicos: ["Transporte de cargas", "Transporte rodoviário", "Armazenagem", "Fulfillment", "Distribuição", "Logística reversa", "Gestão de estoque", "Movimentação de mercadorias", "Separação e expedição", "Serviços logísticos"], termosExcluidos: ["transporte escolar", "transporte de passageiros"] });
  await owner.query("update tenants set is_demo=true, plano='premium' where id=$1", [c.tenantId]);
  await owner.query("update company_profiles set dados=$2 where tenant_id=$1", [c.tenantId, perfil]);
  for (let i = 1; i <= 140; i++) await ingerir(worker, ficticia(i));
  // alterações simuladas, para demonstrar o histórico
  for (const [i, m] of [[3, { encerramentoPropostas: iso(20) }], [6, { situacao: "suspensa" }], [12, { valorEstimado: 990_000 }]] as [number, Partial<Oportunidade>][]) {
    const r = ficticia(i);
    r.oportunidade = { ...r.oportunidade, ...m, atualizadoNaFonte: iso(-1) };
    await ingerir(worker, { ...r, payload: { ficticio: true, ...r.oportunidade } });
  }
  await recalcular(worker, { tenantId: c.tenantId });
  await criarExemplos(owner, worker, c.tenantId, arquivos);
  await criarAlertas(c.tenantId);
  console.log(`Conta de demonstração criada.\n  E-mail: ${email}\n  Senha:  ${process.env.DEMO_SENHA ? "(a de DEMO_SENHA)" : senha}`);
  }
} finally { await Promise.all([owner.end(), app.end(), worker.end()]); }
