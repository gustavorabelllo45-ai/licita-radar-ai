import { perfilSchema } from "@licita/core";

/** Perfis fictícios, escritos ANTES de sortear a amostra, como um cliente comum preencheria. `amplo` só monta o estrato de candidatos: não vem das regras do sistema. */
export const SEGMENTOS = [
  { id: "LOG", nome: "Logística", amplo: /transport|log[ií]stic|armaz|almoxarif|frete|mudan[çc]a|malote|entrega|caminh/i,
    perfil: { servicos: ["Transporte de cargas", "Transporte rodoviário", "Armazenagem", "Fulfillment", "Distribuição", "Logística reversa", "Gestão de estoque", "Movimentação de mercadorias", "Separação e expedição", "Serviços logísticos"], termosExcluidos: ["transporte escolar", "transporte de passageiros"] } },
  { id: "LIM", nome: "Limpeza e facilities", amplo: /limpeza|conserva[çc][aã]o|asseio|zelador|portaria|recep[çc]|copei|jardin|capina|ro[çc]ad|terceiriza|m[aã]o.de.obra/i,
    perfil: { servicos: ["Limpeza e conservação", "Portaria", "Recepção", "Copeiragem", "Jardinagem"] } },
  { id: "TI", nome: "Tecnologia da informação", amplo: /software|sistema|inform[aá]tica|computador|notebook|impressora|nuvem|internet|tecnologia|\bTI\b|licen[çc]a|servidor/i,
    perfil: { servicos: ["Desenvolvimento de software", "Licenciamento de software", "Suporte técnico de informática", "Computação em nuvem"], produtos: ["Computadores", "Notebooks", "Equipamentos de informática", "Impressoras"] } },
  { id: "SAU", nome: "Fornecedor de saúde", amplo: /medicament|hospital|m[eé]dic|sa[uú]de|enfermagem|odonto|laborat|cir[uú]rgic|f[aá]rmac|fralda/i,
    perfil: { produtos: ["Medicamentos", "Material médico hospitalar", "Equipamentos médicos", "Insumos hospitalares"] } },
  { id: "ALI", nome: "Alimentação", amplo: /aliment|refei|merenda|hortifr|carne|p[aã]es|lanche|marmit|cesta|caf[eé]|bebida|leite|buffet/i,
    perfil: { servicos: ["Fornecimento de refeições", "Alimentação escolar"], produtos: ["Gêneros alimentícios", "Hortifruti", "Carnes"] } },
  { id: "ENG", nome: "Engenharia e obras", amplo: /obra|constru|reforma|paviment|engenharia|edifica|amplia|recape|drenagem|predial|projeto/i,
    perfil: { servicos: ["Construção civil", "Reforma de prédios", "Pavimentação", "Manutenção predial", "Projetos de engenharia"] } },
  { id: "VIG", nome: "Vigilância e segurança", amplo: /vigil[aâ]nc|seguran[çc]a|monitoramento|c[aâ]mera|cftv|alarme|controle de acesso|armad/i,
    perfil: { servicos: ["Vigilância patrimonial", "Segurança armada", "Monitoramento eletrônico", "Controle de acesso"] } },
  { id: "FRO", nome: "Frota, peças e pneus", amplo: /ve[ií]culo|pneu|pe[çc]as|frota|autom|mec[aâ]nic|m[aá]quinas|oficina|lubrific/i,
    perfil: { servicos: ["Manutenção de veículos"], produtos: ["Pneus", "Peças automotivas"] } },
].map((s) => ({ ...s, perfil: perfilSchema.parse({ nomeFantasia: `${s.nome} (perfil fictício)`, atendeBrasil: true, ...s.perfil }) }));
