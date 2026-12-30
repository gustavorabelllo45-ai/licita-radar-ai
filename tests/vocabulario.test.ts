import { describe, expect, it } from "vitest";
import { calcularScore, documentosExigidos, perfilSchema } from "@licita/core";
import { SEGMENTOS } from "../scripts/validacao/matriz/perfis";

const hoje = new Date("2026-06-01T12:00:00Z");
const nota = (id: string, objeto: string) => calcularScore(perfilSchema.parse({ estados: ["SP"], ...SEGMENTOS.find((s) => s.id === id)!.perfil }), { objeto, informacaoComplementar: null, uf: "SP", municipio: null, valorEstimado: null, encerramentoPropostas: "2026-06-20T12:00:00Z", situacao: "divulgada", documentosExigidos: null }, hoje).score;

/** Padrões de erro vistos nas rodadas de avaliação; cada grupo cobre um motivo. */
describe("vocabulário por ramo", () => {
  it.each([
    ["LOG", "Contratação de serviços contínuos de transporte de amostras biológicas (categoria UN3373)"],
    ["LOG", "Transporte de um trator agrícola e uma grade niveladora"],
    ["LOG", "Contratação de serviço de apoio operacional de carregadores, para mudança de pequeno, médio e grande porte"],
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
});
