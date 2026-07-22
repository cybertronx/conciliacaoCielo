/**
 * conciliacao.matching.js
 * ---------------------------------------------------------------------------
 * Conciliacao entre as transacoes da CIELO e os titulos do Sankhya (TGFFIN).
 * Chave: AD_NSU (+ DTVENC/DESDOBRAMENTO opcionais). Valor bruto = validacao.
 * Modulo puro. Expoe window.CieloMatching. Testavel em Node.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var DEFAULTS = {
    toleranciaValor: 0.02,
    compararDtVenc: true,  // preferência de ranking (não filtro)
    compararDesd: true     // preferência de ranking (não filtro)
  };

  function eqDesd(a, b) {
    if (a == null || b == null) return false;
    var na = String(a).trim(), nb = String(b).trim();
    if (na === nb) return true;
    var ia = parseInt(na, 10), ib = parseInt(nb, 10);
    return !isNaN(ia) && ia === ib;
  }

  // Penalidade p/ ordenar candidatos do mesmo NSU (menor = melhor):
  // prioriza DTVENC igual, depois desdobramento igual, e só desempata pelo valor.
  function penalidade(t, tx, opts, alvo) {
    var p = 0;
    if (opts.compararDtVenc) p += (t.dtVenc && tx.pagamento && t.dtVenc === tx.pagamento) ? 0 : 4;
    if (opts.compararDesd)   p += eqDesd(t.desdobramento, tx.desdobramento) ? 0 : 2;
    p += Math.min(Math.abs((t.vlrDesdob || 0) - alvo), 999) / 1000; // < 1: só desempata
    return p;
  }

  function indexarPorNsu(titulos) {
    var idx = {};
    (titulos || []).forEach(function (t) {
      var k = String(t.adNsu == null ? '' : t.adNsu).trim();
      (idx[k] = idx[k] || []).push(t);
    });
    return idx;
  }

  function conciliar(transacoes, titulos, opts) {
    opts = assign({}, DEFAULTS, opts || {});
    // Âncora = NSU. Se existe título com o NSU, localiza; DTVENC/desdobramento
    // apenas escolhem QUAL parcela (ranking). Evita "não encontrado" por data.
    var idx = indexarPorNsu(titulos);
    var usados = {};

    var conciliados = [], divergentes = [], naoEncontrados = [];

    (transacoes || []).forEach(function (tx) {
      var k = String(tx.nsu == null ? '' : tx.nsu).trim();
      var candidatos = (idx[k] || []).filter(function (t) { return !usados[t.nufin]; });

      if (!candidatos.length) {
        naoEncontrados.push({ transacao: tx, motivo: 'TITULO_NAO_ENCONTRADO', chave: k });
        return;
      }

      var alvo = tx.vlrBruto;
      candidatos = candidatos.slice().sort(function (a, b) {
        return penalidade(a, tx, opts, alvo) - penalidade(b, tx, opts, alvo);
      });
      var titulo = candidatos[0];
      var difValor = round2(Math.abs((titulo.vlrDesdob || 0) - alvo));
      usados[titulo.nufin] = true;

      var item = { transacao: tx, titulo: titulo, chave: k, difValor: difValor };
      if (difValor <= opts.toleranciaValor) {
        item.status = 'CONCILIADO';
        conciliados.push(item);
      } else {
        item.status = 'DIVERGENCIA_VALOR';
        item.motivo = 'Valor planilha ' + fmt(alvo) + ' x titulo ' + fmt(titulo.vlrDesdob);
        divergentes.push(item);
      }
    });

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

    return { conciliados: conciliados, divergentes: divergentes, naoEncontrados: naoEncontrados,
             titulosSemMatch: titulosSemMatch, resumo: resumo };
  }

  function assign(t) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i]; if (!s) continue;
      for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) t[k] = s[k];
    }
    return t;
  }
  function soma(arr, f) { return (arr || []).reduce(function (s, x) { return s + (f(x) || 0); }, 0); }
  function round2(n) { return Math.round((n || 0) * 100) / 100; }
  function fmt(n) { return (n == null ? '-' : Number(n).toFixed(2)); }

  var API = { conciliar: conciliar, indexarPorNsu: indexarPorNsu, eqDesd: eqDesd, DEFAULTS: DEFAULTS };
  global.CieloMatching = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

})(typeof window !== 'undefined' ? window : this);
