# Custos estimados

Estimativas para planejamento. Preços de hospedagem são ordem de grandeza e **precisam ser confirmados com o fornecedor**; preços da API Claude conforme referência de dezembro/2026.

| Item | Validação | ~100 clientes |
|---|---|---|
| Web + worker | US$ 10–25 | US$ 40–80 |
| Postgres gerenciado com backup | US$ 25 | US$ 50–120 |
| Redis | US$ 0–10 | US$ 10–30 |
| E-mail | US$ 0 | US$ 20 |
| **Infraestrutura por mês** | **US$ 35–60** | **US$ 120–250** |

WhatsApp é cobrado por mensagem entregue. Fontes de terceiros que citam a tabela da Meta de 1º/10/2026 indicam, para o Brasil, R$ 0,035 em utilidade e autenticação e R$ 0,32 em marketing (não conferido na tabela oficial). Com o teto padrão de 5 por dia e 22 dias úteis, o máximo por pessoa seria cerca de R$ 4 por mês em utilidade ou R$ 35 em marketing. A categoria é decidida pela Meta ao aprovar o modelo, então confirme antes de definir o preço do plano.

## Análise de edital por IA

Tamanho medido em duas licitações reais; tokens **estimados** em 3 caracteres por token, com 10 mil tokens de saída. O consumo exato só será conhecido na primeira chamada real, que fica gravada em `opportunity_analyses`.

| Licitação | Páginas | Caracteres | Opus 5.6 (US$ 4 / 20 por milhão) | Sonnet 5.6 (US$ 2 / 10) |
|---|---|---|---|---|
| USP, transporte de móveis | 66 | 148 mil | US$ 0,40 | US$ 0,20 |
| Pirajuí, almoxarifado | 194 | 401 mil | US$ 0,74 | US$ 0,37 |

O teto de 600 mil caracteres limita cada análise a cerca de US$ 1 no Opus.

**Efeito no preço dos planos:** com Opus e editais longos, um cliente que use toda a cota custa até cerca de US$ 22 por mês no Pro (30 análises) e US$ 110 no Premium (150). O reaproveitamento entre clientes reduz isso. As cotas são hipótese e ficam na tabela `plans`.

Download, OCR e busca de cláusulas não têm custo por uso. OCR leva menos de 1 s por página. Reserve disco para os originais: as duas licitações ocupam 5 MB.

Contratos do país ocupam cerca de 1 a 1,4 KB cada, com índices. A 9 mil por dia útil, um ano fica perto de 3 GB: cabe no Postgres da estimativa, mas confira o disco incluído no plano contratado.

# Riscos

| Risco | Mitigação |
|---|---|
| PNCP lento ou fora do ar | Repetição com recuo, retomada por página, tela de saúde da coleta |
| Mudança de formato das APIs | Validação de cada registro; página ilegível interrompe e registra falha; `npm run test:live` |
| Falso positivo por palavra ambígua | Termos excluídos, palavras genéricas valem metade, justificativa visível |
| IA inventar exigência ou obedecer a texto do edital | Citação obrigatória conferida contra o documento; sem ferramentas; conteúdo tratado como não confiável |
| Vazamento entre clientes | RLS testado, papéis mínimos |
| Recálculo de notas com muitos clientes | Hoje cerca de 8 s por cliente com 75 mil abertas; antes de ~100 clientes, pré-filtrar por texto e UF |
| LGPD | Consentimento registrado e auditoria; exportação e exclusão de conta pela própria pessoa. Falta revisão jurídica da política e escrever os termos de uso |
| Perda do servidor | Backup diário com restauração testada; **o envio da cópia para fora do servidor depende de quem opera** |
