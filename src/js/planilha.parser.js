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
