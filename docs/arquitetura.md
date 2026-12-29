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
| `apps/worker` | Agendamento, coleta retomável, recálculo |
| `apps/web` | Next.js: páginas e API REST |

## Decisões

1. **Licitações compartilhadas, clientes isolados.** Cada licitação é coletada uma vez para todos. O custo de coleta não cresce com o número de clientes.
2. **Autenticação própria em Postgres, compatível com Supabase.** O Supabase entra como Postgres gerenciado. O tenant vem de `app.tenant_id`, fixado por transação. Evita depender de um fornecedor e permite testar o isolamento localmente. Falta: recuperação de senha e verificação de e-mail (Fase 4, dependem de envio de e-mail).
3. **Três papéis no banco.** Dono (só migração), `licita_app` (sempre sob RLS, sem acesso a senhas ou sessões) e `licita_worker` (sem acesso a usuários).
4. **Demo separado de real no banco.** Uma política RLS e uma restrição `CHECK` impedem a mistura.
5. **Python só na Fase 3**, para PDF e OCR. **n8n** e **MCP** não são necessários ao funcionamento; o MCP pode ser acrescentado sobre a API.

## Banco

- **Públicas:** `opportunities`, `opportunity_sources` (conteúdo original e datas de coleta), `opportunity_changes`, `opportunity_documents`, `opportunity_items`, `collection_runs`, `collection_cursors`.
- **Do cliente (RLS):** `tenants`, `memberships`, `company_profiles`, `opportunity_matches`, `audit_logs`. `users` e `sessions` só são acessíveis por funções específicas.
- **Previstas:** Fase 3: `document_versions`, `document_analyses`. Fase 4: `notification_preferences`, `notifications`, `consents`. Fase 5: `crm_cards`, `crm_comments`, `crm_tasks`, `usage_counters`, `subscriptions`.

## Coleta

A primeira execução busca tudo que está aberto. Depois, só o que foi atualizado. A carga inicial é dividida por estado, porque a consulta nacional de abertas devolve erro 500 em pregão e dispensa. A primeira janela de cada dia repete a véspera; as demais, só o dia corrente. A gravação é idempotente e uma falha retoma da mesma página. Licitações iguais nas duas fontes se unem pelo número de controle do PNCP. O PNCP prevalece; o Compras.gov.br completa campos vazios.

## Nota de compatibilidade

Os pesos são os do briefing (30/15/15/20/10/10). Critério sem dados vale metade e reduz a confiança. Limites: 39 se o objeto não corresponde, o prazo encerrou ou a licitação não está vigente; 79 se menos de 60% do peso pôde ser avaliado. O CNAE não pontua.

O objeto é lido em três níveis: núcleo (o que se contrata) vale cheio; atividade acessória vale metade; menção só na informação complementar vale 30%. Em compras de bens, serviços citados não contam. Termos amplos ("distribuição", "logística") valem metade. Relação que é só indício limita a nota a 59. As equivalências do setor ("almoxarifado" para gestão de estoque) ficam em `packages/core/src/equivalencias.ts`.

 O critério técnico fica sem informação até a leitura do edital (Fase 3).
