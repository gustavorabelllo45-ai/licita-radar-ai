import { describe, expect, it } from "vitest";
import { calcularScore, documentosExigidos, perfilSchema } from "@licita/core";
import { SEGMENTOS } from "../scripts/validacao/matriz/perfis";

const hoje = new Date("2026-06-01T12:00:00Z");
const nota = (id: string, objeto: string) => calcularScore(perfilSchema.parse(SEGMENTOS.find((s) => s.id === id)!.perfil), { objeto, informacaoComplementar: null, uf: "SP", municipio: null, valorEstimado: null, encerramentoPropostas: "2026-06-20T12:00:00Z", situacao: "divulgada", documentosExigidos: null }, hoje).score;

/** Padrões de erro vistos nas rodadas de avaliação; cada grupo cobre um motivo. */
describe("vocabulário por ramo", () => {
  it.each([
    ["LOG", "Contratação de serviços contínuos de transporte de amostras biológicas (categoria UN3373)"],
    ["LOG", "Transporte de um trator agrícola e uma grade niveladora"],
    ["LOG", "Contratação de serviço de apoio operacional de carregadores, para mudança de pequeno, médio e grande porte"],
    ["LOG", "Serviço especializado de embalagem, transporte interestadual (com seguro), desembalagem e manuseio de obras de arte"],
    ["LOG", "Serviço de caminhão prancha para transporte de duas escavadeiras"],
    ["LOG", "Serviços de guincho e reboque para atender a frota do município"],
    ["LOG", "Contratação de empresa para prestação de serviços de logística na área da saúde"],
    ["LOG", "Locação de caminhões com motorista para movimentação de contêineres"],
    ["LOG", "Prestação de serviços de gestão documental, abrangendo a guarda, o transporte e a organização de documentos físicos"],
    ["LIM", "Contratação de pessoa jurídica para prestação de serviços de copeiragem, com fornecimento, sob demanda, de materiais de copa"],
    ["LIM", "Contratação de empresa especializada para a prestação de serviços de facilities no novo Centro Administrativo"],
    ["TI", "Manutenção preventiva e corretiva mensal - servidores DELL"],
    ["TI", "Fornecimento de 2 servidores corporativos em rack, novos, idênticos"],
  ])("%s recomenda: %s", (id, o) => expect(nota(id, o)).toBeGreaterThanOrEqual(60));
  it.each([
    ["LOG", "Reparo das câmaras frias da cozinha e almoxarifado da unidade penitenciária"],
    ["LOG", "Material elétrico e eletrônico Carregador e Pilhas"],
    ["LOG", "Curso Completo de Transporte de Emergência, com carga horária de 50 horas"],
    ["LOG", "Serviço de transporte rodoviário de ida e volta, para condução de até 60 profissionais da educação"],
    ["LOG", "Prestação de serviços de transporte rodoviário, mediante utilização de vans, micro-ônibus e ônibus com motorista"],
    ["LOG", "Digitalização, indexação e armazenamento digital de documentos"],
    ["LOG", "Limpeza, poda, roçagem, transporte e locação de trator com implementos"],
    ["LOG", "Coleta, transporte e destinação final de medicamentos vencidos"],
    ["LOG", "Manutenção preventiva e corretiva da frota, com serviço de guincho e fornecimento de peças"],
    ["LOG", "Aquisição de reboque para transporte de equipamentos"],
    ["LIM", "Contratação de Serviço de Manutenção Equipamentos de Raio X Portaria e Almoxarifado"],
    ["LIM", "Elaboração do plano de arborização urbana do município"],
    ["LIM", "Serviço de telemedicina com transmissão e emissão e recepção de exames e laudos"],
    ["LIM", "PRODUTOS DE COPA E COZINHA"],
    ["TI", "Aquisição de equipamentos scanners de raio-x, para inspeção de bagagens"],
    ["TI", "Aquisição de 01 smartphone com 256 GB de armazenamento interno e 8 GB de memória RAM"],
    ["TI", "Locação de sistema de videomonitoramento através de câmeras em vias públicas"],
  ])("%s não recomenda: %s", (id, o) => expect(nota(id, o)).toBeLessThan(60));
});

describe("fase da exigência", () => {
  const le = (texto: string) => documentosExigidos([{ unidade: "pagina", numero: 1, texto, documento: "edital" } as never]);
  it("entrega mensal de certidões e documento fiscal acompanhado de prova são pagamento", () => {
    expect(le("6.34 entrega até o dia trinta do mês seguinte ao da prestação dos serviços dos seguintes documentos: certidão de regularidade do FGTS")[0]!.fase).toBe("pagamento");
    expect(le("O pagamento será efetuado com documento fiscal hábil acompanhado da prova de regularidade do FGTS")[0]!.fase).toBe("pagamento");
  });
  it("irregularidade e quitação de débitos não são exigência de documento", () => {
    expect(le("Em caso de indício de irregularidade no recolhimento da contribuição para o FGTS, os fiscais deverão oficiar")).toEqual([]);
    expect(le("A garantia responde pela quitação integral de eventuais débitos trabalhistas")).toEqual([]);
  });
  it("o momento do pagamento vale mais que a vigência citada antes", () => {
    expect(le("A empresa deverá manter a regularidade fiscal durante a vigência do contrato e apresentar a CNDT no ato do pagamento")[0]!.fase).toBe("pagamento");
    expect(le("CLÁUSULA SEXTA DO PAGAMENTO 6.2 Os pagamentos somente serão efetuados após a comprovação de que se encontra regular com suas obrigações abaixo: 6.2.1 Certidão Negativa de Débitos Trabalhistas (CNDT)")[0]!.fase).toBe("pagamento");
  });
  it("licença de quem disputa nos requisitos do termo de referência é habilitação; a da contratada, contratação", () => {
    expect(le("CLÁUSULA TERCEIRA DO OBJETO 3.10 requisitos técnicos do produto 3.10.4 Apresentar Alvará Sanitário emitido para a empresa licitante")[0]!.fase).toBe("habilitacao");
    expect(le("4 Requisitos da contratação 4.3 A contratada deverá possuir durante toda a vigência o alvará sanitário")[0]!.fase).toBe("contratacao");
  });
  it("conselho do responsável que assina um laudo não é exigência", () => {
    expect(le("O laudo deve conter a identificação do responsável com o respectivo número de inscrição no seu conselho profissional")).toEqual([]);
  });
});
