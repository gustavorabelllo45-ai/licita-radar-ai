# Progresso

Atualizado em 29/12/2026.

| Fase | Situação |
|---|---|
| 1. Fundamentação | Concluída |
| 2. Radar funcional | Concluída, com as limitações abaixo |
| 3. Inteligência | Perfil, nota, leitura, OCR e versões prontos. Análise por IA implementada, **ainda não testada com o modelo real** (falta a chave) |
| 5. Comercialização | CRM, equipe com convites, planos, limites, assinaturas, administração e métricas de uso prontos. Cobrança só preparada, por decisão do projeto |
| 4. Automação | Alertas, preferências, e-mail, WhatsApp, consentimento e recuperação de senha prontos. **Nenhuma mensagem saiu por provedor real** (faltam SMTP e conta da Meta) |
| Inteligência comercial | Mercado, fornecedores, contratos a vencer, preços homologados, comparação na licitação e planilhas prontos. **Histórico ainda curto:** a carga de 12 meses leva mais de um dia |
| Preparo para publicar | Exportação e exclusão de conta, política de privacidade (rascunho), HTTPS, `www`, devoluções de e-mail, backup e restauração prontos. Versão candidata 1.0.0-rc.1 em [release-candidate.md](release-candidate.md). **Ainda não publicado** |

## Verificado com as APIs reais

- `npm run test:live`: 6 de 6 (contratos e resultados por item; PNCP proposta, publicação, atualização, documentos e itens; Compras.gov.br).
- Coleta gravada, São Paulo: 2.393 pregões e 447 concorrências abertas no PNCP, sem registro inválido. A coleta de atualizações de pregão foi interrompida manualmente após 1.100 registros e a de dispensa não rodou; o cursor retoma da mesma página.
- Compras.gov.br, São Paulo: 221 registros, dos quais 220 se uniram a licitações já coletadas no PNCP. Nenhuma duplicata e nenhum aviso falso de mudança.
- Documentos e itens obtidos para as licitações compatíveis.
- Três documentos reais baixados e lidos pelo worker: 194 e 61 páginas com texto e 5 páginas digitalizadas, lidas por OCR.

## Verificado localmente

- `npm test`: 182 de 182. Navegador: `tests/e2e/fluxo.mjs` 14 de 14, `tests/e2e/alertas.mjs` 8 de 8, `tests/e2e/comercial.mjs` 11 de 11, `tests/e2e/inteligencia.mjs` 9 de 9 e `tests/e2e/privacidade.mjs` 9 de 9.
- `tests/e2e/seguranca.mjs` 13 de 13 e `tests/e2e/dominio.sh` 7 de 7.
- Limites de usuários e de cartões testados com pedidos simultâneos; administração recusada pelo banco a quem não é administrador.
- Alertas de ponta a ponta com servidor SMTP e API da Meta **locais**: confirmação de e-mail, código do WhatsApp, webhook assinado, SAIR, cancelamento com um clique, e-mail devolvido e troca de senha. A assinatura do Resend confere com o vetor público do padrão Svix.
- `www` redireciona para o domínio principal, testado no Caddy com certificado local.
- Alertas de prazo gerados sobre licitações **reais** de São Paulo (26 e 11 em duas contas de teste) e entregues na caixa de correio local. Também surgiram, com dados reais, 5 alertas de nova oportunidade e 1 de valor alterado; alerta de suspensão só foi visto em teste.
- Primeiras mudanças reais detectadas no PNCP (29/12/2026, pregões de SP): 5 suspensões, 1 revogação, 1 retomada, 5 de prazo e 7 de valor. Uma suspensão e a revogação foram conferidas na fonte.
- Pedido de análise pela tela, fila, worker e resultado, com editais reais e um servidor de IA **simulado**: a citação verdadeira apontou a página certa e a inventada foi descartada. Os resultados simulados foram apagados.
- Imagens Docker construídas e `docker compose` no ar (migração, web, worker, Postgres, Redis). O build usou uma variante temporária do Dockerfile com o certificado do proxy do ambiente de desenvolvimento.
- Backup do banco local, restauração em banco temporário e em um servidor Postgres novo e vazio; cópia corrompida é recusada. Também dentro do container de backup.
- Aplicação atrás do Caddy com HTTPS local: redirecionamento e cabeçalhos de segurança. Certificado público só com domínio real.

## Problemas que só os dados reais mostraram

| Problema | Correção |
|---|---|
| A consulta nacional de abertas devolve erro 500 em pregão e dispensa | Carga inicial dividida por estado |
| Cada ciclo relia a véspera inteira (o país gera cerca de 7 mil atualizações por dia) | A véspera é relida uma vez por dia; ciclo padrão de hora em hora |
| A nota tratava termo amplo e atividade acessória como o objeto principal | Leitura por núcleo do objeto, equivalências e teto de 59 para indício; objetos reais viraram testes |
| Credenciamento repete o mesmo preço para vários vencedores e distorcia a mediana | O preço conta uma vez por item |
| 73 razões sociais de microempreendedores, em cerca de 7 mil contratos, traziam o CPF | CPF removido antes de gravar |
| A seção de semelhantes ignorava equivalências que a nota reconhecia | As duas usam o mesmo reconhecimento |

## Ainda não verificado

- **Qualidade da análise por IA.** Nenhuma chamada ao modelo real foi feita. Antes de vender, comparar o resultado com a leitura humana de 10 a 20 editais e então escolher o modelo.
- **Entrega real de e-mail e WhatsApp, e avisos reais de devolução do Resend.** O formato segue a documentação da Meta, mas parte dela não pôde ser aberta neste ambiente; conferir no primeiro envio.
- Troca real de arquivo de edital: coberta por teste, ainda não observada na fonte.
- Carga nacional completa. Só São Paulo foi coletado; estimativa de várias horas na primeira carga, pelo tempo de resposta do PNCP (cerca de 8 s por página de 50).
- Coleta de dentro dos containers: o ambiente de desenvolvimento não dá saída de rede a eles.

## Limitações conhecidas

- A lista de documentos citados no edital cobre 11 tipos comuns, por busca de termos. Pode haver outras exigências.
- Não lê RAR, 7z nem DOC/XLS antigos; a tela avisa. OCR limitado a 80 páginas por documento.
- Detectar troca de arquivo exige baixar de novo, uma vez por dia, cada documento das licitações compatíveis.
- O critério de serviços lê o texto do objeto, não o edital. Objetos vagos ou com vocabulário fora das equivalências podem ser subavaliados (ex.: "transporte e guarda de fitas de backup"). Palavras-chave no perfil contornam.
- As equivalências cobrem só logística. Outros segmentos dependem das palavras-chave.
- Quem confirma o e-mail ou o WhatsApp recebe só alertas criados a partir dali.
- A varredura percorre as pessoas uma a uma a cada 5 minutos. Serve para centenas de clientes; medir antes de milhares.
- Sem filtro por CNAE: as fontes não informam CNAE por licitação.
