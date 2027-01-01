/**
 * NEXO — Registro de diagnóstico (sacado de main.js en la ronda 2752, sin cambios): copia la consola (también la
 * sesión anterior) para Perfil → Copiar diagnóstico, con los eventos clave aparte.
 */
import { sinSobra } from '../core/diag/sobra.js'; // F-287: lo que va bien, en una cuenta
import { almacenDiagText, nativeDiagText, nativeDesde, desdeCola } from './diag_native.js';
import { comprobanteTexto } from '../net/gw_presta.js';
import { medidaNativa, medidaTexto, medidaRecibe } from '../net/net_medida.js'; // F-85 paso 1 y F-88: medidas de relés y de red
// S6 cond. 4 (validador 13-12): lo que escribieron builds anteriores (con nombres de quien no era contacto: la red de salida no los
// conoce) no sale en ningún diagnóstico. Al primer arranque con esta build se anota la hora de corte; la SESIÓN ANTERIOR de ese arranque
// es de la build vieja y no se usa, y del REGISTRO NATIVO solo van las líneas desde el corte.
var DIAG_CORTE_KEY = 'nexo_diag_corte', _diagCorte = 0, _diagPrevVieja = false;
try { _diagCorte = Number(localStorage.getItem(DIAG_CORTE_KEY)) || 0; if (!_diagCorte) { _diagCorte = Date.now(); _diagPrevVieja = true; localStorage.setItem(DIAG_CORTE_KEY, String(_diagCorte)); } } catch (e) { _diagCorte = Date.now(); _diagPrevVieja = true; }
import { diagGuardaCon, diagGuarda, diagTocaGuardar } from './diag_guarda.js'; // F-210
import { diagStateText, diagCompactLines, diagStateInit } from './diag_state.js'; // 3020: ESTADO + compactación de repetidas
// ===================== v9.9.32: registro de diagnóstico =====================
// Últimas líneas de la consola (también de la sesión anterior) para verlas en Perfil → Diagnóstico y
// copiarlas: lo que pasa en el teléfono real sin necesidad de un PC.
// v9.9.40 (seguridad): archivo nuevo; el anterior podía tener fragmentos de mensajes y se borra
var DIAG_MAX = 800, DIAG_FILE = 'nexo_diag_log2.txt', DIAG_OLD_FILE = 'nexo_diag_log.txt';
var _diagLines = [], _diagKey = [], _diagTimes = [], _diagKeyTimes = [], _diagDirty = false, _diagPrev = '';
// Ventana del diagnóstico: 30 min (pedido del dueño 28-10; antes era 1 h). Para que el texto quepa al pegarlo.
var DIAG_WINDOW_MS = 30 * 60 * 1000;
var DIAG_WINDOW_LABEL = 'últimos 30 min';
// Tope de líneas del diagnóstico (pedido del dueño 28-10: ~5000; 20 mil era excesivo). Dos niveles: se limitan los
// «eventos clave» por sesión (así el total queda holgadamente por debajo del tope, con el registro nativo y las
// cabeceras intactos) y, como garantía dura, nunca se pasa de MAX_DIAG_LINES (se queda la cabecera y lo más reciente).
var MAX_DIAG_LINES = 5000;
var DIAG_ULT_LETRAS = 32000; // dueño 26-12: el diagnóstico no crece (las líneas juntadas dejan sitio a otras más viejas)
var DIAG_KEY_MAX = 1500; // «eventos clave» por sesión (actual y anterior)
// Ronda 2785 (#87): registro nativo persistente (NativeLog.kt). La parte nativa (NetBg por internet, Bluetooth con la
// app cerrada, WifiLock, energía, ciclo de vida) lo escribe en disco; aquí lo recogemos al abrir la app para ver qué
// hizo mientras estaba cerrada (el registro de consola de arriba no existe sin WebView).
var _nativeLog = '';
var _libro = ''; // LibroRed.kt: la red por horas, lo repetido y la bandeja
var _almacen = ''; // SEG-A: total por tipo de lo que negaría la lista de nombres (sombra)
function _natLeido(r) { if (r && typeof r.libro === 'string') _libro = r.libro.slice(0, 12000); if (r && typeof r.medida === 'string') medidaNativa(r.medida); if (r && typeof r.recibe === 'string') medidaRecibe(r.recibe); if (r && r.content) _nativeLog = r.content; if (r && typeof r.almacen === 'string') _almacen = r.almacen; }
// 3173 (dueño 28-11: «rehacer bien el retraso del diagnóstico emparejado»): ¿ya se leyeron del disco la SESIÓN ANTERIOR y el REGISTRO
// NATIVO? autodiag espera a esto (no a 15 s fijos) antes de armar un diagnóstico pedido con la app recién abierta.
var _regListos = false, _regCbs = [];
function _regMarcar() { if (_regListos) return; _regListos = true; var c = _regCbs; _regCbs = []; c.forEach(function(f) { try { f(); } catch (e) {} }); }
export function diagRegistrosListos(cb) { if (typeof cb === 'function') { if (_regListos) cb(); else _regCbs.push(cb); } return _regListos; }
// Eventos clave: se guardan aparte para que el detalle de una transferencia larga no los borre
var DIAG_KEY_RE = /\[CC\]|\[CAMINO\]|\[CALIDAD\] (?!resumen)|congelado|Congelado|prueba de vida|BT_ERR|\[BIN\]|\[MTU\]|\[VIDEO\]|\[NET\]|\[SEND\]|\[WIFI\]|FILE_IO|AT_REST|\[LOCK\]|\[E2E\]|\[JUMP\]|\[WIFI-DIRECT\]|\[ATTACH\]|\[CAMERA\]|\[CALL\]|\[ADD\]|sendFile|Reenvi|peerReady|Peer ready|App de vuelta|Re-búsqueda|desconect|Disconnect|GLOBAL TIMEOUT|Assembly timeout|Archivo recibido|^\S+ [WE] /;
(function() {
  function fmt(a) {
    if (typeof a === 'string') return a;
    if (a && a.message) return a.message;
    try { return JSON.stringify(a, function(k, v) { return (typeof v === 'string' && v.length > 120) ? v.substring(0, 120) + '…' : v; }); } catch (e) { return String(a); }
  }
  ['log', 'info', 'warn', 'error'].forEach(function(level) {
    var orig = console[level] ? console[level].bind(console) : function() {};
    console[level] = function() {
      try {
        var parts = [];
        for (var i = 0; i < arguments.length; i++) parts.push(fmt(arguments[i]));
        var d = new Date();
        var ts = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2) + '.' + ('00' + d.getMilliseconds()).slice(-3);
        var line = ts + (level === 'warn' ? ' W ' : level === 'error' ? ' E ' : ' ') + parts.join(' ').substring(0, 300);
        _diagLines.push(line); _diagTimes.push(d.getTime());
        if (typeof window.NEXO_noteLog === 'function' && parts.length && parts[0].charCodeAt(0) === 91 && /^\[(WIFI|NET|JUMP|GW|MTU)\]/.test(parts[0])) window.NEXO_noteLog(parts.join(' ')); // COLA 10: fallas por camino con causa (usage_stats)
        if (_diagLines.length > DIAG_MAX) { var ex = _diagLines.length - DIAG_MAX; _diagLines.splice(0, ex); _diagTimes.splice(0, ex); }
        if (DIAG_KEY_RE.test(line)) { _diagKey.push(line); _diagKeyTimes.push(d.getTime()); if (_diagKey.length > DIAG_KEY_MAX) { var ek = _diagKey.length - DIAG_KEY_MAX; _diagKey.splice(0, ek); _diagKeyTimes.splice(0, ek); } }
        _diagDirty = true;
      } catch (e) {}
      return orig.apply(null, arguments);
    };
  });
  try { diagStateInit(); } catch (e) {} // 3020: línea de tiempo de los mensajes y estado del teléfono
  window.addEventListener('error', function(e) { console.error('[ERROR] ' + (e && e.message) + ' @' + (e && e.filename) + ':' + (e && e.lineno)); });
  window.addEventListener('unhandledrejection', function(e) { console.warn('[PROMESA] ' + (e && e.reason && (e.reason.message || e.reason))); });
  function plugin() { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; }
  setTimeout(function() {
    var pl = plugin();
    if (!pl || typeof pl.loadFromFile !== 'function') { _regMarcar(); return; }
    var faltan = typeof pl.readNativeLog === 'function' ? 2 : 1, uno = function() { if (--faltan <= 0) _regMarcar(); };
    pl.loadFromFile({ filename: DIAG_FILE }).then(function(r) { if (r && r.exists && r.content) _diagPrev = r.content; }).catch(function() {}).then(uno);
    // Ronda 2785 (#87): lo que hizo la parte nativa con la app cerrada (recién abierta, es lo más valioso para el #87)
    if (typeof pl.readNativeLog === 'function') pl.readNativeLog().then(_natLeido).catch(function() {}).then(uno);
    // v9.9.48: avisos nativos de archivos (lentos, cifrado en reposo); solo estas etiquetas (sin contenido)
    if (typeof pl.addListener === 'function') pl.addListener('onRemLog', function(d) {
      if (d && (d.tag === 'FILE_IO' || d.tag === 'AT_REST')) console[d.level === 'WARN' ? 'warn' : 'log']('[NATIVO] ' + d.tag + ': ' + d.message);
    });
    if (typeof pl.deleteFile === 'function') pl.deleteFile({ filename: DIAG_OLD_FILE }).catch(function() {});
  }, 500);
  diagGuardaCon(function() {
    var pl = plugin();
    if (!_diagDirty || !pl || typeof pl.saveToFile !== 'function') return;
    _diagDirty = false;
    // Ronda 2812 (pedido del dueño: «solo una hora»): se guarda SOLO la última hora, así la próxima sesión carga
    // como «sesión anterior» un registro ya recortado y el diagnóstico no se hace enorme.
    pl.saveToFile({ filename: DIAG_FILE, content: '#guardado ' + Date.now() + '\n' + _diagSessionText(true) }).catch(function() {});
    // Refrescar el registro nativo (crece mientras la app está en segundo plano)
    if (typeof pl.readNativeLog === 'function') pl.readNativeLog().then(_natLeido).catch(function() {});
  });
  setInterval(function() { if (diagTocaGuardar(Date.now())) diagGuarda(); }, 20000); // F-210: en llamada, cada 2 min
})();

function _diagSessionText(hourOnly) {
  var key = _diagKey, lines = _diagLines, kt = _diagKeyTimes, lt = _diagTimes;
  if (hourOnly) {
    // Ronda 2784 / 28-10 (pedido del dueño): solo los últimos 30 min, para que el diagnóstico quepa al pegarlo
    var cut = Date.now() - DIAG_WINDOW_MS;
    var rec = function(ts) { return function(l, i) { return ts[i] >= cut; }; };
    key = _diagKey.filter(rec(_diagKeyTimes)); lines = _diagLines.filter(rec(_diagTimes));
    kt = _diagKeyTimes.filter(rec(_diagKeyTimes)); lt = _diagTimes.filter(rec(_diagTimes));
  }
  // F-92 (C40): lo clave que ya va en «últimas líneas» no se repite arriba: salía dos veces y las cuentas (y los mínimos de las firmas) se doblaban
  var de = desdeCola(lines, 400, DIAG_ULT_LETRAS), ult = lines.slice(de), t0 = lt.length ? lt[de] : Infinity;
  key = key.filter(function(l, i) { return kt[i] < t0 || (kt[i] === t0 && ult.indexOf(l) < 0); });
  // 3020: las líneas seguidas iguales (salvo hora y números) se compactan: un bucle se ve como bucle y no se come el resto
  return '--- eventos clave ---\n' + diagCompactLines(key.slice(-DIAG_KEY_MAX)).join('\n') + '\n--- últimas líneas ---\n' + diagCompactLines(ult).join('\n');
}

// Ronda 2812 / 28-10 (pedido del dueño: «solo 30 minutos»): recorta un texto ya guardado (la sesión anterior) a la
// ventana (DIAG_WINDOW_MS) mirando la hora al inicio de cada línea (HH:MM:SS). Las líneas sin hora (cabeceras) se mantienen.
export function _lastHourText(text) {
  if (!text) return text;
  // F-92 (C38): las líneas solo llevan la hora; con la fecha en que se guardó se sabe de qué día son (lo de ayer a esta hora no es reciente)
  var g = /^#guardado (\d+)\n/.exec(text), viejo = 0;
  if (g) { text = text.substring(g[0].length); viejo = Date.now() - Number(g[1]); }
  var now = g ? new Date(Number(g[1])) : new Date();
  var nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  return text.split('\n').filter(function(l) {
    var m = /^(\d{2}):(\d{2}):(\d{2})/.exec(l);
    if (!m) return true; // cabeceras («--- eventos clave ---», etc.): se mantienen
    var s = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
    var diff = nowSec - s; if (diff < 0) diff += 86400; // la medianoche: la hora da la vuelta
    return diff + viejo / 1000 <= DIAG_WINDOW_MS / 1000;
  }).join('\n');
}

// Garantía dura de tamaño: nunca más de MAX_DIAG_LINES líneas. Mantiene la cabecera (NEXO ID, UA) y las MÁS RECIENTES.
function _capDiag(text) {
  var lines = text.split('\n');
  if (lines.length <= MAX_DIAG_LINES) return text;
  var keepHead = lines.slice(0, 4); // cabecera: NEXO diagnóstico, NEXO ID, Build (2974), UA
  var keepTail = lines.slice(lines.length - (MAX_DIAG_LINES - keepHead.length - 1));
  return keepHead.concat(['… (diagnóstico recortado a ' + MAX_DIAG_LINES + ' líneas; se muestran las más recientes) …'], keepTail).join('\n');
}

// 2974: número de build (el workflow lo inyecta en dist/index.html como window.NEXO_BUILD; en local y en el simulador, «dev»)
export function _diagBuild() { var b = window.NEXO_BUILD; return /^\d+$/.test(String(b || '')) ? String(b) : 'dev'; }

export function _diagnosticText() {
  var bi = window.bleInterface || {};
  var head = 'NEXO diagnóstico ' + new Date().toISOString() + ' (' + DIAG_WINDOW_LABEL + ')\nNEXO ID: ' + (bi.localNexoId || '?') + '\nBuild: ' + _diagBuild() + '\nUA: ' + navigator.userAgent + '\n' + almacenDiagText(_almacen) + (_libro ? _libro + '\n' : '') + medidaTexto() + comprobanteTexto();
  // Tanto la sesión actual como la anterior se recortan a la ventana (28-10, pedido del dueño: «solo 30 minutos»)
  // Ronda 2785 (#87): el registro nativo (últimas ~150 líneas) muestra qué hizo el nativo con la app cerrada
  var nat = nativeDiagText(nativeDesde(_nativeLog, _diagCorte)); // 3245: + líneas clave anteriores (diag_native.js)
  var prev = _diagPrevVieja ? '' : _lastHourText(_diagPrev);
  // L1 (auditoría 28-10): la garantía dura de ≤ MAX_DIAG_LINES se aplica de verdad (antes _capDiag estaba definida pero
  // no se llamaba; hoy el texto cabe por construcción, pero así el tope descrito no queda sin efecto si sube una cte).
  // 3020: ESTADO (zona horaria, teléfono, caminos por contacto con su build, línea de tiempo de los mensajes) arriba de todo
  var st = ''; try { st = '\n' + diagStateText(); } catch (e) { st = ''; }
  return _capDiag(sinSobra(head + st) + nat + (prev ? '\n===== SESIÓN ANTERIOR (' + DIAG_WINDOW_LABEL + ') =====\n' + prev + '\n' : '') +
    '\n===== SESIÓN ACTUAL (' + DIAG_WINDOW_LABEL + ') =====\n' + _diagSessionText(true));
}
