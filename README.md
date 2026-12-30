# LICITA RADAR AI

Monitoramento de licitações públicas brasileiras com dados oficiais e nota de compatibilidade explicada.

## Rodar localmente

Requer Node 22+, PostgreSQL 16, Redis 7 e, para ler editais, `poppler-utils`, `tesseract-ocr` e `tesseract-ocr-por`.

```bash
npm ci
cp .env.example .env        # ajuste senhas e DATABASE_OWNER_URL
createdb licita
npm run db:migrate
npm run db:seed-demo        # conta de demonstração, dados fictícios; imprime a senha
npm run dev:web             # http://localhost:3000 (carregue o .env no shell antes)
npm run dev:worker          # coleta automática
```

### Análise por IA

Defina `IA_API_KEY` (chave da API Claude) no ambiente **do worker**. A web nunca recebe a chave. Sem ela, coleta, nota, leitura, OCR, cláusulas localizadas e comparação de versões funcionam, e a tela informa que a análise está indisponível. `IA_MODELO` e `IA_MAX_CARACTERES` controlam qualidade e custo.

`npm run collect` faz uma passada única de coleta. Atrás de proxy corporativo, use `NODE_USE_ENV_PROXY=1`.

Com Docker: defina `POSTGRES_PASSWORD`, `DB_APP_PASSWORD` e `DB_WORKER_PASSWORD` e rode `docker compose up --build`.

## Testes

| Comando | O que cobre |
|---|---|
| `npm test` | Domínio, clientes das fontes contra servidor simulado, coleta, RLS e autenticação em Postgres real, leitura de PDF, OCR, versões e IA contra servidor simulado |
| `npm run test:live` | Contrato com as APIs reais (precisa de rede) |
| `DEMO_SENHA=... node tests/e2e/fluxo.mjs` | Fluxo no navegador, com web e worker no ar |
| `DEMO_SENHA=... node tests/e2e/inteligencia.mjs` | Inteligência comercial no navegador |
| `DEMO_SENHA=... node tests/e2e/privacidade.mjs` | Exportação e exclusão de conta no navegador |
| `npx tsx scripts/bench.ts` | Desempenho com 100 mil licitações |

`npm test` recria o banco `licita_test`. Nunca aponte `TEST_OWNER_URL` para produção.

## Documentação

- [Arquitetura e banco](docs/arquitetura.md)
- [Fontes oficiais e repositórios analisados](docs/fontes.md)
- [Alertas, e-mail e WhatsApp](docs/notificacoes.md)
- [Planos, assinaturas e administração](docs/comercial.md)
- [Inteligência comercial](docs/inteligencia.md)
- [Publicação, backup e privacidade](docs/publicacao.md)
- [Versão candidata: auditoria, riscos e pendências](docs/release-candidate.md)
- [Validação comercial: IA, e-mail e clientes convidados](docs/validacao.md)
- [Custos e riscos](docs/custos-e-riscos.md)
- [Progresso por fase](docs/progresso.md)
