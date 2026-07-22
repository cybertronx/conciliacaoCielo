# Instalação e Deploy no Sankhya

## 1. Gerar o arquivo deployável

```bash
npm run build
```

Isso gera `dist/conciliacaoCielo.jsp` — um único arquivo JSP auto-contido
(HTML + CSS + JS embutidos), no mesmo padrão dos modelos internos
(`<snk:load/>` + taglibs `snk`).

## 2. Publicar a tela no Sankhya

Há duas formas comuns de publicar uma tela JSP customizada no Sankhya. Use a que
sua instalação já adota (o modelo `sankhya/html5` da sua expertise indica o
padrão exato):

### Opção A — Recurso HTML5 / Construtor de Telas
1. Coloque `conciliacaoCielo.jsp` na pasta de recursos customizados do MGE
   (ex.: `.../mgeweb/...` ou a pasta de páginas customizadas do seu ambiente).
2. Cadastre a tela em **Configurações > Telas / Recursos** apontando para o JSP.
3. Dê permissão de acesso ao grupo/usuário.

### Opção B — Página HTML no menu
1. Suba o `.jsp` no diretório servido pelo MGE.
2. Crie um item de menu apontando para a URL da página.

> **Sessão/autenticação:** a tela usa o cookie `JSESSIONID` da própria sessão do
> Sankhya (mesma origem), então não é preciso enviar login/senha. O
> `sankhya.service.js` também envia `mgeSession` quando a variável global
> `MGESESSION` existe (definida pelo ambiente Sankhya).

## 3. SheetJS (leitura do .xlsx)

A tela usa a biblioteca **SheetJS** para ler o `.xlsx` no navegador. Por padrão o
template carrega via CDN:

```html
<script src="https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js"></script>
```

**Se o servidor/estação não tiver internet:** baixe `xlsx.full.min.js`, coloque
junto ao JSP (ou em um caminho servido pelo MGE) e troque o `src` no
`src/jsp/conciliacaoCielo.template.jsp` antes de rodar `npm run build`.

## 4. Endpoint do gateway

Em `src/js/sankhya.service.js`, `CONFIG.gateway` está como `/mge/service.sbr`.
Em alguns ambientes o caminho é `/mgecom/service.sbr`. Ajuste se necessário.

## 5. Checklist pós-deploy

- [ ] Campo `AD_NSU` existe em `TGFFIN` e está preenchido (ver `CONFIGURACAO_CAMPOS.md`).
- [ ] `CONFIG.gateway` correto para o ambiente.
- [ ] `CONFIG.baixa` com os nomes de campo corretos da baixa.
- [ ] Permissão da tela liberada para o usuário.
- [ ] Teste com uma planilha pequena antes de rodar o lote completo.
