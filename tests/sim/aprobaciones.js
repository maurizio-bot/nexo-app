// Candado «APR de código con roja antes y zona verde» (revisora 20-12 23:45 UTC; saltos de ese día: APR sin roja previa ni zona del
// sha). Toda línea de la revisora con APROBADO de código (no diseño, no CAMBIOS, no mención negada) lleva «roja <sha7>» y
// «zona <sha7>». revisarTexto mira las líneas fechadas desde CORTE (MX = UTC−6); gancho_push.js aplica revisarLinea a toda línea
// AÑADIDA a docs/APROBACIONES.md en un push a NEXOCHAT (con o sin fecha). Uso: node tests/sim/aprobaciones.js [archivo] (≠0 si falla).
// Prueba: tests/sim/aprobaciones.test.js. Plantilla: skill `subir`.
'use strict';
const CORTE = Date.parse('2026-12-20T23:45:00Z');
const SHA = '[0-9a-f]{7,40}';
const RE_ROJA = new RegExp('\\broja\\s+' + SHA + '\\b'), RE_ZONA = new RegExp('\\bzona\\s+' + SHA + '\\b');

function esAprCodigo(l) {
  const cab = l.split(/\*\*|: /)[0]; // autora: la cabecera antes del primer «**» o «: »
  if (!/\bRevisora\b/i.test(cab) || !/\bAPROBADO\b/.test(l)) return false;
  if (/\b(sin|falta|no|espera|esperando|pendiente de|antes del?)\s+(su\s+|el\s+)?APROBADO\b/i.test(l)) return false;
  const i = l.indexOf('APROBADO');
  // diseño: en la cabecera (antes de APROBADO) o justo detrás («APROBADO diseño …»)
  if (/\bdise[ñn]o\b/i.test(l.slice(0, i)) || /^APROBADO\W{0,3}dise[ñn]o\b/i.test(l.slice(i))) return false;
  return true;
}
// → null si cumple; texto del fallo si no
function revisarLinea(l) {
  if (!esAprCodigo(l)) return null;
  const falta = [!RE_ROJA.test(l) && '«roja <sha7>»', !RE_ZONA.test(l) && '«zona <sha7>»'].filter(Boolean);
  return falta.length ? 'APR de código sin ' + falta.join(' ni ') + ': ' + l.slice(0, 140) : null;
}
// Fecha de una línea «- DD-MM HH:MM UTC|MX …» (año: oct–dic = 2026, resto 2027). null si no tiene.
function fecha(l) {
  const m = l.match(/^\s*-\s*\**\s*(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})\s*(UTC|MX)?/);
  if (!m) return null;
  const mes = Number(m[2]), anio = mes >= 10 ? 2026 : 2027;
  return Date.UTC(anio, mes - 1, Number(m[1]), Number(m[3]), Number(m[4])) + (m[5] === 'MX' ? 6 * 3600e3 : 0);
}
function revisarTexto(txt, desde) {
  const out = [];
  String(txt).split('\n').forEach((l, k) => {
    const t = fecha(l);
    if (t === null || t < (desde || CORTE)) return;
    const f = revisarLinea(l); if (f) out.push({ n: k + 1, msg: f });
  });
  return out;
}
module.exports = { CORTE, esAprCodigo, revisarLinea, revisarTexto, fecha };
if (require.main === module) {
  const f = require('path').resolve(process.argv[2] || require('path').join(__dirname, '../../docs/APROBACIONES.md'));
  const r = revisarTexto(require('fs').readFileSync(f, 'utf8'));
  r.forEach((x) => console.log('✗ línea ' + x.n + ': ' + x.msg));
  console.log('APROBACIONES_ARCHIVO ' + JSON.stringify({ resultado: r.length ? 'FALLO' : 'OK', fallos: r.length }));
  process.exit(r.length ? 1 : 0);
}
