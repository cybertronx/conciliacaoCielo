<%@ page language="java" contentType="text/html; charset=UTF-8" pageEncoding="UTF-8" isELIgnored="false"%>
<%@ taglib uri="http://java.sun.com/jstl/core_rt" prefix="c" %>
<%@ taglib prefix="snk" uri="/WEB-INF/tld/sankhyaUtil.tld" %>
<html>
<head>
    <snk:load />
    <title>Conciliacao de Cartoes - CIELO</title>

    <!-- SheetJS: leitura do .xlsx no navegador.
         Sem internet no servidor? Baixe xlsx.full.min.js e sirva localmente,
         trocando o src abaixo por um caminho servido pelo Sankhya. -->
    <script src="https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js"></script>

    <style>
/* @@INCLUDE_CSS@@ */
    </style>
</head>
<body>
<div class="cc-wrap snk-form">
    <h2>Conciliacao de Cartoes &mdash; CIELO x Sankhya</h2>

    <div class="snk-box snk-flex">
        <div>
            <label class="snk-label">Planilha de recebiveis (CIELO .xlsx):</label>
            <input class="snk-input" type="file" id="cc-arquivo" accept=".xlsx,.xls"
                   onchange="ConciliacaoApp.onArquivoSelecionado(this)">
        </div>
        <div>
            <label class="snk-label">Tolerancia de valor (R$):</label>
            <input class="snk-input" type="text" id="cc-tolerancia" value="0.02" style="width:90px">
        </div>
        <div>
            <button class="btn btn-primary snk-btn" id="cc-btn-conciliar" onclick="ConciliacaoApp.conciliar()" disabled>Conciliar</button>
        </div>
    </div>

    <div id="cc-status" class="cc-status"></div>

    <div class="snk-box" id="cc-resumo-box" style="display:none">
        <b>Resumo da planilha</b>
        <table class="cc-resumo"><tbody id="cc-resumo-body"></tbody></table>
    </div>

    <div class="snk-box" id="cc-resultado-box" style="display:none">
        <div class="cc-kpi" id="cc-kpi"></div>

        <div class="cc-toolbar">
            <label><input type="checkbox" id="cc-check-todos" onchange="ConciliacaoApp.toggleTodos(this)" checked> Selecionar todos conciliados</label>
            <button class="btn btn-primary snk-btn" id="cc-btn-baixar" onclick="ConciliacaoApp.baixarSelecionados()" disabled>Baixar / Conciliar selecionados</button>
            <button class="btn btn-default snk-btn" id="cc-btn-exportar" onclick="ConciliacaoApp.exportarCSV()" disabled>Exportar CSV</button>
        </div>

        <div class="cc-grid-scroll">
            <table class="cc-grid">
                <thead>
                    <tr>
                        <th style="width:32px"></th>
                        <th>NSU</th><th>Bandeira</th><th>Parc.</th><th>Dt Pgto</th>
                        <th>Vlr Bruto</th><th>Vlr Liquido</th>
                        <th>NUFIN</th><th>Vlr Titulo</th><th>Status</th>
                    </tr>
                </thead>
                <tbody id="cc-grid-body"></tbody>
            </table>
        </div>
    </div>
</div>

<script>
/* ===================== MODULOS INLINE (gerados por build.js) ===================== */
/* @@INCLUDE_MODULES@@ */
</script>
</body>
</html>
