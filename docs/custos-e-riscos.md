# Custos estimados

Estimativas para planejamento. Preços de hospedagem são ordem de grandeza e **precisam ser confirmados com o fornecedor**; preços da API Claude conforme referência de dezembro/2026.

| Item | Validação | ~100 clientes |
|---|---|---|
| Web + worker | US$ 10–25 | US$ 40–80 |
| Postgres gerenciado com backup | US$ 25 | US$ 50–120 |
| Redis | US$ 0–10 | US$ 10–30 |
| E-mail | US$ 0 | US$ 20 |
| **Infraestrutura por mês** | **US$ 35–60** | **US$ 120–250** |

WhatsApp é cobrado por mensagem pela Meta; consultar a tabela vigente antes de definir o preço do plano.

## Análise de edital por IA (Fase 3)

Premissa: 60 mil tokens de entrada e 5 mil de saída por edital. A medir com editais reais.

| Modelo | Por edital | Em lote (50%) | 1.000 editais em lote |
|---|---|---|---|
| Claude Opus 5.6 (US$ 4 / 20 por milhão) | US$ 0,34 | US$ 0,17 | US$ 170 |
| Claude Sonnet 5.6 (US$ 2 / 10) | US$ 0,17 | US$ 0,085 | US$ 85 |
| Claude Haiku 5.5 (US$ 0,10 / 0,50 até 100 mil tokens) | US$ 0,0085 | US$ 0,004 | US$ 4 |

A análise do edital é igual para todos os clientes: será feita uma vez e reaproveitada, só para licitações com nota suficiente. O modelo será escolhido por teste de qualidade com editais reais.

# Riscos

| Risco | Mitigação |
|---|---|
| PNCP lento ou fora do ar | Repetição com recuo, retomada por página, tela de saúde da coleta |
| Mudança de formato das APIs | Validação de cada registro; página ilegível interrompe e registra falha; `npm run test:live` |
| Falso positivo por palavra ambígua | Termos excluídos, palavras genéricas valem metade, justificativa visível |
| IA inventar exigência ou obedecer a texto do edital | Citação obrigatória conferida contra o documento; sem ferramentas; conteúdo tratado como não confiável |
| Vazamento entre clientes | RLS testado, papéis mínimos |
| Recálculo de notas com muitos clientes | Hoje cerca de 8 s por cliente com 75 mil abertas; antes de ~100 clientes, pré-filtrar por texto e UF |
| LGPD | Consentimento registrado e auditoria; faltam política de privacidade, exportação e exclusão de conta |
