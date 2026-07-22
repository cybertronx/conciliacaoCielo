#!/usr/bin/env node
/**
 * build.js
 * ---------------------------------------------------------------------------
 * Monta o arquivo deployavel dist/conciliacaoCielo.jsp a partir de:
 *   - src/jsp/conciliacaoCielo.template.jsp   (shell + UI)
 *   - src/css/conciliacao.css                 (estilo -> @@INCLUDE_CSS@@)
 *   - src/js/*.js (na ordem)                  (logica -> @@INCLUDE_MODULES@@)
 *
 * Assim os modulos ficam versionados/testaveis em src/js e a tela final
 * continua sendo um unico .jsp auto-contido, no padrao Sankhya.
 *
 * Uso:  node build.js
 * ---------------------------------------------------------------------------
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const OUT_DIR = path.join(ROOT, 'dist');
const template = path.join(ROOT, 'src/jsp/conciliacaoCielo.template.jsp');
const css = path.join(ROOT, 'src/css/conciliacao.css');

// Ordem de carga importa (dependencias antes do orquestrador).
const MODULOS = [
  'src/js/planilha.parser.js',
  'src/js/matching.js',
  'src/js/sankhya.service.js',
  'src/js/conciliacao.app.js'
];

function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }

function main() {
  let jsp = fs.readFileSync(template, 'utf8');

  const cssTxt = fs.readFileSync(css, 'utf8');
  const modsTxt = MODULOS.map(function (m) {
    return '/* ---- ' + m + ' ---- */\n' + read(m);
  }).join('\n\n');

  jsp = jsp.replace('/* @@INCLUDE_CSS@@ */', cssTxt);
  jsp = jsp.replace('/* @@INCLUDE_MODULES@@ */', modsTxt);

  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, 'conciliacaoCielo.jsp');
  fs.writeFileSync(out, jsp, 'utf8');
  console.log('OK -> ' + out + ' (' + jsp.length + ' bytes)');
}

main();
