/**
 * F-32 (dueño 22-12: 11,6 %/h en segundo plano, de TODO el teléfono): qué parte es de Nexbeat. El nativo (MedidaBat.kt) cuenta desde que arrancó
 * el proceso; aquí se resta entre dos muestras del MISMO rato que usage_power.js cuenta como gasto detrás y sin cargar, y se suma al día (d.f).
 * Límite: el procesador es el del proceso principal; el de la parte web va en otro proceso y Android no deja leerlo.
 */
var NOM = { recibir: 'recibir', recibir_sinapp: 'recibir sin la app', archivo: 'archivo grande', lp: 'comprobar enlace', bt_sinapp: 'Bluetooth sin la app', bt_trozos: 'archivo por Bluetooth', bandeja: 'bandeja de salida', vuelve: 'volver a abrir' }; // i18n-ok: texto para el desarrollador
function _d(a, b) { return typeof a === 'number' && typeof b === 'number' && b > a ? b - a : 0; }

/** Lo que creció cada cuenta entre dos muestras; null si falta el dato o el teléfono se reinició entre medio. */
export function fondoResta(p, c) {
  if (!p || !c || !p.k || !c.k || !(c.real > p.real)) return null;
  var r = { ms: c.real - p.real, cpu: _d(p.cpu, c.cpu), desp: _d(p.desp, c.desp), k: {} };
  Object.keys(c.k).forEach(function(n) { var a = p.k[n] || [0, 0], b = c.k[n]; r.k[n] = [_d(a[0], b[0]), _d(a[1], b[1])]; });
  return r;
}
/** Suma un rato (sus bytes, y de ellos los de bajar la app) a lo del día */
export function fondoSuma(f, r, bytes, act) {
  f = f || { ms: 0, cpu: 0, desp: 0, nb: 0, k: {} };
  f.ms += r.ms; f.cpu += r.cpu; f.desp += r.desp; f.nb += bytes || 0; if (act > 0) f.act = (f.act || 0) + Math.min(act, bytes || 0); // se anota entera al acabar de bajar
  Object.keys(r.k).forEach(function(n) { var a = f.k[n] || (f.k[n] = [0, 0]); a[0] += r.k[n][0]; a[1] += r.k[n][1]; });
  return f;
}
function _t(ms) { return ms >= 3600000 ? (Math.round(ms / 360000) / 10).toString().replace('.', ',') + ' h' : ms >= 60000 ? Math.round(ms / 60000) + ' min' : Math.round(ms / 1000) + ' s'; }
/** La línea del día (con 1 h o más detrás, como el gasto) */
export function fondoLinea(f, mb) {
  if (!f || !(f.ms >= 3600000)) return '';
  var k = f.k, tn = function(n) { return k[n] ? k[n][0] : 0; };
  var cs = Object.keys(k).filter(function(n) { return NOM[n] && k[n][1] > 0; }).sort(function(a, b) { return k[b][0] - k[a][0]; });
  return 'Nexbeat en segundo plano (' + _t(f.ms) + ' sin cargar): procesador ' + _t(f.cpu) + ' (sin la parte web) · teléfono despierto ' + Math.round(100 * f.desp / f.ms) + ' % · pantalla encendida ' + _t(tn('pantalla')) + // i18n-ok: texto para el desarrollador
    ' · Wi-Fi despierta ' + _t(tn('wifi')) + ' · escaneo normal ' + _t(tn('esc_normal')) + ' · escaneo rápido ' + _t(tn('esc_rapido')) + // i18n-ok: texto para el desarrollador
    ' · candados ' + _t(tn('candados')) + (cs.length ? ' (' + cs.map(function(n) { return NOM[n] + ' ' + _t(k[n][0]) + ', ' + k[n][1] + ' veces'; }).join('; ') + ')' : '') + (f.nb > 0 ? ' · datos ' + mb(f.nb) + (f.act > 0 ? ' (' + mb(f.act) + ' de actualizaciones de la app)' : '') : ''); // i18n-ok: texto para el desarrollador
}
