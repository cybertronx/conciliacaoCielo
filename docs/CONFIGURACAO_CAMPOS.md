# Configuração de Campos

Toda a parametrização fica em `src/js/sankhya.service.js`, no objeto `CONFIG`.
Depois de ajustar, rode `npm run build` para regenerar o JSP.

## Entidade e chave

```js
CONFIG.entidade = 'Financeiro';   // entidade do dicionário Sankhya (TGFFIN)
```

## Mapeamento de campos de leitura (`CONFIG.campos`)

| Chave lógica     | Campo Sankhya (padrão) | Descrição                                   |
|------------------|------------------------|---------------------------------------------|
| `pk`             | `NUFIN`                | Chave primária do título                    |
| `nsu`            | `AD_NSU`               | **Campo customizado** com o NSU da CIELO    |
| `dtVenc`         | `DTVENC`               | Vencimento — entra na chave de conciliação  |
| `desdobramento`  | `DSDBLES`              | Número do desdobramento/parcela             |
| `valor`          | `VLRDESDOB`            | Valor do desdobramento (validação)          |
| `recDesp`        | `RECDESP`              | 1 = receita / -1 = despesa                  |
| `dhBaixa`        | `DHBAIXA`              | Data/hora da baixa (null = em aberto)       |
| `provisao`       | `PROVISAO`             | 'S' = provisão                              |

Ajuste os nomes à direita conforme o seu dicionário de dados.

## O campo `AD_NSU`

É o elo entre a planilha da CIELO e o Sankhya. Precisa existir em `TGFFIN` e
estar **preenchido com o NSU** informado pela CIELO.

Como criar (se ainda não existir):
1. **Configurações > Campos customizados** (ou via *DBExplorer* de dicionário).
2. Adicione o campo `AD_NSU` na tabela `TGFFIN` (tipo texto, tamanho suficiente
   para o NSU — recomendo `VARCHAR2(20)`).
3. Garanta que o processo que gera o financeiro do cartão **grave o NSU** nesse
   campo (na importação/integração da CIELO ou na geração do título).

> Sem `AD_NSU` preenchido, a conciliação por NSU não encontra os títulos. Nesse
> caso, avalie ajustar a chave (ver abaixo) para pedido/nota + valor.

## Campos gravados na baixa (`CONFIG.baixa`)

> ⚠️ **Confirme estes nomes com o padrão de baixa da sua expertise**
> (`C:\Users\donizete.junior\.claude\templates\sankhya\html5`). O default abaixo
> é uma referência.

```js
CONFIG.baixa = {
  campoDhBaixa:    'DHBAIXA',        // recebe a data de pagamento
  campoConciliado: 'AD_CONCILIADO',  // flag customizado 'S'
  campoObs:        'OBSERVACAO'      // observação opcional
};
```

Dependendo da regra da Alur, a "baixa" pode ser:
- gravar `DHBAIXA` + flag de conciliado no próprio título (via `DatasetSP.save`), ou
- disparar a rotina de baixa nativa do financeiro (movimento em `TGFBAI`).

O `DatasetSP.save` respeita as regras da entidade `Financeiro`; se sua baixa
exigir campos adicionais (conta, valor baixado, juros/multa etc.), acrescente-os
em `baixarTitulo()` no `sankhya.service.js`.

## Ajustar a chave de conciliação (`matching.js`)

```js
CieloMatching.DEFAULTS = {
  toleranciaValor: 0.02,  // R$ de tolerância no valor bruto
  compararDtVenc: true,   // usar DTVENC na chave
  compararDesd: true      // usar DESDOBRAMENTO na chave
};
```

Se `DTVENC` do título não corresponder à data de pagamento da planilha, é
possível desligar `compararDtVenc` e conciliar só por `AD_NSU + DESDOBRAMENTO`.
