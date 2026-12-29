# Fontes oficiais

| Fonte | Endpoint | Uso |
|---|---|---|
| PNCP | `/api/consulta/v1/contratacoes/proposta` | Carga inicial das abertas |
| PNCP | `/api/consulta/v1/contratacoes/atualizacao` | Incremental: novas, retificadas, suspensas |
| PNCP | `/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{seq}/arquivos` e `/itens` | Documentos e itens das compatíveis |
| Compras.gov.br | `/modulo-contratacoes/1_consultarContratacoes_PNCP_14133` | Complemento federal |
| PNCP | `/api/consulta/v1/contratos` e `/contratos/atualizacao` | Contratos, fornecedores, valores e vigência |
| PNCP | `.../compras/{ano}/{seq}/itens/{n}/resultados` | Vencedor e preço unitário homologado |
| Portal da Transparência | não integrado | Exige chave gratuita e cobre só o governo federal; o PNCP já atende a inteligência comercial |

Somente leitura. **A situação da verificação com chamadas reais está em [progresso.md](progresso.md).**

Particularidades tratadas: consulta nacional de abertas com erro 500 em pregão e dispensa (dividida por estado); datas sem fuso (horário de Brasília); valor zero lido como não informado; códigos de modalidade diferentes entre as fontes; lentidão e erros 5xx; registros ilegíveis contados e registrados, nunca descartados em silêncio.

Limitação: as fontes não informam CNAE por licitação, então não há filtro por CNAE.

# Repositórios analisados (29/12/2026)

| | cYoren/licitacoes-mcp | heitorrapcinski/GovBR-Claude-Plugin |
|---|---|---|
| Revisão | `67c9724` | `d67a1aa` |
| Licença | **Contraditória:** Apache-2.0 em `LICENSE`, MIT em `pyproject.toml` | MIT só em `package.json`; sem arquivo de licença |
| Dependências | `mcp`, `httpx` | `@modelcontextprotocol/sdk`, `axios` |
| Segurança (leitura do código principal) | Restringe hosts, limita resposta, não segue redirecionamento externo | Sem execução de comandos em tempo de uso; usa `execFileSync` só no empacotamento |
| Aproveitado | Conhecimento sobre endpoints | Conhecimento sobre endpoints e códigos |

**Nenhum código foi copiado e nenhum dos dois é dependência.** Os clientes são próprios.
