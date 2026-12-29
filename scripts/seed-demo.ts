// Cria a conta de demonstração da Cadência Logística com licitações FICTÍCIAS.
// Contas demo só enxergam registros demo (política no banco), então nada se mistura aos dados reais.
import { randomBytes } from "node:crypto";
import pg from "pg";
import { perfilSchema, type Etapa, type Oportunidade, type RegistroColetado } from "@licita/core";
import { criarExemplos } from "./exemplo-analise";
import { alterarCartao, comentar, comTenant, criarCartao, criarTarefa, destinatarios, gerarAlertas, cadastrar, criarPool, ingerir, recalcular } from "@licita/db";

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
/** Cartões fictícios em várias etapas, pelo mesmo caminho que a tela usa. */
async function criarCrm(tenant: string) {
  if ((await owner.query("select 1 from crm_cards where tenant_id=$1", [tenant])).rowCount) return 0;
  const usuario = (await owner.query("select user_id from memberships where tenant_id=$1 limit 1", [tenant])).rows[0].user_id as string, q = { tenant_id: tenant, user_id: usuario };
  const ops = (await owner.query("select o.id, o.valor_estimado from opportunities o join opportunity_matches m on m.opportunity_id=o.id and m.tenant_id=$1 where o.is_demo and o.situacao='divulgada' order by m.score desc, o.id limit 14", [tenant])).rows as { id: string; valor_estimado: number | null }[];
  const etapas: Etapa[] = ["nova", "nova", "analise", "analise", "aprovada", "documentacao", "documentacao", "preparando", "enviada", "julgamento", "vencida", "vencida", "perdida", "descartada"], dia = (n: number) => iso(n).slice(0, 10);
  await comTenant(app, tenant, async (db) => {
    for (const [i, o] of ops.entries()) {
      const c = await criarCartao(db, q, o.id), etapa = etapas[i]!;
      if (c === "limite") return;
      await alterarCartao(db, q, c.id, { etapa, ...(i >= 7 && o.valor_estimado && { valorProposta: Math.round(o.valor_estimado * 0.94) }), ...(etapa === "perdida" && { motivo: "Exemplo fictício: outra empresa ofertou menor preço" }) });
      if (etapa === "documentacao") for (const [n, titulo] of ["Emitir certidão negativa federal", "Separar atestado de capacidade técnica"].entries()) await criarTarefa(db, q, c.id, { titulo: `${titulo} [fictício]`, venceEm: dia(n ? 3 : i === 5 ? -1 : 1), responsavel: usuario, lembreteDias: 1 });
      if (etapa === "analise") await comentar(db, q, c.id, "Comentário fictício: conferir a exigência de frota própria antes de aprovar.");
    }
  }, usuario);
  return ops.length;
}
/** Contratos e preços fictícios para a tela de inteligência comercial. Sem CNPJ válido e sem link: nada aqui existe. */
async function criarMercado() {
  if ((await owner.query("select 1 from contracts where is_demo limit 1")).rowCount) return 0;
  const contratos: unknown[] = [], precos: unknown[] = [], dia = (n: number) => iso(n).slice(0, 10), itens: [string, string, number][] = [["Transporte de cargas em caminhão truck", "KM", 7.8], ["Armazenagem de paletes em galpão coberto", "PALETE/MÊS", 62], ["Separação e expedição de pedidos", "PEDIDO", 9.5]];
  for (let i = 0; i < 260; i++) {
    const [uf, municipio] = LOCAIS[i % 3 ? (i * i + 3) % 5 : (i * 7) % LOCAIS.length]!, f = (i * i) % 11, inicio = -((i * 47) % 350) - 8, compra = `DEMO-C${i - (i % 5 === 1 ? 1 : 0)}`, orgao = `DEMOORGAO${String(LOCAIS.findIndex((l) => l[1] === municipio)).padStart(3, "0")}00`, orgaoNome = `Órgão Fictício de ${municipio} (demonstração)`, fornecedor = `Transportadora Fictícia ${String.fromCharCode(65 + f)} Ltda.`;
    contratos.push({ numero_controle: `DEMO-K${i}`, compra_controle: compra, orgao_cnpj: orgao, orgao_nome: orgaoNome, uf, municipio, fornecedor_ni: `DEMOFORN${String(f).padStart(4, "0")}00`, fornecedor_nome: fornecedor, objeto: `${OBJETOS[i % 7]} [contrato fictício ${i}]`, valor: i % 17 ? 18_000 * (1 + ((i * 31) % 40)) : null, vigencia_inicio: dia(inicio), vigencia_fim: dia(inicio + (i % 4 ? 365 : 90)), publicado_em: iso(inicio) });
    if (i % 2) { const [descricao, unidade, base] = itens[i % 3]!, est = Math.round(base * (1 + ((i * 13) % 50) / 100) * 100) / 100; precos.push({ compra_controle: compra, item: i, orgao_cnpj: orgao, orgao_nome: orgaoNome, uf, municipio, descricao: `${descricao} [item fictício ${i}]`, unidade, quantidade: 100 + ((i * 97) % 5000), valor_estimado: est, valor_homologado: Math.round(est * (0.72 + ((i * 7) % 25) / 100) * 100) / 100, fornecedor_ni: `DEMOFORN${String(f).padStart(4, "0")}00`, fornecedor_nome: fornecedor, resultado_em: dia(inicio - 5) }); }
  }
  await owner.query(`insert into contracts (numero_controle, is_demo, compra_controle, orgao_cnpj, orgao_nome, uf, municipio, fornecedor_tipo, fornecedor_ni, fornecedor_nome, objeto, tipo, valor, assinado_em, vigencia_inicio, vigencia_fim, publicado_em)
    select numero_controle, true, compra_controle, orgao_cnpj, orgao_nome, uf, municipio, 'PJ', fornecedor_ni, fornecedor_nome, objeto, 'Fictício', valor, vigencia_inicio, vigencia_inicio, vigencia_fim, publicado_em from jsonb_populate_recordset(null::contracts, $1)`, [JSON.stringify(contratos)]);
  await owner.query(`insert into awards (compra_controle, item, sequencial, is_demo, orgao_cnpj, orgao_nome, uf, municipio, descricao, unidade, quantidade, valor_estimado, valor_homologado, fornecedor_ni, fornecedor_nome, resultado_em)
    select compra_controle, item, 1, true, orgao_cnpj, orgao_nome, uf, municipio, descricao, unidade, quantidade, valor_estimado, valor_homologado, fornecedor_ni, fornecedor_nome, resultado_em from jsonb_populate_recordset(null::awards, $1)`, [JSON.stringify(precos)]);
  return contratos.length;
}
try {
  const arquivos = process.env.ARQUIVOS_DIR ?? "data/arquivos";
  const existente = (await owner.query("select t.id from users u join memberships m on m.user_id=u.id join tenants t on t.id=m.tenant_id where lower(u.email)=lower($1) and t.is_demo", [email])).rows[0];
  if (!existente && (await owner.query("select 1 from users where lower(email)=lower($1)", [email])).rowCount) throw new Error(`A conta ${email} já existe e não é de demonstração; nada foi alterado.`);
  if (existente) console.log(`A conta já existe. Análises fictícias acrescentadas: ${await criarExemplos(owner, worker, existente.id, arquivos)}. Contratos fictícios: ${await criarMercado()}. Cartões no CRM: ${await criarCrm(existente.id)}. Alertas fictícios: ${await criarAlertas(existente.id)}.`);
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
  await criarCrm(c.tenantId);
  await criarMercado();
  await criarAlertas(c.tenantId);
  console.log(`Conta de demonstração criada.\n  E-mail: ${email}\n  Senha:  ${process.env.DEMO_SENHA ? "(a de DEMO_SENHA)" : senha}`);
  }
} finally { await Promise.all([owner.end(), app.end(), worker.end()]); }
