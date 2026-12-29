# Arquitetura

```mermaid
flowchart LR
  PNCP[API PNCP] --> W
  CG[API Compras.gov.br] --> W
  W[worker: coleta, dedup, nota] --> DB[(PostgreSQL + RLS)]
  R[(Redis / BullMQ)] <--> W
  WEB[web: interface e API /api/v1] --> DB
  WEB --> R
  U[Usuário] --> WEB
```

| Pasta | Responsabilidade |
|---|---|
| `packages/core` | Regras puras: perfil, nota, detecção de mudanças, filtros |
| `packages/sources` | Clientes HTTP próprios das fontes e normalização |
| `packages/db` | Migrações, RLS, gravação e consultas |
| `packages/docs` | Extração de texto por página, OCR, comparação de versões, cláusulas por busca |
| `packages/ai` | Chamada à API Claude e verificação das citações |
| `apps/worker` | Agendamento, coleta retomável, recálculo |
| `apps/web` | Next.js: páginas e API REST |

## Decisões

1. **Licitações compartilhadas, clientes isolados.** Cada licitação é coletada uma vez para todos. O custo de coleta não cresce com o número de clientes.
2. **Autenticação própria em Postgres, compatível com Supabase.** O Supabase entra como Postgres gerenciado. O tenant vem de `app.tenant_id`, fixado por transação. Evita depender de um fornecedor e permite testar o isolamento localmente. Recuperação de senha e confirmação de e-mail usam token de uso único, guardado só em hash.
3. **Três papéis no banco.** Dono (só migração), `licita_app` (sempre sob RLS, sem acesso a senhas ou sessões) e `licita_worker` (sem acesso a usuários).
4. **Demo separado de real no banco.** Uma política RLS e uma restrição `CHECK` impedem a mistura.
5. **PDF e OCR sem serviço Python.** Poppler e Tesseract são chamados pelo worker como processos isolados, com tempo limite e sem acesso às credenciais. **n8n** e **MCP** não são necessários ao funcionamento; o MCP pode ser acrescentado sobre a API.

## Banco

- **Públicas:** `opportunities`, `opportunity_sources` (conteúdo original e datas de coleta), `opportunity_changes`, `opportunity_documents`, `opportunity_items`, `collection_runs`, `collection_cursors`.
- **Do cliente (RLS):** `tenants`, `memberships`, `company_profiles`, `opportunity_matches`, `audit_logs`. `users` e `sessions` só são acessíveis por funções específicas.
- **Da pessoa (RLS por empresa e usuário):** `notifications`, `notification_preferences`, `deliveries`, `user_whatsapp`. `consents`, `auth_tokens`, `email_events` e `email_blocks` só por funções.
- **Comercial (RLS por empresa):** `subscriptions`, `plan_requests`, `invites`, `crm_cards`, `crm_comments`, `crm_tasks`, `crm_activities`. A função da pessoa também é conferida no banco: leitor não grava. `daily_access` só por funções.

## Coleta

A primeira execução busca tudo que está aberto. Depois, só o que foi atualizado. A carga inicial é dividida por estado, porque a consulta nacional de abertas devolve erro 500 em pregão e dispensa. A primeira janela de cada dia repete a véspera; as demais, só o dia corrente. A gravação é idempotente e uma falha retoma da mesma página. Licitações iguais nas duas fontes se unem pelo número de controle do PNCP. O PNCP prevalece; o Compras.gov.br completa campos vazios.

## Nota de compatibilidade

Os pesos são os do briefing (30/15/15/20/10/10). Critério sem dados vale metade e reduz a confiança. Limites: 39 se o objeto não corresponde, o prazo encerrou ou a licitação não está vigente; 79 se menos de 60% do peso pôde ser avaliado. O CNAE não pontua.

O objeto é lido em três níveis: núcleo (o que se contrata) vale cheio; atividade acessória vale metade; menção só na informação complementar vale 30%. Em compras de bens, serviços citados não contam. Termos amplos ("distribuição", "logística") valem metade. Relação que é só indício limita a nota a 59. As equivalências do setor ("almoxarifado" para gestão de estoque) ficam em `packages/core/src/equivalencias.ts`.

O critério técnico compara os documentos de habilitação localizados no edital com os cadastrados no perfil. Sem edital lido ou sem cadastro, fica sem informação.

## Leitura de editais

1. O worker baixa os documentos das licitações com nota 60 ou mais, ou pedidas por um cliente. Só do host do PNCP, sem seguir redirecionamento e com limite de tamanho.
2. O original é guardado pelo hash do conteúdo. Conteúdo diferente gera nova versão, comparação de trechos e registro no histórico. Se o órgão publica a retificação como arquivo novo, ela é comparada com o documento do mesmo tipo mais parecido.
3. O texto é extraído por página (PDF, DOCX, XLSX, ODT, ZIP). Página sem texto passa por OCR. O que não foi lido vira aviso na tela.
4. Uma busca por termos localiza cláusulas e documentos de habilitação, sem IA e sem custo por uso.

Tabelas: `document_versions`, `document_pages` (só o worker lê), `opportunity_analyses`, `analysis_requests` (do cliente, sob RLS).

## LICITA AI

- **Uma análise por conjunto de documentos**, reaproveitada por todas as empresas. Cada empresa só vê o que pediu, dentro da cota do plano, conferida no banco com a empresa travada.
- **Citação conferida em código.** Cada afirmação traz página e trecho literal. Se o trecho não existe no documento, a afirmação é descartada. Número fora do trecho citado gera aviso. Campo sem prova aparece como NÃO IDENTIFICADO NO DOCUMENTO. Isso prova que o trecho existe, não que a interpretação está certa.
- **Edital não é confiável.** Entra entre marcadores aleatórios, o modelo não tem ferramentas e a resposta só pode ter o formato previsto.
- **Falha** definitiva avisa o cliente e devolve a cota. Consumo e custo ficam registrados e não são visíveis à web.
