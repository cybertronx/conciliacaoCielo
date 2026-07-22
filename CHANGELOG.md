# Changelog

## [2.4.0] - 2026-07-22
### Alterado
- **Conciliação ancorada no NSU**: se existe título com aquele `AD_NSU`, ele
  **localiza**. `DTVENC` e `DESDOBRAMENTO` deixaram de ser filtro e viraram
  **preferência de ranking** (escolhem qual parcela), com desempate por valor.
  Isso elimina os "não encontrado" causados por data/parcela diferentes — só
  falha quando não há título com o NSU. (`matching.js` reescrito; 11 testes OK.)

### Adicionado
- **Identificação de títulos já baixados** (`DHBAIXA` preenchida): status
  **"Já baixado"**, com **conferência `VLRBAIXA` = Valor Líquido da planilha**
  (marca quando diverge). Carrega `VLRBAIXA`/`DHBAIXA` (agora `somenteAbertos:
  false`, traz abertos + baixados).
- **KPI "Já baixados"** e **filtro "Já baixados"**; contagens do dashboard agora
  saem do resultado real (refletem os já baixados). Colunas `DHBAIXA`/`VLRBAIXA`
  no CSV.

## [2.3.1] - 2026-07-22
### Corrigido
- **Caracteres especiais virando "?"** (travessão `—` e sinal de menos `−`) no
  título, no cabeçalho do fechamento e no tooltip: trocados por entidades HTML
  (`&mdash;`, `&minus;`) no JSP e por ASCII seguro nos textos do JS (o servidor
  trata o conteúdo como Latin-1).

### Adicionado
- **Subtotal por dia** no Fechamento CIELO (linha "Total do dia DD/MM/AAAA" com
  Qtde, Bruto, Líquido, Desconto e %), além do total geral.

## [2.3.0] - 2026-07-22
### Adicionado
- **Modal "Baixar recebíveis"**: ao clicar em *Baixar recebíveis selecionados*
  abre uma tela com cada recebível, **NUFIN editável** por linha e o **desconto**
  (que irá para **`CARTAODESC`** na baixa).
- **Pesquisa no financeiro (lupa)**: por NSU, Dt Pgto (vencimento), Valor e
  Nº Nota, para localizar e **selecionar o NUFIN** quando a conciliação não
  encontrou automaticamente.
- Toda linha vira **selecionável após conciliar** (as não encontradas ficam
  desmarcadas para o usuário informar o NUFIN manualmente).

### Alterado
- **Identificou o NUFIN ⇒ já conta como conciliado** (mesmo com diferença de
  valor; a diferença fica visível). O KPI "Encontrados" agora soma conciliados +
  divergências.
- `CFG.campos.cartaoDesc = 'CARTAODESC'` (destino do desconto na baixa).

### Pendente
- Execução da baixa real (`recalculaValores` → `baixarTitulo` + grava
  `CARTAODESC`) — o modal já monta tudo; falta a conta bancária e o payload
  capturado do `baixarTitulo`. Confirmar da baixa fica avisando até liberar.

## [2.2.0] - 2026-07-22
### Adicionado
- **Fechamento CIELO por dia + bandeira**: card com agrupamento (Qtde, Total
  Bruto, Total Líquido, Desconto R$ e %) e linha de **TOTAL** geral — a CIELO
  fecha a planilha por dia/bandeira.
- Colunas **Dif. R$** e **Dif. %** por transação (desconto/tarifa = Bruto −
  Líquido), para validar o valor recebido. Também exportadas no CSV.

### Alterado
- Critério de conciliação agora é **NSU + DTVENC** (= data de pagamento da CIELO)
  com validação de valor bruto (`CFG.match.compararDtVenc = true`,
  `compararDesd = false`).

## [2.1.0] - 2026-07-22
### Corrigido
- **Erro "Descritor do campo 'DSDBLES' inválido"** ao conciliar. O campo real de
  desdobramento na `TGFFIN` é **`DESDOBRAMENTO`** (não `DSDBLES`). Corrigido em
  `CFG.campos.desdobramento`.

### Adicionado
- Coluna **Nº Nota (`NUMNOTA`)** e **Pedido/NF** na grade — o usuário consegue
  conferir em qual nota do financeiro cada transação foi encontrada. Também
  carrega `NUNOTA`.
- **Lista de transações aparece logo após o upload** (antes só aparecia depois de
  conciliar). Cada linha nasce como "Lida" e é enriquecida após a conciliação.
- **Dashboard ampliado**: Transações lidas, Encontrados, Divergência de valor,
  **Falhas (não encontrados)** e Líquido conciliado.
- **Filtro por status** (Todas / Conciliados / Divergentes / Falhas) com
  contadores, rodapé-resumo e botão **Limpar**.

### Alterado
- **Nome da rotina** corrigido para **"Antecipação de Recebíveis — CIELO"**
  (título, cabeçalho, README e package.json). O arquivo/entryPoint continua
  `conciliacao-cartoes.jsp` para não quebrar o deploy.
- Conciliação passa a casar **por NSU + desdobramento (parcela)** com validação
  de valor por tolerância (`CFG.match.compararDesd = true`); `compararDtVenc`
  segue opcional (a data de pagamento da CIELO nem sempre é igual ao vencimento).
- `DESDOBRAMENTO` do título é normalizado ("001"→"1") para casar com a parcela
  da planilha.

### Pendente
- **Baixa financeira real** (`BaixaFinanceiroSP.baixarTitulo`): aguardando a
  conta bancária de recebimento, o tratamento da tarifa CIELO (líquido = bruto −
  tarifa) e o payload exato do `baixarTitulo` da base. Até lá o botão de baixa
  fica desabilitado nesta versão.

## [2.0.1] - 2026-07-22
### Corrigido
- **404 dos assets** (`assets/css/*.css` e `assets/js/*.js` não carregavam). O
  `${BASE_FOLDER}` aponta para a raiz do componente; quando o deploy aninhava o
  `.jsp` numa subpasta (`conciliacao-cielo/`), os assets ficavam ao lado do `.jsp`
  e não na raiz. O `.jsp` passa a derivar a subpasta do `entryPoint` (`ASSET_DIR`)
  e montar `${BASE_FOLDER}${ASSET_DIR}assets/...`, funcionando em raiz ou subpasta.
- Exposto `window.BASE_FOLDER` (padrão da casa) para montar URLs no JS.

### Removido
- Pasta duplicada antiga `conciliacao-cielo/` (versão single-file `build.js`/`dist`)
  e `_to_delete/` — fonte da confusão de `entryPoint` aninhado.

## [2.0.0] - 2026-07-22
### Alterado (alinhamento ao padrão das telas da Alur)
- Tela reescrita no padrão do projeto *Acompanhamento de carteira*: cabeçalho
  Sankhya com `AuthenticationInfo`/`codUsuLogado`, `<snk:load/>`, **Bootstrap 5**,
  carregamento de `assets/` via `document.write` com cache-busting e script final
  que esconde a barra do Sankhya (`.VCompactBar`/`.DashWindow-TopBar-Title`).
- Integração passa a usar a biblioteca compartilhada **`api-V5.js`** (global
  `sankhya`): `loadRecords`/`loadRecordsWithPagination` + `saveWithDatasetSP`.
  Removida a camada própria de serviço.
- UI com `ui.js` (`UI.toast`/`UI.confirm`), overlay de loading e KPIs.
- Estrutura de pastas em `assets/css` e `assets/js` (fim do build inline/`build.js`).

### Mantido
- Parser da planilha CIELO (validado com 3.057 transações reais).
- Matching por `AD_NSU + DTVENC + DESDOBRAMENTO` com tolerância de valor.
- Testes unitários (11) — `npm test`.

### Pendente
- Confirmar nomes de campo da conciliação (`CFG.baixa`) no dicionário da Alur.
- Copiar para `_templates` o que faltar de `.claude/templates` (pendente de acesso).

## [1.0.0] - 2026-07-22
- Versão inicial (tela JSP `<snk:load/>` self-contained, camada própria de serviço).
