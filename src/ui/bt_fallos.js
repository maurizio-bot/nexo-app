// M9b (03-12, CALIDAD_CAMINOS; contrato A.4 «fallos» y A.6): los fallos del Bluetooth con cada contacto, TIPIFICADOS (motivos.deBluetooth)
// en un solo sitio: últimos 20 por contacto, ≤ 24 h; el mismo motivo seguido (< 10 s) cuenta una vez. Se avisa con el evento
// `nexo:ruta:error` {nx, camino:'ble', error} para quien decide el camino (hoy lo usa el diagnóstico; el mando entero a elegir() es E3).
import { deBluetooth } from '../core/ruta/motivos.js';

var MAX = 20, DIA = 86400000, MISMO_MS = 10000;

export function btFalla(bi, nx, situacion, now) {
  nx = String(nx || '').toLowerCase();
  if (!bi || !/^nx[0-9a-z]{8}$/.test(nx)) return null;
  now = now || Date.now();
  var m = bi._btFallos || (bi._btFallos = new Map()), l = (m.get(nx) || []).filter(function(f) { return now - f.at < DIA; });
  var e = deBluetooth(situacion), last = l[l.length - 1];
  if (last && last.causa === e.causa && now - last.at < MISMO_MS) return last;
  var f = { at: now, causa: e.causa, tipo: e.tipo, de: String(situacion) };
  l.push(f); while (l.length > MAX) l.shift();
  m.set(nx, l);
  if (m.size > 200) m.delete(m.keys().next().value);
  console.log('[RUTA] Bluetooth con ' + nx + ': ' + e.causa + ' (' + e.tipo + ', por ' + situacion + ')');
  try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('nexo:ruta:error', { detail: { nx: nx, camino: 'ble', error: e } })); } catch (err) {}
  return f;
}

/** «SIN_AVANCE ×2, APP_CALLA ×1» (24 h) o '' */
export function btFallosTxt(bi, nx, now) {
  now = now || Date.now();
  var l = ((bi && bi._btFallos && bi._btFallos.get(String(nx || '').toLowerCase())) || []).filter(function(f) { return now - f.at < DIA; });
  var n = {}; l.forEach(function(f) { n[f.causa] = (n[f.causa] || 0) + 1; });
  return Object.keys(n).map(function(k) { return k + ' ×' + n[k]; }).join(', ');
}
