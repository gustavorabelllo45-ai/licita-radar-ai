# Matriz de qualidade (30/12/2026)

Painel: [matriz-qualidade.html](matriz-qualidade.html). Refazer: `npm run validar:matriz` (sem IA e sem rede). Regras avaliadas: commit `4c2ab12`, sem ajuste durante a medição.

| Item | Resultado | Margem de 95% |
|---|---|---|
| 1. Precisão do score (nota 60 ou mais) | 90% (83/92); logística 38% (3/8) | 82–95% |
| 2. Falsos positivos | 7% (6/92); 4 dos 6 em logística | 3–14% |
| 3. Relevantes não identificadas (nota abaixo de 40) | 67%, estimativa; de 48% a 77% por segmento, logística inconclusiva | por segmento no painel |
| 4. Documentos obrigatórios | encontrou 93% (101/109); 96% dos apontados corretos (101/105) | 86–96%; 91–99% |
| 5. Habilitação, contratação e pagamento | não separa; 84% dos trechos (88/105) são da habilitação | 76–90% |
| 6. Prazos | sessão pelo PNCP 15/15; pagamento 15/16; vigência 13/15 | 80–100%; 72–99%; 62–96% |
| 7. Fundamentação | trecho consta na página: 512/512; comprova a exigência: 88/105 | 99–100%; 76–90% |

## Amostra

- **Score:** 3.783 licitações publicadas em 12/08, 03/09, 24/09, 14/10 e 05/11/2026, fora das já coletadas ou usadas em ajustes. 430 rotuladas: 240 ao acaso e o restante sorteado por segmento, entre apontadas e não apontadas. Oito perfis fictícios escritos antes do sorteio.
- **Editais:** 16 inéditos, dois por segmento. Os textos ficam em `data/validacao/` (fora do Git); sem eles, só o score é recalculado.
- O gabarito foi fechado antes de rodar o leitor e tem hash conferido em teste. A fase de cada trecho foi conferida depois.

A precisão e os falsos positivos gerais somam as recomendadas rotuladas, sem peso por segmento. A perda pesa cada estrato pelo tamanho na população. "Parcial" não conta como certa nem como falsa.

## Limites

- Análise por IA não medida.
- Um só rotulador (Claude): leu o objeto nas licitações e usou busca por termos nos editais.
- Perfis curtos: palavras-chave do cliente reduzem a perda.
- Dois editais por segmento não permitem comparar segmentos na leitura de documentos.
- A lista cobre 11 tipos de documento; exigências fora dela não entram na conta.

Esta amostra é só para avaliação. Se uma regra for ajustada olhando para ela, a próxima medição exige outra amostra. O resultado depende das regras de `4c2ab12`: após mudá-las, recalcule também os estratos.

# Comparação depois das correções (30/12/2026)

Painel: [comparacao-vocabulario.html](comparacao-vocabulario.html). Refazer: `npm run validar:comparar` (sem IA e sem rede). Antes: regras de `4c2ab12`. Depois: regras de `9bff057`, congeladas antes do sorteio.

| Item | Antes | Depois |
|---|---|---|
| Licitações do ramo sem recomendação (nota abaixo de 60) | 75% | 22% |
| Recomendações certas | 91% | 83% |
| Recomendações falsas | 6% | 5% |
| Trecho da lista de habilitação é mesmo da habilitação | 80% (73/91) | 98% (89/91) |
| Fase certa em pagamento | não informada | 30/33 |
| Fase certa em contratação | não informada | 4/12 |

- **Amostra do score:** 1.658 licitações inéditas de 20/08, 10/09, 06/10, 27/10 e 18/11/2026. 375 rotuladas sem ver a nota. As taxas pesam cada estrato pelo tamanho na população; as margens por ramo estão no painel.
- **Amostra das fases:** 16 editais inéditos, 13 com algum documento encontrado. 136 trechos lidos.
- A perda aqui usa o corte de 60; a da primeira matriz usa o de 40. Os dois números não se comparam diretamente.
- Depois da medição entraram só os sinônimos de logística (`APELIDOS`). Eles não mudam os números acima, mas a parte "com outras palavras" do painel deixou de ser independente para logística.
- Logística teve 3 licitações do ramo na amostra: sem conclusão.
- Um só rotulador (Claude).
