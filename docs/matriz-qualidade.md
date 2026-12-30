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

Painel: [comparacao-vocabulario.html](comparacao-vocabulario.html). Refazer: `npm run validar:comparar` no commit `9bff057` (sem IA e sem rede); com regras posteriores os números mudam e os estratos deixam de valer. Antes: regras de `4c2ab12`. Depois: regras de `9bff057`, congeladas antes do sorteio.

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

# Confirmação em logística, limpeza, tecnologia e contratação (30/12/2026)

Painel: [confirmacao-ramos.html](confirmacao-ramos.html). Refazer: `npm run validar:confirmar` (usa as notas gravadas; sem IA e sem rede). Antes: regras de `8b487e0`. Depois: regras de `74f2f6b`.

| Item | Antes | Depois | Margem de 95% (depois) |
|---|---|---|---|
| Tecnologia: do ramo sem recomendação | 29% | 15% | 9–23% |
| Tecnologia: recomendações falsas | 7% | 6% | 2–13% |
| Limpeza: recomendações falsas | 16% | 6% | 1–15% |
| Limpeza: do ramo sem recomendação | 20% | 17% | 6–29% |
| Limpeza, outras palavras: recomendações falsas | 52% | 37% | 28–45% |
| Logística: recomendações falsas | 47% | 29% | 13–51% |
| Logística: do ramo sem recomendação | 62% | 56% | 27–76% |
| Logística, outras palavras: do ramo sem recomendação | 62% | 56% | 27–76% |
| Fase certa na lista de contratação | 11/26 | 10/19 | 32–73% |

- **Amostra:** 5.809 licitações de 14/07, 11/08, 08/09, 06/10, 17/11 e 15/12/2026; 811 rotuladas sem ver a nota. Fases: 37 editais sorteados.
- **Logística:** 280 licitações lidas, 12 do ramo. A queda na perda não é conclusiva.
- **Sem pista:** 4.206 licitações não têm nenhuma palavra ligada aos três ramos. 90 foram lidas ao acaso e nenhuma era do ramo; a perda não inclui o que possa haver ali.
- **Percurso:** duas versões anteriores (`9a5326f` e `cb005ea`) foram medidas em outras amostras e melhoraram menos que o esperado. Os erros vistos nelas serviram para ajustar `74f2f6b`. A amostra desta seção foi coletada depois e não serviu para ajuste.
- Medição intermediária de `cb005ea`, com 6.315 licitações: tecnologia perdeu 9%; limpeza perdeu 30% e teve 17% de falsas; logística perdeu 45% e teve 40% de falsas; contratação 5/10.
- Nos outros cinco ramos nenhuma recomendação mudou de lado nesta coleta.
- Um só rotulador (Claude). Os números de "antes" diferem dos da seção anterior porque a amostra é outra.

# Logística e lista de contratação (30/12/2026)

Painel: [logistica.html](logistica.html). Refazer: `npm run validar:logistica` (usa as notas gravadas; sem IA e sem rede). Antes: regras de `74f2f6b`. Depois: regras de `eae35c8`, congeladas antes da coleta.

| Item | Antes | Depois | Margem de 95% (depois) |
|---|---|---|---|
| Logística: do ramo sem recomendação | 52% | 31% | 19–47% |
| Logística: recomendações falsas | 26% | 28% | 19–38% |
| Licitações de logística na amostra que foram recomendadas | 34/66 | 49/66 | |
| Fase certa na lista de contratação | 14/49 | 14/48 | 18–43% |

- **Amostra:** 25.437 licitações de 24 dias; 889 rotuladas sem ver a nota, 66 de logística. As 15 achadas a mais não custaram nenhuma das que já eram achadas.
- **Falsas:** as regras novas tiraram parte dos alarmes antigos e criaram outros, como obra em prédio de armazenamento e gestão de frota que inclui guincho. O saldo é nulo.
- **Lista de contratação:** o ajuste acertou 10/10 nos editais em que foi feito e não melhorou nos 152 novos. As expressões acrescentadas não se repetem de um edital para outro. Acrescentar mais expressões tende a repetir o resultado.
- O sorteio de editais foi ampliado de 69 para 152 porque os primeiros traziam só 12 trechos. A decisão veio antes de ver qual regra acertava.
- **Sem pista:** das 23.233 licitações sem palavra ligada ao ramo, 120 foram lidas ao acaso e nenhuma era de logística.
- Nenhuma regra foi alterada depois desta medição. Um só rotulador (Claude).

# Lista de contratação decidida pela cláusula (30/12/2026)

Painel: [lista-contratacao.html](lista-contratacao.html). Refazer: `npm run validar:clausula` (usa as fases gravadas; sem IA e sem rede). Antes: regras de `eae35c8`. Depois: regras de `c4460ea`, congeladas antes da coleta.

| Item | Antes | Depois | Margem de 95% (depois) |
|---|---|---|---|
| Fase certa na lista de contratação | 23/71 (32%) | 18/21 (86%) | 65–95% |
| Trechos na lista por engano | 48 | 3 | |
| Trechos em "Momento a conferir no edital" | não existia | 17, em 14 editais | |

- **Método:** quando as expressões ao lado do trecho apontam contratação, `packages/core/src/clausulas.ts` olha a trilha de itens abertos no edital (item, item que o contém, título da cláusula, inclusive de uma página para a outra). Sem indício, ou com indícios que se contradizem, a fase vira `conferir`.
- **Nota:** `conferir` não conta na nota. Dos 17 trechos, 7 eram de habilitação; antes estavam na lista de contratação e também não contavam.
- **Amostra:** 228 editais sorteados de 841 licitações novas, sem dispensas e sem PDF digitalizado; 83 trechos rotulados sem ver a resposta de nenhuma das versões.
- **Destino dos 71 trechos antigos:** 22 foram para a fase certa, 12 saíram porque o documento já aparece na fase certa com outro trecho, 16 continuam certos em contratação, 17 foram para conferir, 3 estão na fase errada e 1 exigência de contratação deixou de aparecer.
- **Limites:** os 21 trechos vêm de 18 editais e há modelos de texto repetidos, então a margem real é maior. As listas de habilitação e de pagamento que não mudaram não foram medidas de novo. Um só rotulador (Claude). Nenhuma regra foi alterada depois desta medição.
