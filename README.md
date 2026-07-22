# Conciliador de Cartões — CIELO x Sankhya

Tela de conciliação de recebíveis de cartão para a **Alur**. O usuário sobe a
planilha de antecipação/recebíveis da **CIELO**, o sistema identifica cada
**cartão (NSU) + parcela (desdobramento)**, localiza o título correspondente no
financeiro do **Sankhya** e realiza a **baixa/conciliação** automaticamente.

A tela segue o padrão de página **JSP** que o Sankhya aceita (`<snk:load/>` +
taglibs `snk`), no mesmo estilo dos modelos internos, e a integração usa
**somente** as APIs de entidade do Sankhya:

- `CRUDServiceProvider.loadRecords` — busca dos títulos (entidade `Financeiro`)
- `DatasetSP.save` (datasave) — gravação da baixa/conciliação

> Não é usado `DbExplorerSP.executeQuery`. Não há `.jar`/Java compilado — tudo
> roda na própria tela via ServiceInvoker (JSON).

## Chave de conciliação

Cada transação da planilha casa com um título do `TGFFIN` por:

```
AD_NSU   +   DTVENC   +   DESDOBRAMENTO (DSDBLES)
```

O **valor bruto** é usado como validação (com tolerância configurável), não como
chave. Quando o valor diverge além da tolerância, o item é marcado como
`DIVERGÊNCIA` e não é baixado.

## Estrutura do repositório

```
conciliacao-cielo/
├── build.js                     # monta o JSP final a partir dos módulos
├── package.json                 # scripts: build / test
├── dist/
│   └── conciliacaoCielo.jsp      # >>> ARQUIVO DEPLOYÁVEL no Sankhya <<<
├── src/
│   ├── jsp/
│   │   └── conciliacaoCielo.template.jsp   # shell da tela (UI)
│   ├── css/
│   │   └── conciliacao.css                 # estilo (classes snk-*)
│   └── js/
│       ├── planilha.parser.js    # leitura/normalização do .xlsx (SheetJS)
│       ├── matching.js           # algoritmo de conciliação
│       ├── sankhya.service.js     # loadRecords + DatasetSP.save
│       └── conciliacao.app.js     # orquestrador da tela (UI glue)
├── tests/
│   └── run.test.js              # testes unitários (Node puro)
├── samples/                     # exemplo sintético (NÃO subir planilha real)
└── docs/
    ├── INSTALACAO.md
    ├── CONFIGURACAO_CAMPOS.md
    └── MAPEAMENTO_PLANILHA.md
```

Os módulos ficam separados em `src/js` (versionados e **testáveis em Node**) e o
`build.js` os injeta em um único `.jsp` auto-contido — o padrão que o Sankhya
aceita como tela.

## Como usar (desenvolvimento)

```bash
npm test      # roda os testes unitários
npm run build # gera dist/conciliacaoCielo.jsp
```

## Deploy no Sankhya (resumo)

1. `npm run build` gera `dist/conciliacaoCielo.jsp`.
2. Publique o `.jsp` como recurso/tela HTML no Sankhya (ver `docs/INSTALACAO.md`).
3. Garanta que o campo customizado **`AD_NSU`** exista em `TGFFIN` e esteja
   preenchido com o NSU da CIELO (ver `docs/CONFIGURACAO_CAMPOS.md`).
4. Confirme os nomes de campo da baixa em `src/js/sankhya.service.js` (bloco
   `CONFIG.baixa`) conforme o seu dicionário e o padrão de baixa da sua expertise.

## Fluxo da tela

1. **Selecionar planilha** — lê a aba de recebíveis (detecta pela coluna `NSU`).
2. **Conciliar** — `loadRecords` busca os títulos em aberto pelos NSUs e o
   matching classifica em Conciliado / Divergente / Não encontrado.
3. **Revisar** — grid com KPIs; conciliados vêm pré-selecionados.
4. **Baixar/Conciliar selecionados** — `DatasetSP.save` grava a baixa.
5. **Exportar CSV** — relatório completo do resultado.

## Status

- [x] Parser da planilha (validado com 3.057 transações reais)
- [x] Algoritmo de matching (AD_NSU + DTVENC + DESDOBRAMENTO)
- [x] Camada loadRecords / DatasetSP.save
- [x] Tela JSP no padrão Sankhya + build
- [x] Testes unitários (11/11)
- [ ] **Confirmar nomes de campo da baixa** com o modelo `sankhya/html5` da
      expertise (pendente de acesso à pasta de templates)

Ver `docs/` para detalhes.
