# Changelog

## [1.0.0] - 2026-07-22
### Adicionado
- Tela JSP `conciliacaoCielo.jsp` no padrão Sankhya (`<snk:load/>` + taglibs).
- Leitura da planilha CIELO (.xlsx) via SheetJS, com normalização de datas,
  valores (pt-BR/US), NSU e bandeira.
- Algoritmo de conciliação por `AD_NSU + DTVENC + DESDOBRAMENTO`, com tolerância
  de valor configurável e classificação em Conciliado / Divergente / Não encontrado.
- Integração via `CRUDServiceProvider.loadRecords` (busca de títulos) e
  `DatasetSP.save` (baixa/conciliação). Sem `DbExplorerSP.executeQuery`.
- Grid de resultado com KPIs, seleção, baixa em lote e exportação CSV.
- Build (`build.js`) que gera o JSP auto-contido a partir dos módulos.
- Testes unitários (11) para parser e matching.
- Documentação: instalação, configuração de campos e mapeamento da planilha.

### Pendente
- Confirmar nomes de campo da baixa (`CONFIG.baixa`) com o modelo interno
  `sankhya/html5` da expertise.
