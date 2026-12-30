/**
 * Expressões que órgãos públicos usam para o mesmo serviço. Chave e valores passam por `termos()`.
 * Só entram equivalências diretas; termos vizinhos (ex.: "transporte" para "logística") geram ruído.
 */
export const EQUIVALENCIAS: Record<string, string[]> = {
  "transporte de cargas": ["transporte de materiais", "transporte logístico", "transporte e logística", "transporte de mercadorias", "transporte de equipamentos", "transporte de mobiliário", "transporte de bens", "transporte de volumes", "transporte de alimentos", "transporte de gêneros", "transporte de documentos", "transporte de contêineres", "transporte e entrega", "coleta e entrega", "transporte de malotes", "coleta de malotes", "distribuição de malotes", "caminhão baú", "moto frete", "motofrete", "motoboy", "frete de cargas", "serviço de mudança", "transporte de móveis", "transporte de medicamentos", "transporte de insumos", "transporte de produtos", "transporte de encomendas", "transporte de livros", "transporte de urnas", "transporte de merenda", "transporte de máquinas", "transporte de máquinas pesadas", "transporte fluvial de veículos", "transporte fluvial de cargas", "transporte marítimo de cargas", "locação de caminhão prancha", "locação de caminhão baú", "caminhão para transporte de cargas", "caminhões para transporte de cargas", "transporte rodoviário", "carga transporte e descarga", "transporte de trator", "transporte de tratores", "transporte de automóveis", "transporte de bagagens", "transporte de containers", "transporte de amostras", "transporte de amostras biológicas", "transporte de material biológico", "transporte de vacinas", "transporte de mudanças", "movimentação de contêineres"],
  "transporte rodoviário": ["transporte de cargas", "transporte rodoviário de cargas"],
  "armazenagem": ["almoxarifado", "guarda de materiais", "guarda de bens", "guarda de documentos", "armazenamento de documentos", "armazenamento de materiais", "armazenamento de mercadorias", "armazenamento e distribuição", "operador logístico"],
  "gestão de estoque": ["controle de estoque", "gestão de almoxarifado", "operação de almoxarifado", "administração de almoxarifado", "gerenciamento de estoque", "almoxarife"],
  "movimentação de mercadorias": ["movimentação de cargas", "movimentação de materiais", "carga e descarga", "mão de obra de carregadores", "apoio operacional de carregadores", "movimentação de contêineres"],
  "separação e expedição": ["separação e distribuição", "expedição de materiais"],
  "distribuição": ["distribuição de materiais", "distribuição de medicamentos", "entrega de encomendas", "entrega de materiais"],
  "serviços logísticos": ["transporte e logística", "logística e transporte", "transporte logístico", "operador logístico", "operação logística", "logística integrada", "gestão logística", "logística de distribuição", "logística de armazenagem", "logística interna", "gestão da logística"],
  // usadas também nos termos excluídos
  "transporte de passageiros": ["transporte de pessoas", "transporte de servidores", "transporte de alunos", "transporte de estudantes", "transporte de pacientes", "transporte de atletas", "transporte de tropa", "fretamento de ônibus"],
};
/** Outros jeitos de a empresa escrever no perfil a mesma oferta. */
export const APELIDOS: Record<string, string[]> = {
  "transporte de cargas": ["fretes", "frete", "transportadora", "transportadora de cargas", "transporte de mercadorias", "transportes", "mudanças", "motoboy", "courier", "fretes e mudanças", "carretos"],
  "armazenagem": ["armazém geral", "armazém", "galpão", "depósito", "armazém logístico", "guarda de volumes"],
  "gestão de estoque": ["almoxarifado", "gestão de almoxarifado", "controle de estoque"],
  "serviços logísticos": ["logística", "logística e transporte", "transporte e logística", "operação logística", "operador logístico", "logística integrada"],
  "distribuição": ["entregas", "entregas rápidas", "entregas expressas", "distribuição de mercadorias"],
};

/** Compra, conserto, obra e gestão de frota citam caminhão, reboque e transporte sem contratar o serviço. */
const SERVICO = String.raw`^(?!(?:\w+ ){0,14}(?:aquisic\w+|compra|manutenc\w+|reforma|construcao|restauracao|seguros? (?:de|total|para|contra)|seguradora|emplacamento|gerenciamento|gestao de frota|abastecimento|vigilancia|limpeza|esterilizacao|lavanderia|eventos?|sonorizacao|palcos?|tendas?|pocos?)\b).*?`;
const CARGA = "obras? de arte|mobiliarios?|mobilia|moveis|mudancas?|bens|cargas?|mercadorias|equipamentos?|maquinas?|maquinarios?|retroescavadeiras?|escavadeiras?|motoniveladoras?|tratores|trator|caminhao|caminhoes|carretas?|containers?|conteiner(?:es)?|materia(?:l|is)|medicamentos|alimentos|generos|documentos|acervos?|insumos|encomendas|cestas|doacoes|volumes|embarcacoes|gas|cilindros|sementes|mudas";
const TRANSPORTE = new RegExp(SERVICO + String.raw`(?:` + [
  String.raw`\b((?:servicos?|execucao|embalagem|coleta|carga|especializad\w+|contratacao|prestacao) (?:(?!locacao|instalacao|montagem)\w+ ){0,4}transportes? (?:(?!vans?|onibus|micro|microonibus|passageir|pessoa|pessoal|servidores|pacientes|alunos|escolar|locacao|instalacao|montagem|agua|terra|areia)\w+ ){0,12}(?:${CARGA}))\b`,
  String.raw`\b(servicos? (?:(?:de|com|em|por|para|caminhao|remocao|transporte|tipo|plataforma|e) ){0,4}(?:guinchos?|guinchamento|reboques?))\b(?! (?:tipo )?munck)`,
  String.raw`\b(guincho (?:para|de) (?:\w+ )?(?:remocao|retirada|transporte|deslocamento)) `,
  String.raw`\b(caminhao (?:\w+ ){0,3}(?:prancha|plataforma|bau))\b(?= (?:\w+ ){0,12}(?:transporte|remocao|frete|mudanca)\b)`,
  String.raw`\b(servicos? (?:de |com |em )?(?:fretes?|transportadora|carretos?))\b`,
  String.raw`\b(agenciamento (?:de |e |\w+ de )?(?:transportes? )?(?:de )?cargas?)\b`,
  String.raw`\b(caminh(?:ao|oes) (?:(?!basculante|cacamba|compactador|pipa|tanque|munck)\w+ ){0,4}motoristas? (?:\w+ ){0,8}(?:transporte|movimentacao|entrega|distribuicao))\b`,
  String.raw`\b(carregadores (?:\w+ ){0,3}(?:mudancas?|cargas?))\b`,
  String.raw`\b(transporte (?:\w+ ){0,20}atendimento d\w+ almoxarifado)\b`,
].join("|") + ")");
/** Jeitos de descrever o serviço que não cabem numa expressão fixa: há palavras no meio ou o bem transportado vem longe. */
export const PADROES_LOGISTICA: Record<string, RegExp> = {
  "transporte de cargas": TRANSPORTE,
  "transporte rodoviário": TRANSPORTE,
  "armazenagem": new RegExp(SERVICO + String.raw`\b(gestao documental (?:\w+ ){0,8}(?:guarda|custodia|armazenamento|armazenagem)|(?:guarda|custodia|armazenamento|armazenagem) (?:(?:fisic\w+|externa|terceirizad\w+|e|de|do|dos|das|gerenciamento|gestao|transporte) ){1,5}(?:documentos|arquivos?|acervos?|caixas|bens|mercadorias|mobiliario|moveis|medicamentos|insumos))\b`),
  "serviços logísticos": new RegExp(SERVICO + String.raw`\b(servicos? (?:\w+ ){0,2}(?:de|em) logistica)\b`),
};

/**
 * A palavra é da logística, o negócio não: nome de departamento, obra no prédio do almoxarifado, equipamento para movimentar carga,
 * viagem e hospedagem, resíduos, transporte de gente e programa de computador.
 */
export const FORA_DA_LOGISTICA = new RegExp([
  /^(\w+ ){0,6}(departamento|secretaria|setor|diretoria|coordenadoria|divisao) d\w (\w+ )?(almoxarifado|transportes?|logistica)\b/,
  /^(?:(?!transporte|armazen|logistic|distribuicao|movimentacao|estoque|entrega)\w+ ){0,14}(reforma|construcao|ampliacao|recuperacao|revitalizacao|adequacao|pintura|projeto executivo) (\w+ ){0,10}(almoxarifados?|depositos?|armazem|armazens|galpao|galpoes|centro logistico|centro de distribuicao)\b/,
  /\b(equipamentos?|carrinhos?|empilhadeiras?|paleteiras?|sacos?|sacolas?|racks?|estantes?|prateleiras?|recipientes?|containers?|reboques?) (para|de|destinad\w+ (a|ao)) (\w+ )?(movimentacao|transporte|armazenagem|armazenamento)\b/,
  /^(\w+ ){0,22}(hospedagem|turis\w+|excurs\w+|passeios?|passagens|agenciamento de viagens|romaria)\b/,
  /^(\w+ ){0,22}(residuos?|entulhos?|chorume|esgoto|lixo|rejeitos|cacambas?|fossas?|dejetos)\b/,
  /\bradioativ\w+/,
  /^(?:(?!gestao|gerenciamento|operacao|administracao|controle|organizacao|transporte|armazen|estoque|almoxarife|movimentacao)\w+ ){0,24}(reparos?|reforma|construcao|ampliacao|manutencao) (?:(?!transporte|armazen|estoque)\w+ ){0,18}almoxarifado\b/,
  /\b(carga e )?descarga de baterias?\b|\bcarregador(es)? (de (bateria|celular|pilha)s?|veicular\w*|e pilhas?|usb|portate\w+)\b/,
  /^(\w+ ){0,6}(cursos?|capacitacao|treinamento)\b/,
  /\b(conducao|deslocamento|translado|traslado) (\w+ ){0,5}(profissionais|pessoas|participantes|integrantes|servidores|pacientes|eleitores|alunos|estudantes|atletas|idosos|passageiros)\b/,
  /\btransporte (\w+ ){0,4}(pessoal|pessoas|passageiros|pacientes?|alunos|estudantes|universitari\w+|atletas|servidores|equipes?|tropas?|cadaver\w*|corpos|animais)\b(?!.*\b(cargas?|materiais|mercadorias|documentos|encomendas|bens|equipamentos|alimentos|generos|cestas|logistic\w+)\b)/,
  // vans e ônibus levam gente, a menos que o objeto fale de carga
  /^(?!.*\b(cargas?|materia(l|is)|mercadorias|documentos|encomendas|bens|equipamentos|alimentos|generos|cestas|mudancas?|bagagens|mobiliarios?)\b).*\btransportes? (\w+ ){0,25}(vans?|onibus|micro ?onibus)\b/,
  // guarda e armazenamento de arquivo digital
  /^(?!.*\b(guarda|custodia|armazenamento) (fisic\w+|externa)\b).*\b(armazenamento (digital|eletronico|em nuvem|de dados|de imagens)|sem papel|plataforma sei|nato digita\w+)\b/,
  /\b(destinacao|disposicao) (\w+ ){0,2}final\b|\b(transporte recreativo|trenzinho)\b|\bpocos (profundos|tubulares|artesianos)\b/,
  /^(\w+ ){0,12}(podas?|rocagem|rocada|capina|terraplenagem|terraplanagem)\b/,
  /\b(carros?|caminhao|caminhoes) (tanque )?(\w+ )?pipas?\b/,
  /\bmudanca d\w+ (categoria|regime|nivel|layout|carteira)\b|\bmonitoramento termico\b|\bdecoracao (natalina|de natal)\b|^pesquisa gerada\b/,
  /^(?:(?!gestao|gerenciamento|operacao|administracao|controle|organizacao|logistic|transporte|armazen|estoque|almoxarife|movimentacao)\w+ ){0,14}(para o|no|ao|pelo) almoxarifado\b(?! virtual)/,
  /^(?:(?!almoxarifado|transporte|armazen|logistic|estoque|distribuicao)\w+ ){0,14}(software|programa de computador|sistema (\w+ ){0,3}(gestao|informatizado|web|integrado)|(manutencao|licenca|locacao) (\w+ ){0,4}sistemas?)\b/,
].map((r) => r.source).join("|"));
