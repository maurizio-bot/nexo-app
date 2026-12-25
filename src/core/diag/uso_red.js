/**
 * F-191 (b) (dueño 25-12: «si vamos en exceso de gastos»): MEDIR en qué se van el procesador y los paquetes de red de Nexbeat. Solo cuenta: ni
 * contenido, ni con quién. El nativo (MedidaHilos.kt, CuentaRed.kt) da sus cuentas desde que arrancó el proceso; aquí se cuentan los paquetes de
 * la parte web, y usage_power.js resta entre dos muestras, lo suma al día (d.c procesador, d.r red) y lo escribe.
 * Límites: el procesador es el del proceso principal (el de la parte web va en otro y Android no deja leerlo); un envío se cuenta como un paquete
 * por cada MTU bytes, sin los acuses que pone la red: lo que falta hasta el total de Android es «resto».
 */
var MTU = 1400, BLOB = '"kind":1064'; // el de net_link_shared.js (los trozos del buzón de archivos)
var CAUSAS = { latido: 'latido de la red local', local: 'mensajes por la red local', busca: 'buscar en la red local', directo: 'archivos de teléfono a teléfono', rele_app: 'relés de la app', rele: 'relés del nativo', prestado: 'internet prestado', buzon: 'buzón de archivos', respaldo: 'respaldo', app: 'actualizaciones', llamada: 'llamadas' }; // i18n-ok: texto para el desarrollador
var acu = {}, tope = 5;
function _suma(o, c, paq, bytes) { var a = o[c] || (o[c] = [0, 0]); a[0] += paq; a[1] += bytes; }
function _paq(bytes) { return 1 + Math.floor(Math.max(0, bytes - 1) / MTU); }

/** Lo que la app manda o recibe por una causa. `paq`: si ya se saben los paquetes */
export function redNota(causa, sale, paq, bytes) { if (CAUSAS[causa] && bytes >= 0) _suma(acu, causa, paq || _paq(bytes), bytes); }
/** Una trama entre la app y un relé (no la que va por Bluetooth a quien presta su internet) */
export function redRele(r, trama, sale) {
  try {
    if ((r && r.gw) || typeof trama !== 'string') return;
    var n = trama.length, buz = n > 2000 && (trama.slice(0, 700).indexOf(BLOB) >= 0 || trama.slice(-700).indexOf(BLOB) >= 0);
    redNota(buz ? 'buzon' : 'rele_app', sale, 0, n);
  } catch (e) {}
}
/** Un paquete del respaldo o de voz que sale por los relés: ya se contó en su trama, se cambia de causa */
export function redCambia(causa, bytes) { if (bytes > 0) { var p = _paq(bytes); _suma(acu, causa, p, bytes); _suma(acu, 'rele_app', -p, -bytes); } }
/** Lo contado en la app desde la última vez */
export function redToma() { var a = acu; acu = {}; return a; }

function _crece(a, b, nuevo) { a = a || 0; b = b || 0; return nuevo || b < a ? b : b - a; } // una cuenta que volvió a empezar: vale entera
/** Lo que creció entre dos muestras {rx, tx, prx, ptx, med}; null si falta el dato. Si el proceso (o el teléfono) arrancó de nuevo, sus cuentas empiezan de cero. */
export function gastoResta(p, c) {
  var m = c && c.med, a = p && p.med; if (!m || !a || typeof m.ini !== 'number' || typeof a.ini !== 'number') return null;
  var nuevo = m.ini !== a.ini || m.real < a.real, r = { ms: nuevo ? m.real - m.ini : m.real - a.real, cpu: _crece(a.cpu, m.cpu, nuevo), h: {}, red: {}, e: 0, r: 0 };
  Object.keys(m.hilos || {}).forEach(function(n) { var x = _crece((a.hilos || {})[n], m.hilos[n], nuevo); if (x > 0) r.h[n] = x; });
  Object.keys(m.red || {}).forEach(function(n) {
    var o = (a.red || {})[n] || [], b = m.red[n], d = [0, 1, 2, 3].map(function(i) { return _crece(o[i], b[i], nuevo); });
    if (d[0] + d[2] > 0) r.red[n] = [d[0] + d[2], d[1] + d[3]];
  });
  if (typeof c.ptx === 'number' && typeof p.ptx === 'number') { r.e = _crece(p.ptx, c.ptx, false); r.r = _crece(p.prx, c.prx, false); }
  return r;
}
/** Suma un rato al día: el procesador, a la vista o detrás; los paquetes, a su red ('wifi' | 'movil' | 'otra'). `app` = redToma() */
export function gastoSuma(d, g, vista, red, app) {
  var c = d.c || (d.c = {}), l = vista ? 'v' : 'a', o = c[l] || (c[l] = { ms: 0, cpu: 0, h: {} });
  o.ms += g.ms; o.cpu += g.cpu; Object.keys(g.h).forEach(function(n) { o.h[n] = (o.h[n] || 0) + g.h[n]; });
  var k = red === 'wifi' ? 'w' : red === 'movil' ? 'm' : 'o', t = (d.r || (d.r = {}))[k] || (d.r[k] = { e: 0, r: 0, c: {} });
  t.e += g.e; t.r += g.r; [g.red, app || {}].forEach(function(x) { Object.keys(x).forEach(function(n) { _suma(t.c, n, x[n][0], x[n][1]); }); });
}
function _t(ms) { return ms >= 60000 ? Math.round(ms / 60000) + ' min' : Math.round(ms / 1000) + ' s'; }
function _rato(ms) { return ms >= 3600000 ? (Math.round(ms / 360000) / 10).toString().replace('.', ',') + ' h' : _t(ms); }
function _cpu(o, que) {
  if (!o || !(o.ms >= 60000)) return '';
  var hs = Object.keys(o.h).sort(function(a, b) { return o.h[b] - o.h[a]; }).slice(0, tope);
  return que + ' ' + _t(o.cpu) + ' en ' + _rato(o.ms) + (hs.length ? ' (' + hs.map(function(n) { return n + ' ' + _t(o.h[n]); }).join(', ') + ')' : '');
}
/** Las líneas del día */
export function gastoLineas(d, mb) {
  var out = [], c = d.c || {}, cs = [_cpu(c.v, 'a la vista'), _cpu(c.a, 'detrás')].filter(Boolean); // i18n-ok: texto para el desarrollador
  if (cs.length) out.push('procesador de Nexbeat (sin la parte web): ' + cs.join(' · ')); // i18n-ok: texto para el desarrollador
  [['w', 'Wi-Fi'], ['m', 'datos móviles'], ['o', 'otra red o al cambiar']].forEach(function(x) { // i18n-ok: texto para el desarrollador
    var t = (d.r || {})[x[0]]; if (!t || !(t.e + t.r > 0)) return;
    var ks = Object.keys(t.c).filter(function(n) { return CAUSAS[n] && t.c[n][0] > 0; }).sort(function(a, b) { return t.c[b][0] - t.c[a][0]; });
    var resto = t.e + t.r - ks.reduce(function(s, n) { return s + t.c[n][0]; }, 0);
    out.push('paquetes por ' + x[1] + ': enviados ' + t.e + ', recibidos ' + t.r + ks.map(function(n) { return ' · ' + CAUSAS[n] + ' ' + t.c[n][0] + ' (' + mb(Math.max(0, t.c[n][1])) + ')'; }).join('') + (resto > 0 ? ' · resto ' + resto : '')); // i18n-ok: texto para el desarrollador
  });
  return out;
}
