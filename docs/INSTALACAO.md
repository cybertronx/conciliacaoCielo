# Instalação e Deploy no Sankhya

A tela segue o mesmo modelo de deploy das outras telas da Alur (ex.:
*Acompanhamento de carteira*): um `.jsp` na raiz + a pasta `assets/`
(css/js). Os caminhos usam a variável `${BASE_FOLDER}`.

## 1. Publicar no Sankhya

Estrutura que vai para o componente (o `.jsp` e a pasta `assets/` juntos):

```
conciliacao-cartoes.jsp
assets/
├── css/conciliacao-cartoes.css
└── js/ (api-V5.js, ui.js, conciliacao.parser.js, conciliacao.matching.js, conciliacao-cartoes.js)
```

1. Gere o pacote **com `conciliacao-cartoes.jsp` e `assets/` na RAIZ do zip** —
   selecione os dois itens e zipe, **não** zipe a pasta-mãe. Se o zip criar uma
   subpasta antes do `.jsp`, o `entryPoint` fica tipo
   `subpasta/conciliacao-cartoes.jsp` — o `.jsp` desta versão já trata esse caso,
   mas o padrão limpo é o `.jsp` na raiz.
2. Cadastre/aponte a tela para `conciliacao-cartoes.jsp` (mesmo processo usado
   na tela de Acompanhamento de carteira).
3. Libere a permissão de acesso ao grupo/usuário.

> **Por que dava 404 (`assets/... 404 Not Found`)?** `${BASE_FOLDER}` aponta para
> a **raiz do componente** (`html5component/<id>_<ts>/`). Quando o deploy foi
> feito com tudo dentro de uma subpasta (`conciliacao-cielo/`), o `.jsp` pedia os
> assets na raiz e eles estavam na subpasta. Agora o `.jsp` deriva a subpasta a
> partir do `entryPoint` e monta `${BASE_FOLDER}${ASSET_DIR}assets/...`, então os
> `assets/css` e `assets/js` (incluindo `api-V5.js` e `ui.js`) carregam em ambos
> os layouts (raiz ou subpasta).

## 2. Campos lidos do financeiro (instância `Financeiro` / `TGFFIN`)

Em `assets/js/conciliacao-cartoes.js`, bloco `CFG.campos`:

| Papel | Campo TGFFIN | Observação |
|---|---|---|
| Chave da conciliação | **`AD_NSU`** | campo **customizado** com o NSU da CIELO. Precisa existir e estar preenchido na geração do título de cartão. **É o elo** — sem ele nada casa. |
| Número da nota | `NUMNOTA` | exibido na grade para conferência |
| Nota/pedido vinculada | `NUNOTA` | id único da nota |
| Desdobramento/parcela | `DESDOBRAMENTO` | (era `DSDBLES`, que não existe → corrigido) |
| Valor | `VLRDESDOB` | comparado ao valor bruto da planilha |
| Vencimento / baixa | `DTVENC` / `DHBAIXA` | `DHBAIXA IS NULL` = só títulos em aberto |

### Critério de conciliação (`CFG.match`) — ancorado no NSU

A busca é **ancorada no `AD_NSU`**: se existe título com aquele NSU, ele
**localiza**. `DTVENC` e `DESDOBRAMENTO` são **preferência de ranking** (escolhem
qual parcela quando o NSU se repete), não filtro — com desempate pelo valor. Só
dá "não encontrado" quando não há título com o NSU (aí use a lupa na baixa).

```js
match: {
    compararDtVenc: true,  // prefere o título com DTVENC = data de pagamento
    compararDesd:   true   // prefere o título com DESDOBRAMENTO = parcela da planilha
}
```

### Títulos já baixados (`DHBAIXA` / `VLRBAIXA`)

`somenteAbertos: false` faz carregar **abertos + já baixados**. Um título com
`DHBAIXA` preenchida vira status **"Já baixado"**, e o sistema **confere se
`VLRBAIXA` = Valor Líquido da planilha** (marca em amarelo quando diverge). A
tolerância é `CFG.tolValorBaixa`.

> A diferença **Bruto − Líquido** (tarifa CIELO) é mostrada por linha (R$ e %) e
> somada no **Fechamento por dia/bandeira**, com subtotal por dia e total geral.

## 3. Baixa dos recebíveis (BaixaFinanceiroSP)

Fluxo na tela: seleciona os recebíveis → **Baixar recebíveis selecionados** abre
o modal com **NUFIN editável** por linha (a **lupa** pesquisa no financeiro por
NSU / Dt Pgto / Valor / Nº Nota) → **Confirmar baixa**. O **desconto** (taxa de
antecipação = Bruto − Líquido) é gravado no campo **`CARTAODESC`** do título.

Config em `assets/js/conciliacao-cartoes.js`:

```js
baixaHabilitada: false,        // true quando a baixa real estiver validada
baixa: {
    contaBancaria: null,       // CODCTABCOINT da conta de recebimento CIELO (pode variar por CODEMP)
    dtBaixa:       null         // null = data de pagamento da CIELO; ou 'DD/MM/YYYY' fixa
}
```

A **execução** da baixa (dentro de `confirmarBaixa`) usa:
`api.recalculaValores(nufin, dtBaixa)` (pré-cálculo obrigatório) →
`api.genericService('BaixaFinanceiroSP.baixarTitulo', <payload>, 'mge', {...})` →
`api.saveWithDatasetSP('Financeiro', ['NUFIN','CARTAODESC'], ...)` para gravar o
desconto → `marcarBaixado(idx)`. Para **ligar** (`baixaHabilitada = true`) falta:

1. **Conta bancária** de recebimento CIELO (`CODCTABCOINT`).
2. **Tratamento da tarifa**: o líquido na conta = Bruto − desconto (→CARTAODESC).
3. O **payload exato do `baixarTitulo`** da base — capturar pelo DevTools (aba
   Network) fazendo uma baixa manual na tela nativa de Baixa de Título.

Enquanto `baixaHabilitada = false`, o modal e a pesquisa funcionam normalmente;
o **Confirmar baixa** valida os NUFIN e avisa que a execução está pendente.

## 4. SheetJS (leitura do .xlsx)

O `.jsp` carrega o SheetJS via CDN. Sem internet no ambiente? Baixe
`xlsx.full.min.js`, coloque em `assets/js/` e troque o `src` no `.jsp`.

## 5. Checklist

- [ ] Pasta publicada no mesmo padrão das outras telas (`${BASE_FOLDER}` OK).
- [ ] `AD_NSU` existente e preenchido em `TGFFIN`.
- [ ] `CFG.baixa` com os nomes de campo corretos.
- [ ] Permissão da tela liberada.
- [ ] Teste com uma planilha pequena antes do lote completo.

## Observação sobre a sessão

O `api-V5.js` cuida de sessão/JNID, retentativa de status 3 e paginação
file-based — os mesmos tratamentos já usados nas demais telas da Alur. Não é
preciso configurar autenticação manual.
