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
