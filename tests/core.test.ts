import { describe, expect, it } from "vitest";
import { aderenciaTermo, calcularScore, cnpjValido, detectarMudancas, filtrosSchema, perfilSchema, sugestoes, termos, type Oportunidade } from "@licita/core";
import { normalizarPncp } from "@licita/sources";
import { pncp } from "./fixtures";

const hoje = new Date("2026-06-01T12:00:00Z");
const op = (m: Partial<Oportunidade> = {}) => ({
  objeto: "Serviço de transporte rodoviário de cargas", informacaoComplementar: null, uf: "SP", municipio: "Campinas", valorEstimado: 500_000,
  encerramentoPropostas: "2026-06-20T12:00:00Z", situacao: "divulgada" as const, ...m });
const perfil = (m = {}) => perfilSchema.parse({ servicos: ["Transporte rodoviário de cargas"], estados: ["SP"], maiorContratoExecutado: 1e6, valorMinimo: 1e5, valorMaximo: 2e6, ...m });

describe("score", () => {
  it("reconhece como cada ramo aparece nos editais sem puxar o ramo vizinho", () => {
    const nota = (p: Record<string, unknown>, objeto: string) => calcularScore(perfilSchema.parse({ atendeBrasil: true, ...p }), op({ objeto }), hoje).score;
    expect(nota({ servicos: ["Fretes"] }, "Contratação de empresa para transporte de cargas")).toBeGreaterThanOrEqual(60);
    expect(nota({ servicos: ["Fretes"] }, "Fretamento de ônibus para transporte de passageiros")).toBeLessThan(60);
    const obras = { servicos: ["Construção civil", "Reforma de prédios"] }, ti = { servicos: ["Desenvolvimento de software"], produtos: ["Computadores"] }, frota = { servicos: ["Manutenção de veículos"] };
    for (const [p, objeto] of [
      [obras, "Execução de obra de construção de creche no bairro Centro"], [obras, "Reforma do ginásio municipal"], [obras, "Contratação de empresa de engenharia para execução da reforma do CRAS"],
      [ti, "Locação de sistema integrado de gestão pública"], [ti, "Registro de preços para aquisição de microcomputadores e monitores de vídeo"],
      [{ produtos: ["Medicamentos"] }, "Azitromicina 500 mg comprimido"], [{ produtos: ["Material médico hospitalar"] }, "Registro de preços de cateter de angioplastia"],
      [{ servicos: ["Fornecimento de refeições"] }, "Aquisição de marmitex para servidores em plantão"], [{ servicos: ["Vigilância patrimonial"] }, "Serviços contínuos de vigilância armada"],
      [frota, "Manutenção preventiva e corretiva de viaturas policiais"], [{ servicos: ["Limpeza"] }, "Serviços de asseio e conservação predial"],
    ] as const) expect([objeto, nota(p, objeto) >= 60]).toEqual([objeto, true]);
    for (const [p, objeto] of [
      [obras, "Reforma de cadeiras e poltronas"], [obras, "Aquisição de materiais para construção de cerca"], [ti, "Locação de sistema motobomba para drenagem"], [ti, "Constituição de sistema de registro de preços para aquisição de medicamentos"],
      [{ servicos: ["Vigilância"] }, "Aquisição de mobiliário para a vigilância sanitária"], [{ servicos: ["Limpeza e conservação"] }, "Aquisição de material de limpeza"], [frota, "Locação de veículos sem motorista"], [frota, "Locação de aparelhos de ventilação mecânica"],
    ] as const) expect([objeto, nota(p, objeto) < 60]).toEqual([objeto, true]);
  });
  it("não confunde o lugar, a obra ou o departamento com o serviço", () => {
    const nota = (p: Record<string, unknown>, objeto: string) => calcularScore(perfilSchema.parse({ atendeBrasil: true, ...p }), op({ objeto }), hoje).score >= 60;
    const log = { servicos: ["Transporte de cargas", "Transporte rodoviário", "Armazenagem", "Movimentação de mercadorias"] }, lim = { servicos: ["Limpeza e conservação", "Portaria", "Recepção", "Jardinagem"] }, ti = { servicos: ["Desenvolvimento de software", "Suporte técnico de informática"], produtos: ["Computadores"] };
    for (const [p, objeto, esperado] of [
      [log, "Reforma estrutural do almoxarifado central", false], [log, "Departamento de almoxarifado e patrimônio fornecedor: Fulano Ltda", false], [log, "Equipamentos para movimentação de materiais", false],
      [log, "Transporte rodoviário, hospedagem e alimentação para viagem de 45 idosos", false], [log, "Transporte de materiais radioativos", false],
      [log, "Serviços de operação de almoxarifado e movimentação de cargas, com sistema informatizado", true], [log, "Locação de caminhões para transporte de cargas com motorista", true],
      [lim, "Reforma da recepção e dos acessos do hotel de trânsito", false], [lim, "Recepção e destinação final de resíduos sólidos", false], [lim, "Medicamentos constantes na portaria 1.555/13", false], [lim, "Limpeza e higienização completa do veículo oficial", false],
      [lim, "Serviços de recepção para a sede regional", true], [lim, "Serviços de limpeza, conservação e higienização, com fornecimento de mão de obra", true],
      [ti, "Aquisição de material de processamento de dados", true], [ti, "Aquisição de insumos de TIC", true], [ti, "Aquisição de discos rígidos para a infraestrutura de backup", true], [ti, "Aquisição de materiais permanentes de tecnologia da informação", true],
      [log, "Serviços de mudança de categoria da carteira nacional de habilitação", false], [log, "Serviço de chaveiro para o almoxarifado da secretaria", false], [log, "Operação de almoxarifado no almoxarifado central", true],
      [log, "Transporte logístico para a distribuição de cestas de Natal", true], [log, "Conserto de caminhão prancha com peças", false], [log, "Transporte logístico e de equipe técnica para entrega de cestas de alimentos", true],
      [lim, "Limpeza e higienização de aparelhos de ar-condicionado", false], [lim, "Serviço de limpeza para fossas sépticas", false], [lim, "Elaboração do plano municipal de arborização urbana", false], [lim, "Portarias de viagens de servidores", false],
      [ti, "Contratação de serviços de operador de microcomputador (digitador)", false], [ti, "Aquisição de materiais de microinformática", true], [ti, "Contratação de solução low-code/no-code para automação de processos", true], [ti, "Aquisição de tela para notebook", true],
      [ti, "Manutenção preventiva e corretiva de nobreaks", false], [ti, "Aquisição de material de expediente, limpeza e não TIC", false],
    ] as const) expect([objeto, nota(p, objeto)]).toEqual([objeto, esperado]);
    expect(nota({ servicos: ["Transporte de cargas fracionadas"] }, "Transporte de mobiliário entre unidades")).toBe(true);
    expect(nota({ servicos: ["Armazenagem"], palavrasChave: ["almoxarifado"] }, "Reforma do almoxarifado central")).toBe(true); // palavra-chave é escolha explícita
  });
  it("sugere termos do mesmo ramo sem repetir o que a empresa já escreveu", () => {
    const l = sugestoes(["Limpeza predial", "portaria"]), t = l.map((x) => x.termo);
    expect(new Set(l.map((x) => x.ramo))).toEqual(new Set(["Limpeza e apoio"]));
    expect(t).toContain("Jardinagem"); expect(t).not.toContain("Portaria"); expect(t).not.toContain("Limpeza e conservação");
    expect(l.find((x) => x.termo === "Material de limpeza")?.campo).toBe("produtos");
    expect(sugestoes([])).toEqual([]);
    expect(sugestoes([], "Logística").map((x) => x.termo)).toContain("Armazenagem");
  });
  it("pesos somam 100 e explicam cada critério", () => {
    const r = calcularScore(perfil(), op(), hoje);
    expect(r.criterios.reduce((s, c) => s + c.maximo, 0)).toBe(100);
    expect(r).toMatchObject({ score: 90, classificacao: "alta", confianca: 80 });
    expect(r.criterios.find((c) => c.id === "documental")!.estado).toBe("sem_informacao");
    expect(r.criterios.every((c) => c.justificativa.length > 5)).toBe(true);
  });
  it("objeto incompatível nunca passa de baixa", () => {
    expect(calcularScore(perfil(), op({ objeto: "Aquisição de merenda" }), hoje)).toMatchObject({ classificacao: "baixa", score: 39 });
  });
  it("termo excluído zera serviços", () => {
    const r = calcularScore(perfil({ servicos: ["Transporte"], termosExcluidos: ["transporte escolar"] }), op({ objeto: "Transporte escolar de alunos" }), hoje);
    expect(r.criterios[0]).toMatchObject({ pontos: 0, estado: "nao_atendido" });
  });
  it("poucos dados não resultam em alta compatibilidade", () => {
    const r = calcularScore(perfilSchema.parse({ servicos: ["transporte rodoviário"], atendeBrasil: true }), op({ valorEstimado: null }), hoje);
    expect(r.confianca).toBe(55);
    expect(r.score).toBeLessThan(80);
  });
  it("suspensa, revogada ou encerrada fica limitada a 39", () => {
    for (const m of [{ situacao: "suspensa" as const }, { situacao: "revogada" as const }, { encerramentoPropostas: "2026-05-01T00:00:00Z" }])
      expect(calcularScore(perfil(), op(m), hoje).score).toBeLessThanOrEqual(39);
  });
  it("CNAE isolado não altera a pontuação", () => {
    expect(calcularScore(perfil({ cnaePrincipal: "4930202" }), op(), hoje).score).toBe(calcularScore(perfil(), op(), hoje).score);
  });
  it("certidão vencida reduz o critério documental", () => {
    const r = calcularScore(perfil({ certidoes: [{ nome: "CND Federal", validade: "2026-05-31" }] }), op(), hoje);
    expect(r.criterios.find((c) => c.id === "documental")).toMatchObject({ estado: "parcial", pontos: 5 });
  });
  it("casa plural, gênero e acento; palavra genérica vale metade", () => {
    expect(aderenciaTermo("transporte rodoviário de carga", termos("TRANSPORTES RODOVIARIOS DE CARGAS"))).toBe(1);
    expect(aderenciaTermo("logística reversa", termos("logística integrada de frota e coleta reversa"))).toBe(0.7);
    expect(aderenciaTermo("distribuição", termos("distribuição de energia elétrica"))).toBe(0.5);
    expect(aderenciaTermo("armazenagem", termos("compra de pneus"))).toBe(0);
  });
});

// Objetos reais publicados no PNCP (dados públicos, SP, dez/2026): o que o texto oficial faz com a nota.
describe("classificação de objetos reais", () => {
  const logistica = perfilSchema.parse({ estados: ["SP"], termosExcluidos: ["transporte escolar", "transporte de passageiros"],
    servicos: ["Transporte de cargas", "Transporte rodoviário", "Armazenagem", "Fulfillment", "Distribuição", "Logística reversa", "Gestão de estoque", "Movimentação de mercadorias", "Separação e expedição", "Serviços logísticos"] });
  const classe = (objeto: string) => calcularScore(logistica, op({ objeto }), hoje).classificacao;
  it.each([
    "Contratação de empresa especializada para prestação de serviços de gestão e operacionalização do Almoxarifado da Saúde do Município de Pirajuí/SP, compreendendo o recebimento, armazenamento, gerenciamento, controle, rastreabilidade, separação e distribuição de medicamentos",
    "Serviço de transporte de materiais e equipamentos/móveis",
    "Contratação de serviços integrados de apoio logístico e operacional, englobando serviços de transporte (caminhões baú VUC, toco, truck e carros de apoio), fornecimento de mão de obra",
    "CONTRATAÇÃO DE EMPRESA PARA PRESTAÇÃO DE SERVIÇOS DE COLETA E DISTRIBUIÇÃO DE MALOTES E CORRESPONDÊNCIAS PARA 46 UNIDADES",
    "- CONTRATAÇÃO DE EMPRESA ESPECIALIZADA NA EXECUÇÃO DE SERVIÇO DE MOTO FRETE",
    "Contratação de empresa para realizar os serviços de carga, transporte, descarga e movimentação de transformadores de força",
    "SERVIÇOS DE TRANSPORTE, CARGA, DESCARGA, ARMAZENAGEM E CONSERVAÇÃO DOS GÊNEROS ALIMENTÍCIOS PERECÍVEIS",
  ])("boa: %s", (o) => expect(classe(o)).toBe("boa"));
  it.each([
    "Registro de Preços, para prestação de serviços de locação, transporte, carga, descarga, montagem, instalação e retirada de estruturas necessários à realização de eventos culturais",
    "Contratação de empresa especializada para administração, emissão, gerenciamento, distribuição e fornecimento de cartão alimentação para os servidores",
    "CONTRATACAO DE EMPRESA PARA EXECUCAO DE SERVICOS DE PROLONGAMENTO DE REDE DE DISTRIBUICAO DE AGUA",
    "SERVIÇO DE TRANSPORTE RODOVIÁRIO DE SERVIDORES E ALUNOS",
  ])("baixa, apesar de citar transporte ou distribuição: %s", (o) => expect(classe(o)).toBe("baixa"));
  it("palavra-chave ampla escolhida pelo cliente continua valendo como indício", () => {
    const p = perfilSchema.parse({ estados: ["SP"], palavrasChave: ["distribuição"] });
    expect(calcularScore(p, op({ objeto: "Prolongamento de rede de distribuição de água" }), hoje).classificacao).toBe("analisar");
  });
  it.each([
    "SERVIÇO DE SUPORTE LOGÍSTICO PARA (01) UMA AERONAVE VC-1 (AIRBUS 319).",
    "Prestação de serviços de transporte, compreendendo a disponibilização de veículos e motoristas, sem fornecimento de combustível, destinados ao transporte de pessoas, materiais, documentos e pequenas cargas.",
  ])("indício, nunca boa: %s", (o) => expect(classe(o)).toBe("analisar"));
  it.each([
    "Coleta e transporte de chorume",
    "Serviços de nutrição e alimentação para o preparo e distribuição de refeições destinadas à comunidade da Universidade de São Paulo",
    "Contratação de serviços contínuos de planejamento, organização, coordenação e execução de eventos, com fornecimento de infraestrutura, apoio operacional e logístico",
    "Aquisição de materiais escolares, destinados à distribuição gratuita aos alunos das redes públicas municipais de ensino",
    "Agua sanitária para o estoque do almoxarifado.",
    "Prestação de serviços de locação de equipamento de transportes EMPILHADEIRAS com cesto, incluindo operador/motorista, combustível e acessórios",
    "Contratação de empresa especializada para o fornecimento e instalação de 01 plataforma hidráulica elevatória destinada à elevação e movimentação de cargas",
    "LOCAÇÃO DE VEÍCULOS PARA O TRANSPORTE ESCOLAR, DE ALUNOS MATRICULADOS NAS ESCOLAS DA REDE PÚBLICA",
    "Contratação de serviços continuados de inspeção, manutenção e recarga de extintores",
    "Contratação de empresa especializada para realizar estudos, auditorias e acompanhamento do sistema de transporte público do Município de Itatiba/SP.",
  ])("baixa: %s", (o) => expect(classe(o)).toBe("baixa"));
});

describe("validação e mudanças", () => {
  it("valida CNPJ numérico e alfanumérico", () => {
    expect(cnpjValido("00.000.000/0001-91")).toBe(true);
    expect(cnpjValido("12.ABC.345/01DE-35")).toBe(true);
    expect(cnpjValido("00.000.000/0001-92")).toBe(false);
    expect(cnpjValido("11111111111111")).toBe(false);
  });
  it("filtros rejeitam entradas inválidas e aceitam campos vazios", () => {
    expect(filtrosSchema.parse({ uf: "SP,RJ", q: "", valorMin: "" })).toMatchObject({ uf: ["SP", "RJ"], situacao: "abertas", pagina: 1 });
    for (const f of [{ uf: "XX" }, { pagina: "0" }, { porPagina: "5000" }, { ordem: "id;drop" }]) expect(filtrosSchema.safeParse(f).success).toBe(false);
  });
  it("classifica prazo, valor, retificação e suspensão", () => {
    const a = normalizarPncp(pncp(1), "/x").oportunidade;
    expect(detectarMudancas(a, { ...a, encerramentoPropostas: a.encerramentoPropostas!.replace("Z", "+00:00") })).toEqual([]);
    const tipos = detectarMudancas(a, { ...a, situacao: "suspensa", encerramentoPropostas: "2027-01-01T00:00:00Z", valorEstimado: 5, objeto: "novo" }).map((m) => m.tipo);
    expect(tipos).toEqual(["suspensao", "prazo", "valor", "retificacao"]);
  });
  it("interpreta datas da fonte como horário de Brasília", () => {
    expect(normalizarPncp(pncp(1, { dataEncerramentoProposta: "2026-06-10T09:00:00" }), "/x").oportunidade.encerramentoPropostas).toBe("2026-06-10T12:00:00.000Z");
  });
});
