/**
 * conciliacao.parser.js
 * ---------------------------------------------------------------------------
 * Leitura e normalizacao da planilha de recebiveis/antecipacao da CIELO.
 * Depende do SheetJS (XLSX) carregado na pagina.
 * Modulo puro (sem Sankhya). Expoe window.CieloParser. Testavel em Node.
 *
 * Regras confirmadas na analise da planilha modelo:
 *   - Cada linha e um DESDOBRAMENTO (coluna DESD. = numero da parcela, 1..N).
 *   - QT PAR = total de parcelas da venda.
 *   - VLR BRUTO * QT PAR = VLR TOTAL VENDA ; VLR LIQUIDO = VLR BRUTO + TARIFA.
 *   - Linhas de subtotal/vazias (sem NSU/valor) sao descartadas.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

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
    vlrLiquido:   ['VLR LIQUIDO', 'VALOR LIQUIDO', 'LIQUIDO'],
    vlrTotalVenda:['VLR TOTAL VENDA', 'VALOR TOTAL VENDA', 'TOTAL VENDA'],
    modalidade:   ['MODALIDADE'],
    taxaAntecip:  ['TAXA ANTECIPACAO']
  };

  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/\s+/g, ' ').trim();
  }

  function toNumber(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return Math.round(v * 100) / 100;
    var s = String(v).trim().replace(/[R$\s]/g, '');
    if (s.indexOf(',') > -1) s = s.replace(/\./g, '').replace(',', '.');
    var n = parseFloat(s);
    return isNaN(n) ? null : Math.round(n * 100) / 100;
  }

  function toISODate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isoFromParts(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number') {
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

  function isoToBR(iso) {
    if (!iso) return null;
    var p = iso.split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso;
  }

  function toNSU(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return String(Math.round(v));
    return String(v).trim().replace(/\.0+$/, '');
  }

  function findCol(headerNorm, aliases) {
    for (var i = 0; i < aliases.length; i++) {
      var idx = headerNorm.indexOf(norm(aliases[i]));
      if (idx > -1) return idx;
    }
    return -1;
  }

  function buildIndex(headerRow) {
    var headerNorm = headerRow.map(norm);
    var idx = {};
    Object.keys(COLMAP).forEach(function (k) { idx[k] = findCol(headerNorm, COLMAP[k]); });
    return idx;
  }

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

  function parseWorkbook(arrayBuffer, opts) {
    opts = opts || {};
    if (typeof XLSX === 'undefined') throw new Error('SheetJS (XLSX) nao carregado na pagina.');
    var wb = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
    var sheetName = escolherAba(wb, opts.sheet);
    var ws = wb.Sheets[sheetName];
    var rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    var res = parseMatrix(rows);
    res.aba = sheetName;
    res.abasDisponiveis = wb.SheetNames;
    return res;
  }

  function escolherAba(wb, preferida) {
    if (preferida != null) {
      if (typeof preferida === 'number') return wb.SheetNames[preferida];
      if (wb.SheetNames.indexOf(preferida) > -1) return preferida;
    }
    for (var i = 0; i < wb.SheetNames.length; i++) {
      var ws = wb.Sheets[wb.SheetNames[i]];
      var head = XLSX.utils.sheet_to_json(ws, { header: 1, range: 0 })[0] || [];
      if (head.map(norm).indexOf('NSU') > -1) return wb.SheetNames[i];
    }
    return wb.SheetNames[0];
  }

  var API = {
    parseWorkbook: parseWorkbook,
    parseMatrix: parseMatrix,
    _toNumber: toNumber,
    _toISODate: toISODate,
    _isoToBR: isoToBR,
    _toNSU: toNSU,
    _normalizarBandeira: normalizarBandeira
  };
  global.CieloParser = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

})(typeof window !== 'undefined' ? window : this);
