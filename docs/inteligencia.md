# Inteligência comercial

Exclusiva do plano Premium. Fonte única: PNCP. Cada valor exibido traz data e link para o registro oficial.

| Tela | Responde |
|---|---|
| Mercado | Quem mais contrata, quem mais vence, valores, meses, estados, fornecedores recorrentes e contratos que terminam em 6 meses |
| Preços homologados | Preço unitário por unidade de medida: mediana, metade central e desconto sobre o estimado |
| Licitação, "Contratações semelhantes" | Contratos parecidos, posição do valor estimado e histórico do órgão |

As listas de contratos e de preços podem ser baixadas em planilha (até 5 mil linhas).

## Coleta

- **Contratos:** o país inteiro, dia a dia, do mais recente ao mais antigo (`CONTRATOS_DIAS`, padrão 365). O worker coleta até 5 dias a cada 20 minutos e retoma da página em que parou. Nos últimos 3 dias também busca atualizações.
- **Preços por item:** exigem uma chamada por item, então só são buscados para compras ligadas ao perfil de clientes Premium: 40 compras por ciclo, 40 itens por compra. Quem busca um termo fora dos perfis pode não achar preço, e a tela explica.

## Regras de leitura

- Mês com dias não coletados aparece hachurado e avisado, para não parecer queda.
- A mediana vem antes da soma, porque poucos contratos enormes distorcem totais. Contrato sem valor é contado à parte.
- Preços só são comparados na mesma unidade. Faixa só aparece com 5 valores ou mais.
- A busca exige as palavras do termo próximas, em ordem e nos primeiros 200 caracteres do objeto. Nos preços, basta que todas estejam na descrição do item.
- Valores são os publicados pelo órgão, inclusive erros de digitação: em 29/12/2026 havia um contrato de R$ 10,99 bilhões. Quando um só contrato passa de 30% da soma, a tela avisa.
- Semelhança usa os termos do perfil e as equivalências da nota de compatibilidade. Termos amplos trazem outros setores; a tela mostra os termos usados e permite remover cada um.
- Nenhum valor passado é apresentado como preço de mercado atual.

## Dados pessoais

Fornecedor pessoa física é gravado sem nome e sem documento. CPF em razão social de microempreendedor é removido antes de gravar. O objeto do contrato é texto do órgão e pode citar pessoas.

## Limitações

- Mostra contratos publicados. Os concorrentes derrotados e os lances não existem nessa fonte.
- Contrato aditivado aparece pelo valor da última versão publicada.
- Uma compra é consultada uma vez depois do contrato; resultado publicado mais tarde não é buscado de novo.
- As telas usam o texto do objeto, não o edital.
