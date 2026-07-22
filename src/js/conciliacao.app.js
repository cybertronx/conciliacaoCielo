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
