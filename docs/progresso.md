# Progresso

Atualizado em 29/12/2026.

| Fase | Situação |
|---|---|
| 1. Fundamentação | Concluída |
| 2. Radar funcional | Concluída, com as limitações abaixo |
| 3. Inteligência | Parcial: perfil e nota prontos; leitura de editais por IA não iniciada |
| 4. Automação | Parcial: coleta contínua e detecção de mudanças prontas; WhatsApp, e-mail e alertas não iniciados |
| 5. Comercialização | Parcial: isolamento por empresa pronto; limites de plano, CRM, administração e cobrança não iniciados |

## Verificado com as APIs reais

- `npm run test:live`: 5 de 5 (PNCP proposta, publicação, atualização, documentos e itens; Compras.gov.br).
- Coleta gravada, São Paulo: 2.393 pregões e 447 concorrências abertas no PNCP, sem registro inválido. A coleta de atualizações de pregão foi interrompida manualmente após 1.100 registros e a de dispensa não rodou; o cursor retoma da mesma página.
- Compras.gov.br, São Paulo: 221 registros, dos quais 220 se uniram a licitações já coletadas no PNCP. Nenhuma duplicata e nenhum aviso falso de mudança.
- Documentos e itens obtidos para as licitações compatíveis.

## Verificado localmente

- `npm test`: 60 de 60. Navegador (`tests/e2e/fluxo.mjs`): 11 de 11.
- Imagens Docker construídas e `docker compose` no ar (migração, web, worker, Postgres, Redis). O build usou uma variante temporária do Dockerfile com o certificado do proxy do ambiente de desenvolvimento.

## Problemas que só os dados reais mostraram

| Problema | Correção |
|---|---|
| A consulta nacional de abertas devolve erro 500 em pregão e dispensa | Carga inicial dividida por estado |
| Cada ciclo relia a véspera inteira (o país gera cerca de 7 mil atualizações por dia) | A véspera é relida uma vez por dia; ciclo padrão de hora em hora |
| A nota tratava termo amplo e atividade acessória como o objeto principal | Leitura por núcleo do objeto, equivalências e teto de 59 para indício; objetos reais viraram testes |

## Ainda não verificado

- Carga nacional completa. Só São Paulo foi coletado; estimativa de várias horas na primeira carga, pelo tempo de resposta do PNCP (cerca de 8 s por página de 50).
- Mudança real detectada (retificação ou suspensão): coberta por teste automatizado, ainda não observada na fonte.
- Coleta de dentro dos containers: o ambiente de desenvolvimento não dá saída de rede a eles.

## Limitações conhecidas

- A nota lê o texto do objeto, não o edital. Objetos vagos ou com vocabulário fora das equivalências podem ser subavaliados (ex.: "transporte e guarda de fitas de backup"). Palavras-chave no perfil contornam.
- As equivalências cobrem só logística. Outros segmentos dependem das palavras-chave até a Fase 3.
- Sem recuperação de senha, verificação de e-mail e convite de usuários.
- Sem filtro por CNAE: as fontes não informam CNAE por licitação.
