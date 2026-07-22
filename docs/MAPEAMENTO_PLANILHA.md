# Mapeamento da Planilha CIELO

Referência: `RELAÇÃO ANTECIPAÇÃO CIELO` (aba **RECEBIVEIS**). O parser detecta a
aba automaticamente pela presença da coluna `NSU` e é tolerante a acentos,
maiúsculas e variações de nome de coluna.

## Colunas da aba RECEBIVEIS

| Coluna planilha    | Campo interno    | Observação                                        |
|--------------------|------------------|---------------------------------------------------|
| VENDA              | `venda`          | Data da venda (dd/mm/aaaa)                         |
| PAGAMENTO          | `pagamento`      | Data do pagamento/antecipação → compara com DTVENC|
| BANDEIRA           | `bandeira`       | Normalizada: MASTERCARD, VISA, ELO, AMEX, HIPERCARD |
| NSU                | `nsu`            | **Chave** → `AD_NSU` no Sankhya                    |
| PEDIDO \| NF       | `pedidoNf`       | Referência auxiliar                               |
| DESD.              | `desdobramento`  | **Número da parcela** → `DSDBLES`                 |
| QT PAR             | `qtParcelas`     | Total de parcelas da venda                        |
| VLR BRUTO          | `vlrBruto`       | Valor bruto da parcela (validação)                |
| TARIFA             | `tarifa`         | Tarifa (negativa)                                 |
| VLR LÍQUIDO        | `vlrLiquido`     | = VLR BRUTO + TARIFA                               |
| VLR TOTAL VENDA    | `vlrTotalVenda`  | = VLR BRUTO × QT PAR                               |
| MODALIDADE         | `modalidade`     | Aluguel / Link de pagamento / Não se aplica       |

## Regras confirmadas na análise (planilha real de 15.07)

- **3.057** transações válidas; **169** linhas de subtotal/separador descartadas
  (sem NSU ou sem valor).
- Cada linha é **um desdobramento** (`DESD.` = número da parcela, 1..10).
- `VLR BRUTO × QT PAR = VLR TOTAL VENDA` (conferido).
- `VLR LÍQUIDO = VLR BRUTO + TARIFA` — bateu em **100%** das linhas.
- Bandeiras presentes: Mastercard, Visa, Elo, American Express.
- **34 linhas sem DESD.** (algumas de "Aluguel"): a chave usa `desdobramento`
  vazio nesses casos. Se o título correspondente no Sankhya tiver desdobramento
  preenchido, esses casos cairão em "não encontrado" — avaliar tratamento
  específico (ex.: desligar `compararDesd` só para modalidade Aluguel).

## Outras abas

- **ANTECIPAÇÃO 15.07** — resumo por data/bandeira (bruto, taxa, líquido). Não é
  usada na conciliação título-a-título; serve para conferência de totais.
- **RECEBIVEIS (2)** — cópia/segunda remessa de recebíveis (mesmo layout).

## Normalizações aplicadas pelo parser

- Datas → ISO interno `YYYY-MM-DD` (aceita `dd/mm/aaaa` e serial do Excel).
- Números → aceita formato pt-BR (`1.234,56`) e US (`1234.56`).
- NSU → string sem `.0` (evita perda por conversão numérica).
- Bandeira → domínio padronizado em maiúsculas.
