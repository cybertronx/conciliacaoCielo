# Antecipação de Recebíveis — CIELO x Sankhya

Tela de **antecipação de recebíveis / conciliação de cartões** para a **Alur**.
O usuário sobe a planilha de antecipação de recebíveis da **CIELO**, o sistema
identifica cada **cartão (NSU) + parcela (desdobramento)**, localiza o título no
financeiro do **Sankhya** e realiza a **baixa dos recebíveis**.

Construído no **mesmo padrão das outras telas da Alur** (ex.: *Acompanhamento de
carteira*): página **JSP** com cabeçalho Sankhya + `<snk:load/>`, front em
**Bootstrap 5**, e integração pela biblioteca compartilhada **`api-V5.js`**
(objeto global `sankhya`) usando apenas:

- `sankhya.loadRecords` / `loadRecordsWithPagination` — busca dos títulos (entidade `Financeiro`)
- `sankhya.saveWithDatasetSP` (DatasetSP.save / datasave) — gravação da baixa/conciliação

> Sem `DbExplorerSP.executeQuery` e sem `.jar`/Java compilado.

## Chave de conciliação

```
AD_NSU   +   DTVENC   +   DESDOBRAMENTO (DSDBLES)
```

O **valor bruto** é validação (tolerância configurável), não chave. Valor fora da
tolerância → item marcado como `DIVERGÊNCIA` (não é baixado).

## Estrutura (padrão das telas Alur)

```
conciliacaoCielo/
├── conciliacao-cartoes.jsp          # a tela (deploy no Sankhya)
├── assets/
│   ├── css/
│   │   └── conciliacao-cartoes.css
│   └── js/
│       ├── api-V5.js                # lib compartilhada (global `sankhya`) — da expertise Alur
│       ├── ui.js                    # lib compartilhada (global `UI`: toast/confirm/alert)
│       ├── conciliacao.parser.js    # leitura/normalização do .xlsx (SheetJS)
│       ├── conciliacao.matching.js  # algoritmo de conciliação
│       └── conciliacao-cartoes.js   # app da tela (upload → loadRecords → matching → datasave)
├── tests/
│   └── run.test.js                  # testes unitários (Node puro) — 11 casos
├── samples/                         # exemplo sintético (NÃO subir planilha real)
└── docs/
    ├── INSTALACAO.md
    └── MAPEAMENTO_PLANILHA.md
```

O `api-V5.js` e o `ui.js` são as bibliotecas compartilhadas da Alur (copiadas do
projeto *Acompanhamento de carteira*). O `parser` e o `matching` são módulos
puros, versionados e **testáveis em Node**.

## Fluxo da tela

1. **Selecionar planilha** — lê a aba de recebíveis (detecta pela coluna `NSU`).
2. **Conciliar** — `loadRecords` busca os títulos em aberto pelos NSUs e o
   matching classifica em Conciliado / Divergente / Não encontrado.
3. **Revisar** — KPIs + grid; conciliados vêm pré-selecionados.
4. **Baixar / Conciliar selecionados** — `saveWithDatasetSP` grava a conciliação.
5. **Exportar CSV** — relatório completo do resultado.

## Testes

```bash
npm test   # 11 casos (parser + matching). xlsx é devDependency só p/ validação.
```

## Deploy no Sankhya (resumo)

1. Publique a pasta como recurso HTML no Sankhya (a tela usa `${BASE_FOLDER}` para
   achar os `assets/`, igual às demais telas). Ver `docs/INSTALACAO.md`.
2. Garanta o campo `AD_NSU` em `TGFFIN` preenchido com o NSU da CIELO.
3. Confirme os nomes dos campos gravados na conciliação em
   `assets/js/conciliacao-cartoes.js` (bloco `CFG.baixa`).

## Cabeçalho / rodapé (padrão Sankhya)

A tela inclui, como as demais:
- cabeçalho com `AuthenticationInfo` → `codUsuLogado` / `window.CODUSU`;
- `<snk:load/>` no `<head>`;
- carregamento dos assets via `document.write` com cache-busting `?v=<timestamp>`;
- overlay de loading (`#loadingOverlay`) e toasts (`UI.toast`) para usabilidade;
- script final que esconde a barra do Sankhya (`.VCompactBar`, `.DashWindow-TopBar-Title`).

## Status

- [x] Parser validado com 3.057 transações reais (169 subtotais descartados)
- [x] Matching `AD_NSU + DTVENC + DESDOBRAMENTO` (11 testes)
- [x] Integração via `api-V5.js` (loadRecords + saveWithDatasetSP)
- [x] Tela no padrão Alur (Bootstrap 5, `<snk:load/>`, overlay, hide-topbar)
- [ ] Confirmar nomes de campo da conciliação (`CFG.baixa`) no dicionário Alur
```
