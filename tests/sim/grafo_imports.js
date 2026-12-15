// ZONA por el GRAFO DE IMPORTS (coordinador 13-12, CI 3349 del tren 3): grandes_reles.js pasó a importar blob_mailbox.js (→ @noble) y
// syncocupado.mjs, que importa ble_sync.js de src/ (→ ble_ack_shared.js → grandes_reles.js), ya no arrancaba; zona.js no la eligió porque
// (1) solo leía de ci.js las pruebas «.js» (las .mjs no existían para ella) y (2) no seguía los imports: elegía por nombre/función.
// Aquí: toda prueba que importe, directa o INDIRECTAMENTE (sus ayudantes de tests/sim y la cadena de imports de src/), un archivo
// cambiado entra a la zona. Puro (sin build ni red): lee los archivos y sigue los especificadores relativos.
'use strict';
const fs = require('fs');
const path = require('path');

const SIM = __dirname;
const ROOT = path.resolve(SIM, '../..');
const SRC = path.join(ROOT, 'src');

// Escenarios de ci.js (archivo + nombre): .js, .mjs y .cjs (antes solo .js: las .mjs quedaban fuera de la zona)
const ESCENARIO_RE = /\{ name: '((?:[^'\\]|\\.)*)', args: \['([^']+\.(?:js|mjs|cjs))'/g;
function escenarios(ciSrc) { return [...ciSrc.matchAll(ESCENARIO_RE)].map((m) => ({ name: m[1], file: m[2] })); }

const _read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
// especificadores: import … from '…' · export … from '…' · import('…') · require('…') · importSrc('…') (srcmod: relativo a src/)
const SPEC_RE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"])([^'"\n]+)\1|\bimportSrc\s*\(\s*(['"])([^'"\n]+)\3/g;
function specs(txt) {
  const out = [];
  for (const m of txt.matchAll(SPEC_RE)) { if (m[2]) out.push({ s: m[2], src: false }); else if (m[4]) out.push({ s: m[4], src: true }); }
  return out;
}
function resolver(desde, s) {
  if (!/^\.\.?\//.test(s)) return null;   // paquetes (node_modules, node:) no son del repo
  const p = path.resolve(path.dirname(desde), s);
  for (const c of [p, p + '.js', p + '.mjs', p + '.cjs', path.join(p, 'index.js')]) { try { if (fs.statSync(c).isFile()) return c; } catch (e) { /* */ } }
  return null;
}

// Aristas directas de un archivo (memo): los archivos del repo que importa (src/ y ayudantes de tests/sim)
const _aristas = new Map();
function aristas(file) {
  if (_aristas.has(file)) return _aristas.get(file);
  const out = [], txt = _read(file);
  if (txt != null) for (const { s, src } of specs(txt)) {
    const r = src ? resolver(path.join(SRC, '_'), './' + s.replace(/^\.?\//, '')) : resolver(file, s);
    if (!r) continue;
    const enSrc = r.startsWith(SRC + path.sep);
    const enSim = r.startsWith(SIM + path.sep) && !r.includes(path.sep + 'node_modules' + path.sep) && !r.includes(path.sep + 'builds' + path.sep);
    if (enSrc || enSim) out.push(r);
  }
  _aristas.set(file, out);
  return out;
}
// Cierre de src/ alcanzable desde un archivo (recorrido a lo ancho; los ciclos no se repiten)
function cierreSrc(file) {
  const vistos = new Set([file]), cola = [file], out = new Set();
  while (cola.length) {
    for (const r of aristas(cola.shift())) {
      if (vistos.has(r)) continue;
      vistos.add(r); cola.push(r);
      if (r.startsWith(SRC + path.sep)) out.add(path.relative(ROOT, r).split(path.sep).join('/'));
    }
  }
  return out;
}

// Pruebas (nombres de archivo de tests/sim) que alcanzan algún archivo cambiado → Map(prueba → motivo)
function elige(changed, files) {
  const ch = new Set((changed || []).filter((c) => /^src\/.*\.(js|mjs|cjs|ts)$/.test(c)));
  const out = new Map();
  if (!ch.size) return out;
  for (const f of files) {
    const dep = cierreSrc(path.join(SIM, f));
    for (const c of ch) if (dep.has(c)) { out.set(f, 'importa (directo o a través de otros) ' + c); break; }
  }
  return out;
}

// 15-12: ¿la prueba (o los ayudantes de tests/sim que importa) carga la app SIN import estático de src/? (fs + new Function/eval/vm sobre
// <build>/src/…, dist/, el bundle, srcmod/pw_harness/native_mock, o el directorio de la build por argv[2]). El mapa no las ve si el
// perfilador no las ubica, y el grafo tampoco: si una de ellas no está en el mapa se trata como «puede ejecutar cualquier src/».
const DIN_RE = /new Function\s*\(|\beval\s*\(|\bvm\.(?:run|Script|compile)|process\.argv\[2\]|\b(?:srcmod|pw_harness|native_mock|importSrc)\b|['"`/]dist\/|\bbundle\b|\bjsdom\b|['"`]src['"`]|\.\.\/\.\.\/(?:src|plugins)\/|\bplugins\//i;
function cargaDinamica(file) {
  const vistos = new Set([file]), cola = [file];
  while (cola.length) {
    const f = cola.shift(), txt = _read(f);
    if (txt == null) continue;
    if (DIN_RE.test(txt)) return true;
    for (const r of aristas(f)) if (r.startsWith(SIM + path.sep) && !vistos.has(r)) { vistos.add(r); cola.push(r); }
  }
  return false;
}

module.exports = { escenarios, cierreSrc, elige, cargaDinamica, ESCENARIO_RE };
