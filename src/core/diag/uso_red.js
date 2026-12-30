/**
 * F-191 (b) (dueño 25-12: «si vamos en exceso de gastos»): MEDIR en qué se van el procesador y los paquetes de red de Nexbeat. Solo cuenta: ni
 * contenido, ni con quién. El nativo (MedidaHilos.kt, CuentaRed.kt) da sus cuentas desde que arrancó el proceso; aquí se cuentan los paquetes de
 * la parte web, y usage_power.js resta entre dos muestras, lo suma al día (d.c procesador, d.r red) y lo escribe.
 * Límites: el procesador es el del proceso principal (el de la parte web va en otro y Android no deja leerlo); un envío se cuenta como un paquete
 * por cada MTU bytes, sin los acuses que pone la red: lo que falta hasta el total de Android es «resto».
 */
var MTU = 1400, BLOB = '"kind":1064'; // el de net_link_shared.js (los trozos del buzón de archivos)
var CAUSAS = { latido: 'latido de la red local', local: 'mensajes por la red local', busca: 'buscar en la red local', directo: 'archivos de teléfono a teléfono', rele_app: 'relés de la app', rele: 'relés del nativo', prestado: 'internet prestado', buzon: 'buzón de archivos', app: 'actualizaciones', llamada: 'llamadas', tor: 'mensajes por Tor' }; // i18n-ok: texto para el desarrollador
var DENTRO = { respaldo: 'respaldo', llamadas: 'llamadas' }; // i18n-ok: texto para el desarrollador
var LOCALES = { latido: 1, local: 1, busca: 1, directo: 1 }; // siempre por Wi-Fi, aunque la red del teléfono sean los datos (un Wi-Fi sin internet)
var web = {}; // LibroRed: lo mismo, para que el teléfono lo apunte en su hora
var acu = {}, tope = 6, lecturas = 0;
function _suma(o, c, paq, bytes) { var a = o[c] || (o[c] = [0, 0]); a[0] += paq; a[1] += bytes; }
function _paq(bytes) { return 1 + Math.floor(Math.max(0, bytes - 1) / MTU); }

/** Lo que la app manda o recibe por una causa. `paq`: si ya se saben los paquetes */
export function redNota(causa, sale, paq, bytes) { if (CAUSAS[causa] && bytes >= 0) { _suma(acu, causa, paq || _paq(bytes), bytes); _suma(web, causa, paq || _paq(bytes), bytes); } }
/** Una trama entre la app y un relé (no la que va por Bluetooth a quien presta su internet) */
export function redRele(r, trama, sale) {
  try {
    if ((r && (r.gw || (r.ws && r.ws.presta))) || typeof trama !== 'string') return;
    var n = trama.length, buz = n > 2000 && (trama.slice(0, 700).indexOf(BLOB) >= 0 || trama.slice(-700).indexOf(BLOB) >= 0);
    redNota(buz ? 'buzon' : 'rele_app', sale, 0, n); if (trama.slice(0, 7) === '["AUTH"') _suma(acu, 'rele_app_id', _paq(n), n);
  } catch (e) {}
}
// F-226 (27-12): qué parte de lo de los relés no es un mensaje nuevo: identificarse, la copia de otro relé, y lo atrasado que se vuelve a bajar al
// reconectar y se tira. Va dentro de lo del relé: no se suma. Las del nativo (rele_*), NetBg.kt y WsClient.kt.
var PARTES = { id: 'identificaciones', cop: 'copias de otro relé', rep: 'atrasado repetido', buz: 'archivos' }; // i18n-ok: texto para el desarrollador
/** Un sobre que un relé manda y ya se tenía. `vivo`: en vivo; si no, de lo guardado que se pidió al conectar */
export function redRepe(r, vivo, bytes) { if (!(r && r.gw)) { _suma(acu, vivo ? 'rele_app_cop' : 'rele_app_rep', _paq(bytes), bytes); if (!vivo) _suma(web, 'rele_app_rep', _paq(bytes), bytes); } }
/** Un paquete del respaldo o de voz que va por los relés: su trama ya se contó en ellos; se dice aparte y no se suma. Por el internet de otro, no */
export function redDentro(clase, bytes) {
  try { var n = window.bleInterface && window.bleInterface.net; if (n && typeof n.gwOnly === 'function' && n.gwOnly()) return; } catch (e) {}
  if (DENTRO[clase] && bytes > 0) _suma(acu, clase, _paq(bytes), bytes);
}
/** LibroRed.kt: lo contado en la app desde la última vez, para el teléfono */
export function redWeb() { var a = web; web = {}; return a; }
/** Lo contado en la app desde la última vez */
export function redToma() { var a = acu; acu = {}; return a; }

/** F-211: un historial de chat leído del disco con la app a la vista (vault_messages.js). Solo cuántos */
export function lecturaNota() { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') lecturas++; }
export function lecturaToma() { var n = lecturas; lecturas = 0; return n; }

function _crece(a, b, nuevo) { a = a || 0; b = b || 0; return nuevo || b < a ? b : b - a; } // una cuenta que volvió a empezar: vale entera
/** Lo que creció entre dos muestras {rx, tx, prx, ptx, med}; null si falta el dato. Si el proceso (o el teléfono) arrancó de nuevo, sus cuentas empiezan de cero. */
export function gastoResta(p, c) {
  var m = c && c.med, a = p && p.med; if (!m || !a || typeof m.ini !== 'number' || typeof a.ini !== 'number') return null;
  var nuevo = m.ini !== a.ini || m.real < a.real, r = { ms: nuevo ? m.real - m.ini : m.real - a.real, cpu: _crece(a.cpu, m.cpu, nuevo), h: {}, red: {}, e: 0, r: 0 };
  Object.keys(m.hilos || {}).forEach(function(n) { var x = _crece((a.hilos || {})[n], m.hilos[n], nuevo); if (x > 0) r.h[n] = x; });
  Object.keys(m.red || {}).forEach(function(n) {
    var o = (a.red || {})[n] || [], b = m.red[n], d = [0, 1, 2, 3].map(function(i) { return _crece(o[i], b[i], nuevo); });
    if (d[0] + d[2] > 0) r.red[n] = [d[0] + d[2], d[1] + d[3], d[0]];
  });
  // F-226: y lo que contaron los procesos que Android mató después de la muestra anterior (CuentaRed.kt); el de la muestra, desde donde iba
  if (!(m.real < a.real)) (m.antes || []).forEach(function(x) {
    if (!x || !(x.at > p.at) || x.ini === m.ini) return;
    Object.keys(x.red || {}).forEach(function(n) {
      var o = (x.ini === a.ini && (a.red || {})[n]) || [], d = [0, 1, 2, 3].map(function(i) { return Math.max(0, (x.red[n][i] || 0) - (o[i] || 0)); }), s = r.red[n] || [0, 0, 0];
      if (d[0] + d[2] > 0) r.red[n] = [s[0] + d[0] + d[2], s[1] + d[1] + d[3], s[2] + d[0]];
    });
  });
  if (m.lat) { r.lat = {}; Object.keys(m.lat).forEach(function(n) { var x = _crece((a.lat || {})[n], m.lat[n], nuevo); if (x > 0) r.lat[n] = x; }); } // F-226
  if (typeof c.ptx === 'number' && typeof p.ptx === 'number') { r.e = _crece(p.ptx, c.ptx, false); r.r = _crece(p.prx, c.prx, false); }
  return r;
}
// F-226 (dueño 27-12: «Busca en qué se va esa tercera parte del Wi-Fi»): el «resto» del Wi-Fi por horas junto a lo que puede causarlo: cuántos teléfonos
// hay en el Wi-Fi local, su ida y vuelta, si el latido va espaciado (y si no, por qué: LanHub.apunta) y si Tor está encendido
var LAT = ['v', 'n', 'rn', 'rt', 'esp', 'vista', 'lento', 'curso', 'callado', 'sinmed', 'sinver', 'dorm'];
var NOESP = { vista: 'los dos a la vista', lento: 'más de 1 s', curso: 'algo en curso', callado: 'dormido que no contesta', sinmed: 'sin medir', sinver: 'sin comprobar' }; // i18n-ok: texto para el desarrollador
function _resto(t) { return t ? t.e + t.r - Object.keys(t.c).reduce(function(s, n) { return s + (CAUSAS[n] ? t.c[n][0] : 0); }, 0) : 0; }
function _hora(d, g, h, tor, tot, resto) {
  var o = (d.hw || (d.hw = {}))[h] || (d.hw[h] = [0, 0, 0, 0].concat(LAT.map(function() { return 0; }))); // total, resto, ms, ms con Tor, y LAT
  o[0] += tot; o[1] += resto; o[2] += g.ms; if (tor) o[3] += g.ms; LAT.forEach(function(k, i) { o[4 + i] += (g.lat || {})[k] || 0; });
}
function _horas(hw) {
  var hs = Object.keys(hw || {}).filter(function(h) { return hw[h][1] >= 100; }).sort(function(a, b) { return hw[b][1] - hw[a][1]; }).slice(0, 8).sort(function(a, b) { return a - b; });
  if (!hs.length) return '';
  return 'resto del Wi-Fi por horas: ' + hs.map(function(h) { // i18n-ok: texto para el desarrollador
    var o = hw[h], L = {}, pc = function(x, t) { return Math.round(100 * x / t) + ' %'; }; LAT.forEach(function(k, i) { L[k] = o[4 + i]; });
    var no = Object.keys(NOESP).filter(function(k) { return L[k] >= L.n / 100 && L[k] > 0; }).sort(function(a, b) { return L[b] - L[a]; });
    return h + ' h ' + Math.round(o[1]) + ' de ' + Math.round(o[0]) + ' (' + (L.n > 0 ? (Math.round(10 * L.n / L.v) / 10).toString().replace('.', ',') + ' en el Wi-Fi local, dormidos ' + pc(L.dorm, L.n) + (L.rn ? ', ida y vuelta ' + Math.round(L.rt / L.rn) + ' ms' : '') + ', latido espaciado ' + pc(L.esp, L.n) + // i18n-ok: texto para el desarrollador
      (no.length ? '; si no: ' + no.map(function(k) { return NOESP[k] + ' ' + pc(L[k], L.n); }).join(', ') : '') : 'nadie en el Wi-Fi local') + '; Tor ' + (o[3] > 0 ? pc(o[3], o[2]) + ' del rato' : 'no') + ')'; // i18n-ok: texto para el desarrollador
  }).join(' · ');
}
/** Suma un rato al día: el procesador, a la vista o detrás; los paquetes, a su red ('wifi' | 'movil' | 'otra'). `app` = redToma(); hora y Tor: F-226 */
export function gastoSuma(d, g, vista, red, app, hora, tor) {
  var w0 = (d.r || {}).w, tot0 = w0 ? w0.e + w0.r : 0, res0 = _resto(w0);
  var c = d.c || (d.c = {}), l = vista ? 'v' : 'a', o = c[l] || (c[l] = { ms: 0, cpu: 0, h: {} });
  o.ms += g.ms; o.cpu += g.cpu; Object.keys(g.h).forEach(function(n) { o.h[n] = (o.h[n] || 0) + g.h[n]; });
  var k = red === 'wifi' ? 'w' : red === 'movil' ? 'm' : 'o', dia = d.r || (d.r = {}), de = function(x) { return dia[x] || (dia[x] = { e: 0, r: 0, c: {} }); }, t = de(k);
  t.e += g.e; t.r += g.r; [g.red, app || {}].forEach(function(x) { Object.keys(x).forEach(function(n) { 
    var y = x[n], u = t;
    if (LOCALES[n] && k !== 'w') { u = de('w'); u.e += y[2]; u.r += y[0] - y[2]; t.e = Math.max(0, t.e - y[2]); t.r = Math.max(0, t.r - (y[0] - y[2])); }
    _suma(u.c, n, y[0], y[1]);
  }); });
  var w = dia.w; if (hora !== undefined && w && w.e + w.r > tot0) _hora(d, g, hora, tor, w.e + w.r - tot0, _resto(w) - res0);
}
function _t(ms) { return ms >= 60000 ? Math.round(ms / 60000) + ' min' : Math.round(ms / 1000) + ' s'; }
function _rato(ms) { return ms >= 3600000 ? (Math.round(ms / 360000) / 10).toString().replace('.', ',') + ' h' : _t(ms); }
function _cpu(o, que) {
  if (!o || !(o.ms >= 60000)) return '';
  var hs = Object.keys(o.h).sort(function(a, b) { return o.h[b] - o.h[a]; }).slice(0, tope);
  return que + ' ' + _t(o.cpu) + ' en ' + _rato(o.ms) + (hs.length ? ' (' + hs.map(function(n) { return n + ' ' + _t(o.h[n]); }).join(', ') + ')' : '');
}
/** F-226: los megas de los datos móviles por causa. mu = uso_datos.js; total = los del día según Android. F-239: la actualización está en las dos cuentas
 *  (lo que de verdad se bajó, CuentaRed.kt, y las que acabaron, uso_datos.js): sale una vez, y la diferencia son descargas cortadas o repetidas. Del
 *  resto se dice lo que se sabe: las cabeceras de cada paquete (52 bytes como poco) y lo de Tor, que cuenta él mismo (TorKeep.kt) */
export function redMovil(d, total, mb) {
  var c = ((d.r || {}).m || {}).c || {}, act = (d.mu || {}).actualizacion || 0, suma = 0, ks = Object.keys(CAUSAS).filter(function(n) { return !LOCALES[n] && c[n] && c[n][1] > 0; }).map(function(n) { return [n, c[n][1]]; });
  if (!(total > 0) || !ks.length) return '';
  var app = ks.find(function(x) { return x[0] === 'app'; }), corta = app ? app[1] - act : 0, m = (d.r || {}).m || {}, cab = ((m.e || 0) + (m.r || 0)) * 52, tor = (c.tor_red || [0, 0])[1], de = [];
  if (app) app[1] = Math.max(app[1], act); else if (act > 0) ks.push(['app', act]);
  if (cab >= 1048576) de.push('cabeceras de red, al menos ' + mb(cab)); if (tor >= 1048576) de.push('Tor en total ' + mb(tor) + ', parte ya contada arriba'); // i18n-ok: texto para el desarrollador
  ks.sort(function(a, b) { return b[1] - a[1]; }); ks.forEach(function(x) { suma += x[1]; });
  return 'datos móviles por causa: ' + ks.map(function(x) { // i18n-ok: texto para el desarrollador
    var ps = Object.keys(PARTES).filter(function(p) { return c[x[0] + '_' + p] && c[x[0] + '_' + p][1] > 0; });
    if (x[0] === 'app' && corta >= 1048576) return CAUSAS.app + ' ' + mb(x[1]) + ' (descargas cortadas o repetidas ' + mb(corta) + ')'; // i18n-ok: texto para el desarrollador
    return CAUSAS[x[0]] + ' ' + mb(x[1]) + (ps.length ? ' (' + ps.map(function(p) { return PARTES[p] + ' ' + mb(c[x[0] + '_' + p][1]); }).join(', ') + ')' : '');
  }).join(' · ') + (total > suma ? ' · resto ' + mb(total - suma) + (de.length ? ' (' + de.join('; ') + ')' : '') : ''); // i18n-ok: texto para el desarrollador
}
/** Las líneas del día */
export function gastoLineas(d, mb) {
  var out = [], c = d.c || {}, cs = [_cpu(c.v, 'a la vista'), _cpu(c.a, 'detrás')].filter(Boolean); // i18n-ok: texto para el desarrollador
  if (cs.length) out.push('procesador de Nexbeat (sin la web): ' + cs.join(' · ')); // i18n-ok: texto para el desarrollador
  [['w', 'Wi-Fi'], ['m', 'datos móviles']].forEach(function(x) { // i18n-ok: texto para el desarrollador
    var t = (d.r || {})[x[0]]; if (!t || !(t.e + t.r > 0)) return;
    var ks = Object.keys(t.c).filter(function(n) { return CAUSAS[n] && t.c[n][0] > 0; }).sort(function(a, b) { return t.c[b][0] - t.c[a][0]; });
    var ds = Object.keys(DENTRO).filter(function(n) { return t.c[n] && t.c[n][0] > 0; });
    var resto = t.e + t.r - ks.reduce(function(s, n) { return s + t.c[n][0]; }, 0);
    out.push('paquetes por ' + x[1] + ': enviados ' + t.e + ', recibidos ' + t.r + ks.map(function(n) { return ' · ' + CAUSAS[n] + ' ' + t.c[n][0] + ' (' + mb(Math.max(0, t.c[n][1])) + ')'; }).join('') + (resto > 0 ? ' · resto ' + resto : '') + (ds.length ? ' · de los relés: ' + ds.map(function(n) { return DENTRO[n] + ' ' + t.c[n][0] + ' (' + mb(t.c[n][1]) + ')'; }).join(', ') : '')); // i18n-ok: texto para el desarrollador
  });
  var hs = _horas(d.hw); if (hs) out.push(hs);
  return out;
}
