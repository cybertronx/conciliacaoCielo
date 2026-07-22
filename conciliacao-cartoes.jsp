<%@ page pageEncoding="UTF-8" %>
<%@ page contentType="text/html; charset=UTF-8" %>
<%@ page language="java" isELIgnored="false" %>
<%@ page import="br.com.sankhya.modelcore.auth.AuthenticationInfo" %>
<%@ taglib uri="http://java.sun.com/jstl/core_rt" prefix="c" %>
<%@ taglib prefix="snk" uri="/WEB-INF/tld/sankhyaUtil.tld" %>
<%
    AuthenticationInfo authInfo = (AuthenticationInfo) session.getAttribute("usuarioLogado");
    String codUsuLogado = (authInfo != null) ? authInfo.getUserID().toString() : "0";
    pageContext.setAttribute("codUsuLogado", codUsuLogado);

    // ASSET_DIR: subpasta em que ESTE jsp foi publicado dentro do componente.
    // ${BASE_FOLDER} (Sankhya) aponta para a RAIZ do componente. Se o deploy
    // aninhar o jsp numa subpasta, os assets ficam ao lado dele (nao na raiz),
    // entao combinamos BASE_FOLDER + ASSET_DIR para achar os assets em qualquer
    // um dos dois layouts (raiz ou subpasta). Evita 404 de css/js.
    String entryPoint = request.getParameter("entryPoint");
    String assetDir = "";
    if (entryPoint != null && entryPoint.indexOf('/') >= 0) {
        assetDir = entryPoint.substring(0, entryPoint.lastIndexOf('/') + 1);
    }
    pageContext.setAttribute("ASSET_DIR", assetDir);
%>
<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Antecipação de Recebíveis &mdash; CIELO</title>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/bootstrap/5.3.0/css/bootstrap.min.css">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.css">
    <link rel="stylesheet" href="${BASE_FOLDER}${ASSET_DIR}assets/css/conciliacao-cartoes.css">
    <snk:load/>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js"></script>
    <!-- SheetJS: leitura do .xlsx no navegador (sem internet? sirva local e troque o src) -->
    <script src="https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js"></script>
    <script>
        window.CODUSU = '${codUsuLogado}';
        window.BASE_FOLDER = '${BASE_FOLDER}${ASSET_DIR}';
        document.write('<script src="${BASE_FOLDER}${ASSET_DIR}assets/js/api-V5.js?v=<%=System.currentTimeMillis()%>"><\/script>');
        document.write('<script src="${BASE_FOLDER}${ASSET_DIR}assets/js/ui.js?v=<%=System.currentTimeMillis()%>"><\/script>');
        document.write('<script src="${BASE_FOLDER}${ASSET_DIR}assets/js/conciliacao.parser.js?v=<%=System.currentTimeMillis()%>"><\/script>');
        document.write('<script src="${BASE_FOLDER}${ASSET_DIR}assets/js/conciliacao.matching.js?v=<%=System.currentTimeMillis()%>"><\/script>');
        document.write('<script src="${BASE_FOLDER}${ASSET_DIR}assets/js/conciliacao-cartoes.js?v=<%=System.currentTimeMillis()%>"><\/script>');
    </script>
</head>
<body>

<!-- ═══ LOADING OVERLAY ═══════════════════════════════════════════ -->
<div id="loadingOverlay" class="loading-overlay d-none">
    <div class="spinner-border text-primary"></div>
    <span id="loadingMsg">Carregando...</span>
</div>

<div class="container-fluid py-3">

    <!-- ═══ HEADER ════════════════════════════════════════════════ -->
    <div class="page-header d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
        <div>
            <h4 class="mb-0"><i class="bi bi-credit-card-2-front me-2 text-primary"></i>Antecipação de Recebíveis &mdash; CIELO</h4>
            <small class="text-muted">Concilia a planilha de antecipação de recebíveis da CIELO com os títulos do financeiro e realiza a baixa dos recebíveis</small>
        </div>
    </div>

    <!-- ═══ UPLOAD / AÇÕES ════════════════════════════════════════ -->
    <div class="card border-start border-primary border-3 mb-3 shadow-sm">
        <div class="card-body py-3">
            <div class="row g-2 align-items-end">
                <div class="col-12 col-md-5">
                    <label class="form-label-sm">Planilha de recebíveis (CIELO .xlsx)</label>
                    <input type="file" id="inpArquivo" class="form-control form-control-sm" accept=".xlsx,.xls">
                    <small id="lblArquivo" class="text-muted"></small>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label-sm">Tolerância (R$)</label>
                    <input type="text" id="inpTolerancia" class="form-control form-control-sm" value="0.02">
                </div>
                <div class="col-6 col-md-auto d-flex gap-2 pt-2">
                    <button id="btnConciliar" class="btn btn-primary btn-sm px-3" disabled><i class="bi bi-search me-1"></i>Conciliar com o financeiro</button>
                    <button id="btnLimpar" class="btn btn-outline-secondary btn-sm" disabled><i class="bi bi-x-circle me-1"></i>Limpar</button>
                </div>
            </div>
        </div>
    </div>

    <!-- ═══ DASHBOARD (KPIs) ══════════════════════════════════════ -->
    <div class="row g-2 mb-3" id="kpiRow" style="display:none">
        <div class="col-6 col-md">
            <div class="kpi-card kpi-primary">
                <div class="kpi-icon"><i class="bi bi-list-check"></i></div>
                <div><div class="kpi-value" id="kpiLidas">0</div><div class="kpi-label">Transações lidas</div></div>
            </div>
        </div>
        <div class="col-6 col-md">
            <div class="kpi-card kpi-success">
                <div class="kpi-icon"><i class="bi bi-check-circle"></i></div>
                <div><div class="kpi-value" id="kpiConciliados">0</div><div class="kpi-label">Encontrados (a baixar)</div></div>
            </div>
        </div>
        <div class="col-6 col-md">
            <div class="kpi-card kpi-teal">
                <div class="kpi-icon"><i class="bi bi-check2-all"></i></div>
                <div><div class="kpi-value" id="kpiJaBaixados">0</div><div class="kpi-label">Já baixados</div></div>
            </div>
        </div>
        <div class="col-6 col-md">
            <div class="kpi-card kpi-danger">
                <div class="kpi-icon"><i class="bi bi-x-octagon"></i></div>
                <div><div class="kpi-value" id="kpiNaoEnc">0</div><div class="kpi-label">Falhas (não encontrados)</div></div>
            </div>
        </div>
        <div class="col-12 col-md">
            <div class="kpi-card kpi-info">
                <div class="kpi-icon"><i class="bi bi-cash-stack"></i></div>
                <div><div class="kpi-value" id="kpiValor">R$ 0</div><div class="kpi-label">Líquido a conciliar</div></div>
            </div>
        </div>
    </div>

    <!-- ═══ FECHAMENTO CIELO (por dia + bandeira) ═════════════════ -->
    <div class="card shadow-sm mb-3" id="cardFechamento" style="display:none">
        <div class="card-header bg-white d-flex align-items-center justify-content-between flex-wrap gap-2">
            <span class="fw-semibold"><i class="bi bi-calendar-week me-2 text-primary"></i>Fechamento CIELO &mdash; por dia e bandeira</span>
            <small class="text-muted">Desconto = Bruto &minus; Líquido (tarifa da CIELO)</small>
        </div>
        <div class="card-body p-0">
            <div class="table-responsive" style="max-height:38vh;overflow:auto">
                <table class="table table-sm table-striped mb-0 align-middle">
                    <thead class="table-light sticky-top">
                        <tr>
                            <th>Dia (pagamento)</th><th>Bandeira</th><th class="text-center">Qtde</th>
                            <th class="text-end">Total Bruto</th><th class="text-end">Total Líquido</th>
                            <th class="text-end">Desconto</th><th class="text-end">%</th>
                        </tr>
                    </thead>
                    <tbody id="fechamentoBody"></tbody>
                    <tfoot class="table-group-divider">
                        <tr class="fw-bold">
                            <td colspan="2">TOTAL</td>
                            <td class="text-center" id="fecTotQtde">0</td>
                            <td class="text-end" id="fecTotBruto">0,00</td>
                            <td class="text-end" id="fecTotLiquido">0,00</td>
                            <td class="text-end cc-desc" id="fecTotDesc">0,00</td>
                            <td class="text-end cc-desc" id="fecTotPct">0%</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    </div>

    <!-- ═══ TABELA / RESULTADO ════════════════════════════════════ -->
    <div class="card shadow-sm" id="cardResultado" style="display:none">
        <div class="card-header bg-white">
            <div class="d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div class="btn-group btn-group-sm" role="group" id="filtroStatus" aria-label="Filtro por status">
                    <button type="button" class="btn btn-primary" data-filtro="TODAS">Todas <span class="badge bg-light text-dark ms-1" id="cntTodas">0</span></button>
                    <button type="button" class="btn btn-outline-success" data-filtro="CONCILIADO">Conciliados <span class="badge bg-success ms-1" id="cntConciliado">0</span></button>
                    <button type="button" class="btn btn-outline-warning" data-filtro="DIVERGENCIA">Divergentes <span class="badge bg-warning text-dark ms-1" id="cntDivergencia">0</span></button>
                    <button type="button" class="btn btn-outline-info" data-filtro="JA_BAIXADO">Já baixados <span class="badge bg-info ms-1" id="cntJaBaixado">0</span></button>
                    <button type="button" class="btn btn-outline-danger" data-filtro="NAO_ENCONTRADO">Falhas <span class="badge bg-danger ms-1" id="cntNaoEnc">0</span></button>
                </div>
                <div class="d-flex gap-2">
                    <button id="btnBaixar" class="btn btn-success btn-sm" disabled title="Baixa financeira em configuração"><i class="bi bi-check2-circle me-1"></i>Baixar recebíveis selecionados</button>
                    <button id="btnExportar" class="btn btn-outline-secondary btn-sm" disabled><i class="bi bi-filetype-csv me-1"></i>Exportar CSV</button>
                </div>
            </div>
        </div>
        <div class="card-body p-0">
            <div class="table-responsive cc-table-scroll">
                <table class="table table-hover table-sm mb-0 align-middle">
                    <thead class="table-light sticky-top">
                        <tr>
                            <th style="width:34px"><input class="form-check-input" type="checkbox" id="chkTodos" title="Selecionar todos conciliados"></th>
                            <th>NSU</th><th>Bandeira</th><th>Pedido / NF</th><th class="text-center">Parc.</th>
                            <th class="text-center">Dt Pgto</th><th class="text-end">Vlr Bruto</th>
                            <th class="text-end">Vlr Líquido</th><th class="text-end" title="Desconto/tarifa: Bruto menos Líquido">Dif. R$</th>
                            <th class="text-end">Dif. %</th><th class="text-center">NUFIN</th>
                            <th class="text-center">Nº Nota</th><th class="text-end">Vlr Título</th><th>Status</th>
                        </tr>
                    </thead>
                    <tbody id="tabelaBody"></tbody>
                </table>
            </div>
        </div>
        <div class="card-footer bg-white py-2 small text-muted" id="rodapeResultado"></div>
    </div>

</div><!-- /container-fluid -->

<!-- ═══ MODAL: BAIXAR RECEBÍVEIS ══════════════════════════════ -->
<div class="modal fade" id="modalBaixa" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-xl modal-dialog-scrollable">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title"><i class="bi bi-check2-circle me-2 text-success"></i>Baixar recebíveis</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fechar"></button>
            </div>
            <div class="modal-body">
                <p class="small text-muted mb-2" id="baixaResumo"></p>
                <div class="table-responsive" style="max-height:52vh;overflow:auto">
                    <table class="table table-sm align-middle mb-0">
                        <thead class="table-light sticky-top">
                            <tr>
                                <th>NSU</th><th class="text-center">Dt Pgto</th><th>Bandeira</th>
                                <th class="text-end">Vlr Bruto</th><th class="text-end">Vlr Líquido</th>
                                <th class="text-end" title="Gravado em CARTAODESC">Desconto</th>
                                <th style="min-width:160px">NUFIN</th>
                            </tr>
                        </thead>
                        <tbody id="baixaBody"></tbody>
                    </table>
                </div>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>
                <button type="button" class="btn btn-success" id="btnConfirmarBaixa"><i class="bi bi-check2-circle me-1"></i>Confirmar baixa</button>
            </div>
        </div>
    </div>
</div>

<!-- ═══ MODAL: PESQUISAR NO FINANCEIRO ═══════════════════════ -->
<div class="modal fade" id="modalPesquisaFin" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-lg modal-dialog-scrollable">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title"><i class="bi bi-search me-2 text-primary"></i>Pesquisar título no financeiro</h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fechar"></button>
            </div>
            <div class="modal-body">
                <div class="row g-2 align-items-end mb-3">
                    <div class="col-6 col-md-3"><label class="form-label-sm">NSU</label><input id="pesqNsu" class="form-control form-control-sm"></div>
                    <div class="col-6 col-md-3"><label class="form-label-sm">Dt Pgto (venc.)</label><input id="pesqDtPag" class="form-control form-control-sm" placeholder="DD/MM/AAAA"></div>
                    <div class="col-6 col-md-2"><label class="form-label-sm">Valor</label><input id="pesqValor" class="form-control form-control-sm"></div>
                    <div class="col-6 col-md-2"><label class="form-label-sm">Nº Nota</label><input id="pesqNumNota" class="form-control form-control-sm"></div>
                    <div class="col-12 col-md-2 d-grid"><button id="btnPesquisarFin" class="btn btn-primary btn-sm"><i class="bi bi-search me-1"></i>Pesquisar</button></div>
                </div>
                <div class="table-responsive" style="max-height:44vh;overflow:auto">
                    <table class="table table-sm table-hover align-middle mb-0">
                        <thead class="table-light sticky-top">
                            <tr><th>NUFIN</th><th>NSU</th><th class="text-center">Nº Nota</th><th class="text-center">Vencimento</th><th class="text-end">Valor</th><th class="text-center"></th></tr>
                        </thead>
                        <tbody id="pesqFinResultado"></tbody>
                    </table>
                </div>
            </div>
        </div>
    </div>
</div>

<script src="https://cdnjs.cloudflare.com/ajax/libs/bootstrap/5.3.0/js/bootstrap.bundle.min.js"></script>

<!-- Esconde a barra superior do Sankhya (VCompactBar / DashWindow-TopBar-Title) -->
<script>
    (function () {
        try {
            const styleElement = parent.document.createElement('style');
            styleElement.type = 'text/css';
            const cssRules = `.VCompactBar, .DashWindow-TopBar-Title { display: none !important; }`;
            styleElement.appendChild(document.createTextNode(cssRules));
            parent.document.head.appendChild(styleElement);
        } catch (e) {
            console.error("Erro ao injetar CSS na página principal:", e);
        }
    })();
</script>

</body>
</html>
