#!/usr/bin/env node
// Revisión del validador SOLO del diff nuevo (FOCO 23 · 1, dueño 20-12 17:38/17:39 MX): busca en docs/APROBACIONES.md el último
// CONFIRMADO del ítem y muestra `git diff <sha_conf>..<sha_nuevo>`. Sin CONF previo del ítem: error (no se revisa el ítem entero a ciegas;
// el primer CONF es del diseño/código completo y se pide con --primero).
// Uso: node tools/conf_diff.cjs <ítem tal como sale en APROBACIONES, p. ej. «F1/#64»> <sha_nuevo> [-- rutas]   |   --primero <base> <sha>
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function ultimoConf(texto, item) {
  const lineas = texto.split('\n').filter((l) => l.includes(item) && /CONFIRMADO/.test(l));
  if (!lineas.length) return null;
  const l = lineas[lineas.length - 1];
  const d = /diff\s+[0-9a-f]{7,40}\.\.([0-9a-f]{7,40})/.exec(l);
  if (d) return d[1];
  const resto = l.slice(l.indexOf(item) + item.length);
  const s = /\b([0-9a-f]{7,40})\b/.exec(resto);
  return s ? s[1] : null;
}
module.exports = { ultimoConf };

if (require.main === module) {
  const a = process.argv.slice(2);
  const raiz = path.join(__dirname, '..');
  const git = (args) => execFileSync('git', args, { cwd: raiz, stdio: ['ignore', 'inherit', 'inherit'] });
  const sep = a.indexOf('--'); const rutas = sep >= 0 ? a.slice(sep) : [];
  if (a[0] === '--primero') { if (!a[1] || !a[2]) { console.error('uso: --primero <base> <sha>'); process.exit(2); } git(['diff', a[1] + '..' + a[2], ...rutas]); process.exit(0); }
  const [item, nuevo] = a;
  if (!item || !nuevo) { console.error('uso: node tools/conf_diff.cjs <ítem> <sha_nuevo> [-- rutas]'); process.exit(2); }
  let texto = '';
  try { texto = execFileSync('git', ['show', 'origin/NEXOCHAT:docs/APROBACIONES.md'], { cwd: raiz, encoding: 'utf8', maxBuffer: 64e6 }); } catch (e) { texto = fs.readFileSync(path.join(raiz, 'docs/APROBACIONES.md'), 'utf8'); }
  const desde = ultimoConf(texto, item);
  if (!desde) { console.error('✗ sin CONFIRMADO previo de «' + item + '» en APROBACIONES: no hay diff nuevo que revisar (primer CONF: --primero <base> <sha>)'); process.exit(3); }
  console.error('diff desde el último CONF de ' + item + ': ' + desde + '..' + nuevo);
  git(['diff', desde + '..' + nuevo, ...rutas]);
}
