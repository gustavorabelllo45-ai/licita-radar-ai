/**
 * Expressões que órgãos públicos usam para o mesmo serviço. Chave e valores passam por `termos()`.
 * Só entram equivalências diretas; termos vizinhos (ex.: "transporte" para "logística") geram ruído.
 */
export const EQUIVALENCIAS: Record<string, string[]> = {
  "transporte de cargas": ["transporte de materiais", "transporte de mercadorias", "transporte de equipamentos", "transporte de mobiliário", "transporte de bens", "transporte de volumes", "frete de cargas", "serviço de mudança"],
  "transporte rodoviário": ["transporte de cargas", "transporte rodoviário de cargas"],
  "armazenagem": ["almoxarifado", "guarda de materiais", "guarda de bens", "armazenamento de materiais", "armazenamento de mercadorias", "operador logístico"],
  "gestão de estoque": ["controle de estoque", "gestão de almoxarifado", "operação de almoxarifado", "administração de almoxarifado", "gerenciamento de estoque"],
  "movimentação de mercadorias": ["movimentação de cargas", "movimentação de materiais", "carga e descarga"],
  "separação e expedição": ["separação e distribuição", "expedição de materiais"],
  "distribuição": ["distribuição de materiais", "distribuição de medicamentos", "entrega de encomendas", "entrega de materiais"],
  "serviços logísticos": ["operador logístico", "operação logística", "logística integrada", "gestão logística", "logística de distribuição", "logística de armazenagem"],
};
