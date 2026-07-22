#!/usr/bin/env node
/**
 * Testes unitarios (Node puro, sem dependencias).
 * Uso: node tests/run.test.js
 */
'use strict';
const assert = require('assert');
const parser = require('../assets/js/conciliacao.parser.js');
const matching = require('../assets/js/conciliacao.matching.js');

let passed = 0, failed = 0;
function test(nome, fn) {
  try { fn(); passed++; console.log('  ok  - ' + nome); }
  catch (e) { failed++; console.log('  FAIL- ' + nome + '\n        ' + e.message); }
}

// -------------------- parser: helpers --------------------
test('toNumber aceita pt-BR e US', function () {
  assert.strictEqual(parser._toNumber('1.234,56'), 1234.56);
  assert.strictEqual(parser._toNumber('141.06'), 141.06);
  assert.strictEqual(parser._toNumber(144), 144);
  assert.strictEqual(parser._toNumber('R$ 2.900,00'), 2900);
  assert.strictEqual(parser._toNumber(''), null);
});

test('toISODate converte dd/mm/aaaa e serial Excel', function () {
  assert.strictEqual(parser._toISODate('20/07/2026'), '2026-07-20');
  assert.strictEqual(parser._toISODate('19/06/2026'), '2026-06-19');
  // 46220 ~ 2026-07-13 (serial Excel) - apenas confere formato
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(parser._toISODate(46220)));
});

test('toNSU remove .0 e normaliza', function () {
  assert.strictEqual(parser._toNSU(806955.0), '806955');
  assert.strictEqual(parser._toNSU('91056'), '91056');
  assert.strictEqual(parser._toNSU(''), null);
});

test('normalizarBandeira mapeia dominio', function () {
  assert.strictEqual(parser._normalizarBandeira('Mastercard'), 'MASTERCARD');
  assert.strictEqual(parser._normalizarBandeira('American Express'), 'AMEX');
  assert.strictEqual(parser._normalizarBandeira('Visa'), 'VISA');
  assert.strictEqual(parser._normalizarBandeira('Elo'), 'ELO');
});

// -------------------- parser: parseMatrix --------------------
test('parseMatrix ignora linhas sem NSU/valor e mapeia campos', function () {
  const rows = [
    ['VENDA','PAGAMENTO','BANDEIRA','NSU','PEDIDO | NF','PARCEIRO','DESD.','QT PAR','VLR BRUTO','TARIFA','VLR LÍQUIDO','VLR TOTAL VENDA','MODALIDADE'],
    ['19/06/2026','20/07/2026','Mastercard',91056,'838682',null,1,5,427.32,-9.53,417.79,2136.60,'Link de pagamento'],
    [null,null,null,null,null,null,null,null,null,null,null,null,null], // separador
    ['19/06/2026','20/07/2026','Visa',806955,null,null,2,2,144,-2.94,141.06,288,'Aluguel']
  ];
  const res = parser.parseMatrix(rows);
  assert.strictEqual(res.transacoes.length, 2);
  assert.strictEqual(res.descartadas, 1);
  const t = res.transacoes[0];
  assert.strictEqual(t.nsu, '91056');
  assert.strictEqual(t.bandeira, 'MASTERCARD');
  assert.strictEqual(t.desdobramento, 1);
  assert.strictEqual(t.qtParcelas, 5);
  assert.strictEqual(t.vlrBruto, 427.32);
  assert.strictEqual(t.pagamento, '2026-07-20');
});

test('parseMatrix calcula liquido quando ausente', function () {
  const rows = [
    ['BANDEIRA','NSU','DESD.','QT PAR','VLR BRUTO','TARIFA','VLR LÍQUIDO'],
    ['Visa',12345,1,1,100.00,-2.25,null]
  ];
  const res = parser.parseMatrix(rows);
  assert.strictEqual(res.transacoes[0].vlrLiquido, 97.75);
});

// -------------------- matching --------------------
function tx(nsu, pag, desd, bruto) {
  return { nsu: String(nsu), pagamento: pag, desdobramento: desd, qtParcelas: 5, vlrBruto: bruto, vlrLiquido: bruto, tarifa: 0, bandeira: 'VISA' };
}
function tit(nufin, nsu, dtVenc, desd, vlr) {
  return { nufin: nufin, adNsu: String(nsu), dtVenc: dtVenc, desdobramento: desd, vlrDesdob: vlr, recDesp: '1' };
}

test('conciliar casa por NSU+DTVENC+DESD', function () {
  const transacoes = [ tx(91056, '2026-07-20', 1, 427.32) ];
  const titulos = [ tit(1001, 91056, '2026-07-20', 1, 427.32) ];
  const r = matching.conciliar(transacoes, titulos);
  assert.strictEqual(r.conciliados.length, 1);
  assert.strictEqual(r.conciliados[0].titulo.nufin, 1001);
  assert.strictEqual(r.resumo.naoEncontrados, 0);
});

test('conciliar marca divergencia de valor fora da tolerancia', function () {
  const transacoes = [ tx(91056, '2026-07-20', 1, 427.32) ];
  const titulos = [ tit(1001, 91056, '2026-07-20', 1, 420.00) ];
  const r = matching.conciliar(transacoes, titulos, { toleranciaValor: 0.02 });
  assert.strictEqual(r.conciliados.length, 0);
  assert.strictEqual(r.divergentes.length, 1);
});

test('conciliar reporta nao encontrado quando falta titulo', function () {
  const transacoes = [ tx(99999, '2026-07-20', 1, 10) ];
  const r = matching.conciliar(transacoes, []);
  assert.strictEqual(r.naoEncontrados.length, 1);
});

test('conciliar nao reutiliza o mesmo titulo', function () {
  const transacoes = [ tx(91056, '2026-07-20', 1, 100), tx(91056, '2026-07-20', 1, 100) ];
  const titulos = [ tit(1001, 91056, '2026-07-20', 1, 100) ];
  const r = matching.conciliar(transacoes, titulos);
  assert.strictEqual(r.conciliados.length, 1);
  assert.strictEqual(r.naoEncontrados.length, 1);
});

test('conciliar escolhe titulo de menor diferenca de valor', function () {
  const transacoes = [ tx(91056, '2026-07-20', 1, 100.00) ];
  const titulos = [ tit(1001, 91056, '2026-07-20', 1, 105.00), tit(1002, 91056, '2026-07-20', 1, 100.01) ];
  const r = matching.conciliar(transacoes, titulos, { toleranciaValor: 0.02 });
  assert.strictEqual(r.conciliados.length, 1);
  assert.strictEqual(r.conciliados[0].titulo.nufin, 1002);
});

console.log('\n' + passed + ' passaram, ' + failed + ' falharam.');
process.exit(failed ? 1 : 0);
