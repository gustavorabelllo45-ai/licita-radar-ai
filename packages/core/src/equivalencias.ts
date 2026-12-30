/**
 * Expressões que órgãos públicos usam para o mesmo serviço. Chave e valores passam por `termos()`.
 * Só entram equivalências diretas; termos vizinhos (ex.: "transporte" para "logística") geram ruído.
 */
export const EQUIVALENCIAS: Record<string, string[]> = {
  "transporte de cargas": ["transporte de materiais", "transporte de mercadorias", "transporte de equipamentos", "transporte de mobiliário", "transporte de bens", "transporte de volumes", "transporte de alimentos", "transporte de gêneros", "transporte de documentos", "transporte de contêineres", "transporte e entrega", "coleta e entrega", "transporte de malotes", "coleta de malotes", "distribuição de malotes", "caminhão baú", "moto frete", "motofrete", "motoboy", "frete de cargas", "serviço de mudança"],
  "transporte rodoviário": ["transporte de cargas", "transporte rodoviário de cargas"],
  "armazenagem": ["almoxarifado", "guarda de materiais", "guarda de bens", "guarda de documentos", "armazenamento de documentos", "armazenamento de materiais", "armazenamento de mercadorias", "operador logístico"],
  "gestão de estoque": ["controle de estoque", "gestão de almoxarifado", "operação de almoxarifado", "administração de almoxarifado", "gerenciamento de estoque"],
  "movimentação de mercadorias": ["movimentação de cargas", "movimentação de materiais", "carga e descarga"],
  "separação e expedição": ["separação e distribuição", "expedição de materiais"],
  "distribuição": ["distribuição de materiais", "distribuição de medicamentos", "entrega de encomendas", "entrega de materiais"],
  "serviços logísticos": ["operador logístico", "operação logística", "logística integrada", "gestão logística", "logística de distribuição", "logística de armazenagem"],
  // usadas também nos termos excluídos
  "transporte de passageiros": ["transporte de pessoas", "transporte de servidores", "transporte de alunos", "transporte de estudantes", "transporte de pacientes", "transporte de atletas", "transporte de tropa", "fretamento de ônibus"],
};
/** Outros jeitos de a empresa escrever no perfil a mesma oferta. */
export const APELIDOS: Record<string, string[]> = {
  "transporte de cargas": ["fretes", "frete", "transportadora", "transportadora de cargas", "transporte de mercadorias"],
  "armazenagem": ["armazém geral", "armazém", "galpão", "depósito"],
  "gestão de estoque": ["almoxarifado", "gestão de almoxarifado", "controle de estoque"],
  "serviços logísticos": ["logística", "operador logístico", "logística integrada"],
  "distribuição": ["entregas"],
};
