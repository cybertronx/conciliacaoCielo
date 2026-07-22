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
/* conciliacao.css - estilo da tela de Conciliacao de Cartoes (padrao Sankhya) */

.cc-wrap { font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; }

.snk-box {
  border: 1px solid #ccc;
  border-radius: 6px;
  padding: 16px;
  margin-bottom: 16px;
  background-color: #fafafa;
}

.snk-flex { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; }
.snk-flex > div { display: flex; flex-direction: column; }

.snk-label { font-weight: 600; font-size: 13px; margin-bottom: 4px; }
.snk-input { padding: 4px 6px; font-size: 13px; }

.cc-status { margin: 8px 0; font-size: 13px; padding: 6px 10px; border-radius: 4px; }
.cc-info  { background: #eef3fb; color: #234; }
.cc-ok    { background: #e8f6ee; color: #1b5e20; }
.cc-warn  { background: #fff4e0; color: #7a4b00; }
.cc-erro  { background: #fdeaea; color: #a01818; }

/* KPIs */
.cc-kpi { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.cc-kpi-card { flex: 1; min-width: 130px; border-radius: 6px; padding: 12px; text-align: center; border: 1px solid #ddd; background: #fff; }
.cc-kpi-num { font-size: 26px; font-weight: 700; }
.cc-kpi-label { font-size: 12px; color: #555; margin-top: 4px; }
.cc-kpi-card.cc-ok    { border-top: 3px solid #2e7d32; }
.cc-kpi-card.cc-warn  { border-top: 3px solid #ef8c00; }
.cc-kpi-card.cc-erro  { border-top: 3px solid #c62828; }
.cc-kpi-card.cc-muted { border-top: 3px solid #90a4ae; }

/* Grid de resultado */
.cc-grid { border-collapse: collapse; width: 100%; font-size: 13px; margin-top: 8px; }
.cc-grid th, .cc-grid td { border: 1px solid #d5d5d5; padding: 6px 8px; }
.cc-grid th { background: #eee; text-align: left; position: sticky; top: 0; }
.cc-grid .cc-r { text-align: right; white-space: nowrap; }
.cc-grid-scroll { max-height: 460px; overflow: auto; border: 1px solid #ddd; border-radius: 4px; }

.cc-row-ok   td { background: #f4fbf6; }
.cc-row-warn td { background: #fff9ee; }
.cc-row-erro td { background: #fdf2f2; }
.cc-status-cell { font-weight: 600; font-size: 12px; }

/* Botoes (mantem o btn/btn-default do Sankhya, com espaco) */
.snk-btn, .cc-wrap .btn { margin-right: 8px; }
.cc-toolbar { margin: 10px 0; }

/* Tabela resumo simples */
.cc-resumo { border-collapse: collapse; }
.cc-resumo td { padding: 4px 12px 4px 0; border: none; }
.cc-resumo td:last-child { font-weight: 600; }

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
/* ---- src/js/planilha.parser.js ---- */
/**
 * planilha.parser.js
 * ---------------------------------------------------------------------------
 * Leitura e normalizacao da planilha de recebiveis/antecipacao da CIELO.
 *
 * Depende do SheetJS (xlsx.full.min.js) carregado na pagina JSP.
 * Nenhuma dependencia do Sankhya aqui: modulo puro, testavel em Node.
 *
 * Estrutura esperada da planilha (aba RECEBIVEIS):
 *   VENDA | PAGAMENTO | BANDEIRA | NSU | PEDIDO | NF | PARCEIRO | DESD. |
 *   QT PAR | VLR BRUTO | TARIFA | VLR LIQUIDO | VLR TOTAL VENDA | MODALIDADE |
 *   TAXA ANTECIPACAO
 *
 * Regras confirmadas na analise da planilha modelo:
 *   - Cada linha e um DESDOBRAMENTO (coluna DESD. = numero da parcela, 1..N).
 *   - QT PAR = total de parcelas da venda.
 *   - VLR BRUTO = valor bruto da parcela;  VLR BRUTO * QT PAR = VLR TOTAL VENDA.
 *   - VLR LIQUIDO = VLR BRUTO + TARIFA (TARIFA vem negativa).
 *   - Existem linhas de subtotal/vazias (NSU/DESD nulos) que sao descartadas.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  // Nomes de coluna aceitos (tolerante a acentos/maiusculas/espacos).
  var COLMAP = {
    venda:        ['VENDA', 'DATA VENDA', 'DT VENDA'],
    pagamento:    ['PAGAMENTO', 'DATA PAGAMENTO', 'DT PAGAMENTO', 'DATA PAG. ORIGINAL'],
    bandeira:     ['BANDEIRA'],
    nsu:          ['NSU'],
    pedidoNf:     ['PEDIDO | NF', 'PEDIDO|NF', 'PEDIDO', 'NF', 'PEDIDO / NF'],
    parceiro:     ['PARCEIRO'],
    desdobramento:['DESD.', 'DESD', 'DESDOBRAMENTO', 'PARCELA'],
    qtParcelas:   ['QT PAR', 'QT PARCELAS', 'QTD PARCELAS', 'PARCELAS'],
    vlrBruto:     ['VLR BRUTO', 'VALOR BRUTO', 'BRUTO'],
    tarifa:       ['TARIFA', 'TAXA', 'VLR TAXA'],
    vlrLiquido:   ['VLR LIQUIDO', 'VLR LIQUIDO', 'VALOR LIQUIDO', 'LIQUIDO'],
    vlrTotalVenda:['VLR TOTAL VENDA', 'VALOR TOTAL VENDA', 'TOTAL VENDA'],
    modalidade:   ['MODALIDADE'],
    taxaAntecip:  ['TAXA ANTECIPACAO', 'TAXA ANTECIPACAO']
  };

  /** Remove acentos, caixa e espacos duplicados para comparar cabecalhos. */
  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/\s+/g, ' ').trim();
  }

  /** Converte "1.234,56" ou "1234.56" ou numero -> Number (2 casas). */
  function toNumber(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Math.round(v * 100) / 100;
    var s = String(v).trim().replace(/[R$\s]/g, '');
    // formato pt-BR: milhar com ponto, decimal com virgula
    if (s.indexOf(',') > -1) s = s.replace(/\./g, '').replace(',', '.');
    var n = parseFloat(s);
    return isNaN(n) ? null : Math.round(n * 100) / 100;
  }

  /** Converte serial de data do Excel ou string dd/mm/aaaa -> 'YYYY-MM-DD'. */
  function toISODate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isoFromParts(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number') {
      // serial Excel (base 1899-12-30)
      var d = new Date(Math.round((v - 25569) * 86400 * 1000));
      return isoFromParts(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    var s = String(v).trim();
    var m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (m) {
      var yy = m[3].length === 2 ? '20' + m[3] : m[3];
      return isoFromParts(+yy, +m[2], +m[1]);
    }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? s.substr(0, 10) : null;
  }

  function isoFromParts(y, mo, d) {
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return y + '-' + p(mo) + '-' + p(d);
  }

  /** Converte 'YYYY-MM-DD' -> 'dd/mm/aaaa' (formato Sankhya). */
  function isoToBR(iso) {
    if (!iso) return null;
    var p = iso.split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso;
  }

  /** NSU sempre como string sem casas decimais / zeros a esquerda preservados. */
  function toNSU(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return String(Math.round(v));
    return String(v).trim().replace(/\.0+$/, '');
  }

  /** Localiza o indice da coluna para uma chave logica. */
  function findCol(headerNorm, aliases) {
    for (var i = 0; i < aliases.length; i++) {
      var idx = headerNorm.indexOf(norm(aliases[i]));
      if (idx > -1) return idx;
    }
    return -1;
  }

  /** Monta o indice { chaveLogica: colIndex } a partir da linha de cabecalho. */
  function buildIndex(headerRow) {
    var headerNorm = headerRow.map(norm);
    var idx = {};
    Object.keys(COLMAP).forEach(function (k) {
      idx[k] = findCol(headerNorm, COLMAP[k]);
    });
    return idx;
  }

  /**
   * Interpreta uma matriz (array de arrays) da aba RECEBIVEIS.
   * @param {Array<Array>} rows  linhas cruas (rows[0] = cabecalho)
   * @returns {{ transacoes:Array, descartadas:Number, cabecalho:Object }}
   */
  function parseMatrix(rows) {
    if (!rows || !rows.length) return { transacoes: [], descartadas: 0, cabecalho: {} };
    var idx = buildIndex(rows[0]);
    if (idx.nsu === -1 && idx.desdobramento === -1) {
      throw new Error('Cabecalho nao reconhecido: colunas NSU/DESD nao encontradas.');
    }
    var out = [];
    var descartadas = 0;
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var nsu = toNSU(row[idx.nsu]);
      var desd = toNumber(row[idx.desdobramento]);
      var vlrBruto = toNumber(row[idx.vlrBruto]);
      // Linha valida precisa de NSU e valor bruto; do contrario e subtotal/separador.
      if (!nsu || vlrBruto == null) { descartadas++; continue; }

      var tarifa = toNumber(row[idx.tarifa]);
      var vlrLiquido = toNumber(row[idx.vlrLiquido]);
      if (vlrLiquido == null && vlrBruto != null && tarifa != null) {
        vlrLiquido = Math.round((vlrBruto + tarifa) * 100) / 100;
      }

      out.push({
        linha:          r + 1,
        venda:          toISODate(row[idx.venda]),
        pagamento:      toISODate(row[idx.pagamento]),
        bandeira:       normalizarBandeira(row[idx.bandeira]),
        nsu:            nsu,
        pedidoNf:       row[idx.pedidoNf] != null ? String(row[idx.pedidoNf]).trim() : null,
        desdobramento:  desd != null ? Math.round(desd) : null,
        qtParcelas:     idx.qtParcelas > -1 ? (toNumber(row[idx.qtParcelas]) || null) : null,
        vlrBruto:       vlrBruto,
        tarifa:         tarifa,
        vlrLiquido:     vlrLiquido,
        vlrTotalVenda:  toNumber(row[idx.vlrTotalVenda]),
        modalidade:     row[idx.modalidade] != null ? String(row[idx.modalidade]).trim() : null
      });
    }
    return { transacoes: out, descartadas: descartadas, cabecalho: idx };
  }

  /** Normaliza a bandeira para um dominio conhecido do Sankhya. */
  function normalizarBandeira(v) {
    var s = norm(v);
    if (!s) return null;
    if (s.indexOf('MASTER') > -1) return 'MASTERCARD';
    if (s.indexOf('VISA') > -1) return 'VISA';
    if (s.indexOf('ELO') > -1) return 'ELO';
    if (s.indexOf('AMERICAN') > -1 || s === 'AMEX') return 'AMEX';
    if (s.indexOf('HIPER') > -1) return 'HIPERCARD';
    return s;
  }

  /**
   * Le um ArrayBuffer (arquivo .xlsx) usando SheetJS.
   * @param {ArrayBuffer} arrayBuffer
   * @param {Object} [opts] { sheet: nome ou indice; default: 1a aba com cabecalho de recebiveis }
   */
  function parseWorkbook(arrayBuffer, opts) {
    opts = opts || {};
    if (typeof XLSX === 'undefined') {
      throw new Error('SheetJS (XLSX) nao carregado na pagina.');
    }
    var wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
    var sheetName = escolherAba(wb, opts.sheet);
    var ws = wb.Sheets[sheetName];
    var rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    var res = parseMatrix(rows);
    res.aba = sheetName;
    res.abasDisponiveis = wb.SheetNames;
    return res;
  }

  /** Escolhe a aba de recebiveis (a que contem NSU e DESD no cabecalho). */
  function escolherAba(wb, preferida) {
    if (preferida != null) {
      if (typeof preferida === 'number') return wb.SheetNames[preferida];
      if (wb.SheetNames.indexOf(preferida) > -1) return preferida;
    }
    for (var i = 0; i < wb.SheetNames.length; i++) {
      var ws = wb.Sheets[wb.SheetNames[i]];
      var head = XLSX.utils.sheet_to_json(ws, { header: 1, range: 0 })[0] || [];
      var hn = head.map(norm);
      if (hn.indexOf('NSU') > -1) return wb.SheetNames[i];
    }
    return wb.SheetNames[0];
  }

  var API = {
    parseWorkbook: parseWorkbook,
    parseMatrix: parseMatrix,
    // utilitarios expostos p/ reuso e testes
    _toNumber: toNumber,
    _toISODate: toISODate,
    _isoToBR: isoToBR,
    _toNSU: toNSU,
    _normalizarBandeira: normalizarBandeira
  };

  // UMD simples: browser (global CieloParser) + Node (module.exports)
  global.CieloParser = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

})(typeof window !== 'undefined' ? window : this);


/* ---- src/js/matching.js ---- */
/**
 * matching.js
 * ---------------------------------------------------------------------------
 * Algoritmo de conciliacao entre as transacoes da CIELO (planilha) e os
 * titulos financeiros do Sankhya (TGFFIN).
 *
 * Chave de conciliacao (definida pelo cliente):
 *      AD_NSU  +  DTVENC  +  DESDOBRAMENTO(DSDBLES)
 *
 * O valor (VLR BRUTO) e usado como validacao/tolerancia, nao como chave.
 *
 * Modulo puro (sem Sankhya). Testavel em Node.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var DEFAULTS = {
    toleranciaValor: 0.02,   // R$ de tolerancia na comparacao de valor bruto
    compararDtVenc: true,    // usa DTVENC na chave (pode desligar se divergir)
    compararDesd: true       // usa DESDOBRAMENTO na chave
  };

  /**
   * Gera a chave de conciliacao de uma transacao/titulo.
   * @param {String} nsu
   * @param {String} dtVencISO 'YYYY-MM-DD' ou null
   * @param {Number} desd
   * @param {Object} opts
   */
  function chave(nsu, dtVencISO, desd, opts) {
    var partes = [String(nsu == null ? '' : nsu).trim()];
    if (opts.compararDtVenc) partes.push(dtVencISO || '');
    if (opts.compararDesd) partes.push(desd == null ? '' : String(desd));
    return partes.join('|');
  }

  /**
   * Indexa a lista de titulos do Sankhya por chave de conciliacao.
   * Espera titulos no formato:
   *   { nufin, adNsu, dtVenc(ISO), desdobramento, vlrDesdob, ...campos extras }
   * @returns {Object} { chave: [titulos...] }
   */
  function indexarTitulos(titulos, opts) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var idx = {};
    (titulos || []).forEach(function (t) {
      var k = chave(t.adNsu, t.dtVenc, t.desdobramento, opts);
      (idx[k] = idx[k] || []).push(t);
    });
    return idx;
  }

  /**
   * Concilia transacoes da planilha contra os titulos indexados.
   * @param {Array}  transacoes  saida do CieloParser
   * @param {Array}  titulos     titulos do TGFFIN
   * @param {Object} [opts]
   * @returns {{ conciliados, divergentes, naoEncontrados, titulosSemMatch, resumo }}
   */
  function conciliar(transacoes, titulos, opts) {
    opts = Object.assign({}, DEFAULTS, opts || {});
    var idx = indexarTitulos(titulos, opts);
    var usados = {}; // nufin ja consumido

    var conciliados = [];
    var divergentes = [];
    var naoEncontrados = [];

    (transacoes || []).forEach(function (tx) {
      var k = chave(tx.nsu, tx.pagamento, tx.desdobramento, opts);
      var candidatos = (idx[k] || []).filter(function (t) { return !usados[t.nufin]; });

      if (!candidatos.length) {
        naoEncontrados.push({ transacao: tx, motivo: 'TITULO_NAO_ENCONTRADO', chave: k });
        return;
      }

      // Escolhe o candidato de menor diferenca de valor.
      var alvo = tx.vlrBruto;
      candidatos.sort(function (a, b) {
        return Math.abs((a.vlrDesdob || 0) - alvo) - Math.abs((b.vlrDesdob || 0) - alvo);
      });
      var titulo = candidatos[0];
      var difValor = round2(Math.abs((titulo.vlrDesdob || 0) - alvo));

      usados[titulo.nufin] = true;

      var item = {
        transacao: tx,
        titulo: titulo,
        chave: k,
        difValor: difValor,
        vlrTarifa: tx.tarifa,
        vlrLiquido: tx.vlrLiquido
      };

      if (difValor <= opts.toleranciaValor) {
        item.status = 'CONCILIADO';
        conciliados.push(item);
      } else {
        item.status = 'DIVERGENCIA_VALOR';
        item.motivo = 'VALOR_DIVERGENTE (planilha ' + fmt(alvo) +
                      ' x titulo ' + fmt(titulo.vlrDesdob) + ')';
        divergentes.push(item);
      }
    });

    // Titulos que casariam pela chave mas nao tiveram transacao correspondente.
    var titulosSemMatch = (titulos || []).filter(function (t) { return !usados[t.nufin]; });

    var resumo = {
      totalTransacoes: (transacoes || []).length,
      totalTitulos: (titulos || []).length,
      conciliados: conciliados.length,
      divergentes: divergentes.length,
      naoEncontrados: naoEncontrados.length,
      titulosSemMatch: titulosSemMatch.length,
      vlrBrutoConciliado: round2(soma(conciliados, function (i) { return i.transacao.vlrBruto; })),
      vlrLiquidoConciliado: round2(soma(conciliados, function (i) { return i.transacao.vlrLiquido; })),
      vlrTarifaConciliado: round2(soma(conciliados, function (i) { return i.transacao.tarifa || 0; }))
    };

    return {
      conciliados: conciliados,
      divergentes: divergentes,
      naoEncontrados: naoEncontrados,
      titulosSemMatch: titulosSemMatch,
      resumo: resumo
    };
  }

  function soma(arr, f) { return (arr || []).reduce(function (s, x) { return s + (f(x) || 0); }, 0); }
  function round2(n) { return Math.round((n || 0) * 100) / 100; }
  function fmt(n) { return (n == null ? '-' : Number(n).toFixed(2)); }

  var API = {
    conciliar: conciliar,
    indexarTitulos: indexarTitulos,
    chave: chave,
    DEFAULTS: DEFAULTS
  };
  global.CieloMatching = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

})(typeof window !== 'undefined' ? window : this);


/* ---- src/js/sankhya.service.js ---- */
/**
 * sankhya.service.js
 * ---------------------------------------------------------------------------
 * Camada de integracao com o Sankhya usando SOMENTE as APIs de entidade:
 *
 *      CRUDServiceProvider.loadRecords   -> busca de titulos (entidade Financeiro)
 *      DatasetSP.save                    -> gravacao/baixa (datasave)
 *
 * NAO usa DbExplorerSP.executeQuery (decisao do projeto).
 *
 * As chamadas usam o gateway JSON padrao do Sankhya:
 *      POST /mge/service.sbr?serviceName=<svc>&outputType=json
 * A sessao e autenticada pelo cookie JSESSIONID (mesma origem da tela JSP),
 * portanto nao e necessario enviar credenciais manualmente.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var CONFIG = {
    // Base do gateway. Em alguns ambientes e '/mgecom/service.sbr'.
    gateway: '/mge/service.sbr',

    // Entidade do financeiro no dicionario Sankhya.
    entidade: 'Financeiro',

    // ----- Mapeamento de campos (AJUSTE conforme seu dicionario) --------------
    campos: {
      pk:            'NUFIN',        // chave primaria do titulo
      nsu:           'AD_NSU',       // campo customizado com o NSU da Cielo
      dtVenc:        'DTVENC',       // vencimento (usado na chave de conciliacao)
      desdobramento: 'DSDBLES',      // numero do desdobramento/parcela
      valor:         'VLRDESDOB',    // valor do desdobramento
      recDesp:       'RECDESP',      // 1 = receita / -1 = despesa
      dhBaixa:       'DHBAIXA',      // data/hora da baixa (null = em aberto)
      provisao:      'PROVISAO'      // 'S' = provisao (nao baixado)
    },

    // Campos que a baixa/conciliacao ira gravar via datasave.
    // >>> CONFIRMAR com o padrao de baixa da sua expertise (.claude/templates).
    baixa: {
      // Campo(s) marcados na conciliacao. Exemplo mais comum: gravar a data de
      // baixa e um flag de conciliado. Ajuste os nomes conforme seu dicionario.
      campoDhBaixa:      'DHBAIXA',        // recebe a data de pagamento (dd/MM/aaaa HH:mm:ss)
      campoConciliado:   'AD_CONCILIADO',  // flag customizado 'S'
      campoObs:          'OBSERVACAO'      // observacao opcional
    }
  };

  // -------------------------------------------------------------------------
  // Nucleo: chamada ao gateway JSON
  // -------------------------------------------------------------------------
  function invoke(serviceName, requestBody) {
    var url = CONFIG.gateway + '?serviceName=' + encodeURIComponent(serviceName) +
              '&outputType=json&mgeSession=' + (global.MGESESSION || '');
    var payload = { serviceName: serviceName, requestBody: requestBody };

    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.withCredentials = true; // envia o cookie de sessao
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (xhr.status < 200 || xhr.status >= 300) {
          return reject(new Error('HTTP ' + xhr.status + ' em ' + serviceName));
        }
        var resp;
        try { resp = JSON.parse(xhr.responseText); }
        catch (e) { return reject(new Error('Resposta nao-JSON de ' + serviceName)); }
        // status "1" = sucesso; "0"/outro = erro.
        if (resp.status && String(resp.status) !== '1') {
          return reject(new Error(decodeMsg(resp.statusMessage) || ('Erro em ' + serviceName)));
        }
        resolve(resp.responseBody || {});
      };
      xhr.onerror = function () { reject(new Error('Falha de rede em ' + serviceName)); };
      xhr.send(JSON.stringify(payload));
    });
  }

  function decodeMsg(m) {
    if (!m) return null;
    try { return decodeURIComponent(escape(atob(m))); } catch (e) { return m; }
  }

  // -------------------------------------------------------------------------
  // loadRecords: busca de titulos do Financeiro
  // -------------------------------------------------------------------------
  /**
   * Busca titulos em aberto para um conjunto de NSUs.
   * @param {Array<String>} nsus  lista de NSU (AD_NSU) a procurar
   * @param {Object} [opts] { somenteAbertos:true }
   * @returns {Promise<Array>} titulos normalizados p/ o matching
   */
  function buscarTitulos(nsus, opts) {
    opts = opts || {};
    var C = CONFIG.campos;
    var listaCampos = [C.pk, C.nsu, C.dtVenc, C.desdobramento, C.valor, C.recDesp, C.dhBaixa, C.provisao];

    // Monta expressao: AD_NSU IN (?,?,...) [AND DHBAIXA IS NULL]
    var uniq = dedup((nsus || []).map(String));
    var placeholders = uniq.map(function () { return '?'; }).join(',');
    var expr = 'this.' + C.nsu + ' IN (' + placeholders + ')';
    if (opts.somenteAbertos !== false) {
      expr += ' AND this.' + C.dhBaixa + ' IS NULL';
    }
    var params = uniq.map(function (v) { return { '
</script>
</body>
</html>
: v, type: 'S' }; });

    var requestBody = {
      dataSet: {
        rootEntity: CONFIG.entidade,
        includePresentationFields: 'N',
        offsetPage: '0',
        criteria: { expression: { '
</script>
</body>
</html>
: expr }, parameter: params },
        entity: { fieldset: { list: listaCampos.join(',') } }
      }
    };

    return invoke('CRUDServiceProvider.loadRecords', requestBody)
      .then(function (rb) { return normalizarTitulos(rb, listaCampos); });
  }

  /** Converte a resposta do loadRecords em objetos usados pelo matching. */
  function normalizarTitulos(responseBody, listaCampos) {
    var ent = responseBody && responseBody.entities;
    if (!ent) return [];
    // ordem dos campos vem do metadata; se ausente, usa a lista solicitada.
    var nomes = extrairNomesCampos(ent) || listaCampos;
    var registros = ent.entity;
    if (!registros) return [];
    if (!Array.isArray(registros)) registros = [registros];

    var C = CONFIG.campos;
    return registros.map(function (rec) {
      var val = {};
      nomes.forEach(function (nome, i) {
        var cell = rec['f' + i];
        val[nome] = cell && typeof cell === 'object' ? cell['
</script>
</body>
</html>
] : cell;
      });
      return {
        nufin:         val[C.pk],
        adNsu:         val[C.nsu] != null ? String(val[C.nsu]).trim() : null,
        dtVenc:        brToISO(val[C.dtVenc]),
        desdobramento: val[C.desdobramento] != null ? parseInt(val[C.desdobramento], 10) : null,
        vlrDesdob:     num(val[C.valor]),
        recDesp:       val[C.recDesp],
        dhBaixa:       val[C.dhBaixa] || null,
        _raw:          val
      };
    });
  }

  function extrairNomesCampos(ent) {
    try {
      var f = ent.metadata.fields.field;
      if (!Array.isArray(f)) f = [f];
      return f.map(function (x) { return x.name; });
    } catch (e) { return null; }
  }

  // -------------------------------------------------------------------------
  // DatasetSP.save (datasave): baixa / conciliacao
  // -------------------------------------------------------------------------
  /**
   * Grava a baixa/conciliacao de um titulo via datasave.
   * @param {Object} item  item conciliado { titulo:{nufin}, transacao:{pagamento} }
   * @returns {Promise}
   */
  function baixarTitulo(item) {
    var B = CONFIG.baixa;
    var C = CONFIG.campos;
    var nufin = item.titulo.nufin;

    // Campos a atualizar (index 0 = pk).
    var fields = [C.pk];
    var values = {};
    var i = 1;

    if (B.campoDhBaixa) {
      fields.push(B.campoDhBaixa);
      values[i++] = isoToBRDateTime(item.transacao.pagamento);
    }
    if (B.campoConciliado) {
      fields.push(B.campoConciliado);
      values[i++] = 'S';
    }
    if (B.campoObs && item.obs) {
      fields.push(B.campoObs);
      values[i++] = item.obs;
    }

    var requestBody = {
      entityName: CONFIG.entidade,
      standAlone: false,
      fields: fields,
      records: [ { pk: buildPk(C.pk, nufin), values: values } ]
    };

    return invoke('DatasetSP.save', requestBody);
  }

  /** Executa a baixa de varios itens em sequencia, agregando erros. */
  function baixarLote(itens, onProgress) {
    var ok = [], erros = [];
    var seq = Promise.resolve();
    (itens || []).forEach(function (item, i) {
      seq = seq.then(function () {
        return baixarTitulo(item)
          .then(function () { ok.push(item); })
          .catch(function (e) { erros.push({ item: item, erro: e.message }); })
          .then(function () { if (onProgress) onProgress(i + 1, itens.length, item); });
      });
    });
    return seq.then(function () { return { ok: ok, erros: erros }; });
  }

  function buildPk(campoPk, valor) { var o = {}; o[campoPk] = String(valor); return o; }

  // -------------------------------------------------------------------------
  // Helpers de data/numero
  // -------------------------------------------------------------------------
  function num(v) {
    if (v == null || v === '') return null;
    var s = String(v).replace(/\./g, '').replace(',', '.');
    // se ja vier com ponto decimal simples, o replace acima quebra; trata ambos:
    var n = parseFloat(String(v).indexOf(',') > -1 ? s : v);
    return isNaN(n) ? null : Math.round(n * 100) / 100;
  }
  function brToISO(v) {
    if (!v) return null;
    var m = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? m[3] + '-' + m[2] + '-' + m[1] : String(v).substr(0, 10);
  }
  function isoToBRDateTime(iso) {
    if (!iso) return null;
    var p = iso.split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] + ' 00:00:00' : iso;
  }
  function dedup(arr) {
    var seen = {}, out = [];
    (arr || []).forEach(function (x) { if (!seen[x]) { seen[x] = 1; out.push(x); } });
    return out;
  }

  var API = {
    CONFIG: CONFIG,
    invoke: invoke,
    buscarTitulos: buscarTitulos,
    baixarTitulo: baixarTitulo,
    baixarLote: baixarLote,
    _normalizarTitulos: normalizarTitulos
  };
  global.SankhyaService = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

})(typeof window !== 'undefined' ? window : this);


/* ---- src/js/conciliacao.app.js ---- */
/**
 * conciliacao.app.js
 * ---------------------------------------------------------------------------
 * Orquestrador da tela de Conciliacao de Cartoes (CIELO x Sankhya).
 * Liga: upload da planilha -> parser -> loadRecords -> matching -> grid -> datasave.
 *
 * Depende de (carregados na pagina):
 *   - XLSX (SheetJS)
 *   - CieloParser      (planilha.parser.js)
 *   - CieloMatching    (matching.js)
 *   - SankhyaService   (sankhya.service.js)
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var estado = {
    transacoes: [],
    resultado: null,
    arquivoNome: null
  };

  function $(id) { return document.getElementById(id); }
  function money(n) {
    return (n == null ? '-' : Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  }
  function setStatus(msg, tipo) {
    var el = $('cc-status');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'cc-status' + (tipo ? ' cc-' + tipo : '');
  }

  // -------------------------------------------------------------------------
  // 1) Ler planilha selecionada
  // -------------------------------------------------------------------------
  function onArquivoSelecionado(input) {
    var file = input.files && input.files[0];
    if (!file) return;
    estado.arquivoNome = file.name;
    setStatus('Lendo planilha "' + file.name + '"...', 'info');

    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var res = CieloParser.parseWorkbook(e.target.result, {});
        estado.transacoes = res.transacoes;
        setStatus('Planilha lida: ' + res.transacoes.length + ' transacoes (' +
                  res.descartadas + ' linhas ignoradas) — aba "' + res.aba + '".', 'ok');
        $('cc-btn-conciliar').disabled = res.transacoes.length === 0;
        renderResumoPlanilha(res);
      } catch (err) {
        setStatus('Erro ao ler planilha: ' + err.message, 'erro');
      }
    };
    reader.onerror = function () { setStatus('Falha ao ler o arquivo.', 'erro'); };
    reader.readAsArrayBuffer(file);
  }

  function renderResumoPlanilha(res) {
    var tbody = $('cc-resumo-body');
    if (!tbody) return;
    var bruto = res.transacoes.reduce(function (s, t) { return s + (t.vlrBruto || 0); }, 0);
    var liq = res.transacoes.reduce(function (s, t) { return s + (t.vlrLiquido || 0); }, 0);
    tbody.innerHTML =
      '<tr><td>Transacoes lidas</td><td>' + res.transacoes.length + '</td></tr>' +
      '<tr><td>Valor bruto total</td><td>R$ ' + money(bruto) + '</td></tr>' +
      '<tr><td>Valor liquido total</td><td>R$ ' + money(liq) + '</td></tr>';
    $('cc-resumo-box').style.display = 'block';
  }

  // -------------------------------------------------------------------------
  // 2) Conciliar (loadRecords + matching)
  // -------------------------------------------------------------------------
  function conciliar() {
    if (!estado.transacoes.length) { setStatus('Selecione uma planilha primeiro.', 'erro'); return; }
    setStatus('Buscando titulos no Sankhya (loadRecords)...', 'info');
    $('cc-btn-conciliar').disabled = true;

    var nsus = estado.transacoes.map(function (t) { return t.nsu; }).filter(Boolean);

    SankhyaService.buscarTitulos(nsus, { somenteAbertos: true })
      .then(function (titulos) {
        setStatus('Titulos encontrados: ' + titulos.length + '. Conciliando...', 'info');
        var resultado = CieloMatching.conciliar(estado.transacoes, titulos, {
          toleranciaValor: parseFloat(($('cc-tolerancia') || {}).value) || 0.02
        });
        estado.resultado = resultado;
        renderResultado(resultado);
        setStatus('Conciliacao concluida.', 'ok');
      })
      .catch(function (err) {
        setStatus('Erro ao buscar titulos: ' + err.message, 'erro');
      })
      .then(function () { $('cc-btn-conciliar').disabled = false; });
  }

  // -------------------------------------------------------------------------
  // 3) Render resultado
  // -------------------------------------------------------------------------
  function renderResultado(r) {
    var res = r.resumo;
    $('cc-kpi').innerHTML =
      kpi('Conciliados', res.conciliados, 'ok') +
      kpi('Divergentes', res.divergentes, 'warn') +
      kpi('Nao encontrados', res.naoEncontrados, 'erro') +
      kpi('Titulos sem match', res.titulosSemMatch, 'muted');

    var linhas = [];
    r.conciliados.forEach(function (i) { linhas.push(linhaItem(i, 'CONCILIADO', true)); });
    r.divergentes.forEach(function (i) { linhas.push(linhaItem(i, i.motivo || 'DIVERGENCIA', false)); });
    r.naoEncontrados.forEach(function (n) { linhas.push(linhaNaoEncontrado(n)); });

    $('cc-grid-body').innerHTML = linhas.join('');
    $('cc-resultado-box').style.display = 'block';
    $('cc-btn-baixar').disabled = res.conciliados === 0;
    $('cc-btn-exportar').disabled = false;

    // guarda selecao "todos" ligada
    var chk = $('cc-check-todos');
    if (chk) chk.checked = true;
  }

  function kpi(label, valor, cls) {
    return '<div class="cc-kpi-card cc-' + cls + '"><div class="cc-kpi-num">' + valor +
           '</div><div class="cc-kpi-label">' + label + '</div></div>';
  }

  function linhaItem(i, statusTxt, podeBaixar) {
    var tx = i.transacao, ti = i.titulo;
    return '<tr class="cc-row-' + (podeBaixar ? 'ok' : 'warn') + '">' +
      '<td>' + (podeBaixar ? '<input type="checkbox" class="cc-sel" data-nufin="' + ti.nufin + '" checked>' : '') + '</td>' +
      '<td>' + safe(tx.nsu) + '</td>' +
      '<td>' + safe(tx.bandeira) + '</td>' +
      '<td>' + safe(tx.desdobramento) + '/' + safe(tx.qtParcelas) + '</td>' +
      '<td>' + brDate(tx.pagamento) + '</td>' +
      '<td class="cc-r">R$ ' + money(tx.vlrBruto) + '</td>' +
      '<td class="cc-r">R$ ' + money(tx.vlrLiquido) + '</td>' +
      '<td>' + safe(ti.nufin) + '</td>' +
      '<td class="cc-r">R$ ' + money(ti.vlrDesdob) + '</td>' +
      '<td class="cc-status-cell">' + safe(statusTxt) + '</td>' +
      '</tr>';
  }

  function linhaNaoEncontrado(n) {
    var tx = n.transacao;
    return '<tr class="cc-row-erro">' +
      '<td></td>' +
      '<td>' + safe(tx.nsu) + '</td>' +
      '<td>' + safe(tx.bandeira) + '</td>' +
      '<td>' + safe(tx.desdobramento) + '/' + safe(tx.qtParcelas) + '</td>' +
      '<td>' + brDate(tx.pagamento) + '</td>' +
      '<td class="cc-r">R$ ' + money(tx.vlrBruto) + '</td>' +
      '<td class="cc-r">R$ ' + money(tx.vlrLiquido) + '</td>' +
      '<td>-</td><td>-</td>' +
      '<td class="cc-status-cell">TITULO NAO ENCONTRADO</td>' +
      '</tr>';
  }

  // -------------------------------------------------------------------------
  // 4) Baixar (datasave) os selecionados
  // -------------------------------------------------------------------------
  function baixarSelecionados() {
    if (!estado.resultado) return;
    var selecionados = coletarSelecionados();
    if (!selecionados.length) { setStatus('Nenhum titulo selecionado para baixa.', 'erro'); return; }

    if (!confirm('Confirmar a BAIXA/CONCILIACAO de ' + selecionados.length + ' titulo(s) no Sankhya?')) return;

    setStatus('Efetuando baixa (datasave) de ' + selecionados.length + ' titulo(s)...', 'info');
    $('cc-btn-baixar').disabled = true;

    SankhyaService.baixarLote(selecionados, function (feito, total) {
      setStatus('Baixando... ' + feito + '/' + total, 'info');
    }).then(function (r) {
      if (r.erros.length === 0) {
        setStatus('Baixa concluida com sucesso: ' + r.ok.length + ' titulo(s).', 'ok');
      } else {
        setStatus('Baixa parcial: ' + r.ok.length + ' ok, ' + r.erros.length + ' com erro. Veja o console.', 'warn');
        console.error('[Conciliacao] Erros na baixa:', r.erros);
      }
      marcarBaixados(r.ok);
    }).catch(function (e) {
      setStatus('Erro na baixa: ' + e.message, 'erro');
    }).then(function () { $('cc-btn-baixar').disabled = false; });
  }

  function coletarSelecionados() {
    var checks = document.querySelectorAll('.cc-sel:checked');
    var mapNufin = {};
    estado.resultado.conciliados.forEach(function (i) { mapNufin[i.titulo.nufin] = i; });
    var out = [];
    Array.prototype.forEach.call(checks, function (c) {
      var item = mapNufin[c.getAttribute('data-nufin')];
      if (item) out.push(item);
    });
    return out;
  }

  function marcarBaixados(itens) {
    var set = {};
    itens.forEach(function (i) { set[i.titulo.nufin] = true; });
    document.querySelectorAll('.cc-sel').forEach(function (c) {
      if (set[c.getAttribute('data-nufin')]) {
        c.checked = false; c.disabled = true;
        var cell = c.closest('tr').querySelector('.cc-status-cell');
        if (cell) cell.textContent = 'BAIXADO';
      }
    });
  }

  // -------------------------------------------------------------------------
  // 5) Exportar resultado (CSV)
  // -------------------------------------------------------------------------
  function exportarCSV() {
    if (!estado.resultado) return;
    var r = estado.resultado;
    var linhas = [['NSU', 'BANDEIRA', 'DESD', 'QTPAR', 'DTPAGAMENTO', 'VLRBRUTO', 'VLRLIQUIDO', 'NUFIN', 'VLRTITULO', 'STATUS'].join(';')];
    function add(i, st) {
      var tx = i.transacao, ti = i.titulo || {};
      linhas.push([tx.nsu, tx.bandeira, tx.desdobramento, tx.qtParcelas, brDate(tx.pagamento),
        n(tx.vlrBruto), n(tx.vlrLiquido), ti.nufin || '', n(ti.vlrDesdob), st].join(';'));
    }
    r.conciliados.forEach(function (i) { add(i, 'CONCILIADO'); });
    r.divergentes.forEach(function (i) { add(i, 'DIVERGENCIA'); });
    r.naoEncontrados.forEach(function (x) { add({ transacao: x.transacao }, 'NAO_ENCONTRADO'); });

    var blob = new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'conciliacao_cielo_' + (estado.arquivoNome || 'resultado').replace(/\.[^.]+$/, '') + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }

  // -------------------------------------------------------------------------
  // Helpers de exibicao
  // -------------------------------------------------------------------------
  function safe(v) { return v == null ? '-' : String(v).replace(/[<>&]/g, ''); }
  function brDate(iso) { if (!iso) return '-'; var p = iso.split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }
  function n(v) { return v == null ? '' : String(v).replace('.', ','); }

  function toggleTodos(chk) {
    document.querySelectorAll('.cc-sel:not(:disabled)').forEach(function (c) { c.checked = chk.checked; });
  }

  var API = {
    onArquivoSelecionado: onArquivoSelecionado,
    conciliar: conciliar,
    baixarSelecionados: baixarSelecionados,
    exportarCSV: exportarCSV,
    toggleTodos: toggleTodos,
    _estado: estado
  };
  global.ConciliacaoApp = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

})(typeof window !== 'undefined' ? window : this);

</script>
</body>
</html>
