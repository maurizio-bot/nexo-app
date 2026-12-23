/**
 * NEXO — Línea de base del Bluetooth (fase 2, paso 0; `docs/PLAN_BLUETOOTH_28-11.md` §5.7 y §7).
 * Solo CUENTA, no cambia ninguna conducta. Sirve para comparar cada paso de la fase 2 con cómo estaba antes:
 * - reconexiones por contacto: un enlace Bluetooth que queda listo con un contacto que ya tuvo uno listo en los últimos 10 min
 *   (total del día y el máximo en un minuto);
 * - cortes NUESTROS de enlaces listos, por motivo (repetido, tope, medio muerto, la app, cámara);
 * - segundos con enlace repetido (dos enlaces Bluetooth listos con el mismo contacto a la vez), medidos en cada ciclo del vigilante;
 * - escaneos pedidos por la app: total del día y el máximo en 30 s (Android admite 5 por 30 s y a la sexta falla sin avisar).
 * Solo números, en localStorage (`nexo_bt_base`, 14 días). Sale en el diagnóstico («Bluetooth de hoy»).
 * Perilla de prueba: window.NEXO_BASE_NOW (reloj). Sin importar nada de la app: lo llama `_safeNativeCall` (ble_helpers).
 */
var KEY = 'nexo_bt_base', KEEP_DAYS = 14, RECONN_MS = 10 * 60 * 1000, MAX_TICK_MS = 15000;
var LIVE = { ready_to_chat: 1, notifications_ready: 1 };
var _data = null, _dirty = false;
var _lastLive = {};   // nx → última vez con un enlace Bluetooth listo
var _times = {};      // nx → horas de las reconexiones del último minuto
var _pend = {};       // enlace listo del que aún no se sabe de quién es → hora en que quedó listo
var _scans = [];      // horas de los escaneos de los últimos 30 s
var _lastTick = 0;

function _now() { return (typeof window !== 'undefined' && typeof window.NEXO_BASE_NOW === 'function') ? window.NEXO_BASE_NOW() : Date.now(); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
function _nx(n) { return (n || '').toString().toLowerCase().trim(); }
function _isBt(key) { return !/^(lan|net|wd)/i.test(String(key || '')); }
function _dayKey(ms) { var d = new Date(ms), p = function(n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function _load() {
  if (_data) return _data;
  try { _data = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { _data = null; }
  if (!_data || typeof _data !== 'object') _data = {};
  return _data;
}
function _day() {
  var o = _load(), k = _dayKey(_now());
  var d = o[k] || (o[k] = {});
  if (!d.rc) d.rc = {}; if (!d.cut) d.cut = {}; if (!d.dup) d.dup = {};
  if (d.sc == null) { d.sc = 0; d.scMax = 0; }
  return d;
}
function _save() {
  if (!_dirty || !_data) return;
  _dirty = false;
  try { var ks = Object.keys(_data).sort(); while (ks.length > KEEP_DAYS) delete _data[ks.shift()]; localStorage.setItem(KEY, JSON.stringify(_data)); } catch (e) {}
}
function _nxOf(bi, key) { try { return _nx(bi && bi._macToNexoId && bi._macToNexoId.get(_mac(key))); } catch (e) { return ''; } }

function _ready(nx, t) {
  var last = _lastLive[nx];
  if (last && t - last <= RECONN_MS) {
    var d = _day(), r = d.rc[nx] || (d.rc[nx] = { n: 0, mx: 0 });
    var ts = (_times[nx] || []).filter(function(x) { return t - x < 60000; });
    ts.push(t); _times[nx] = ts;
    r.n++; if (ts.length > r.mx) r.mx = ts.length;
    _dirty = true;
  }
  if (!last || t > last) _lastLive[nx] = t;
}

/** Cambio de estado de un enlace (lo llama `_setDeviceState`): prev y next son los nombres de estado. */
export function baseLink(bi, deviceId, prev, next) {
  try {
    if (!_isBt(deviceId)) return;
    var key = _mac(deviceId), was = !!LIVE[prev], is = !!LIVE[next];
    if (was === is) return;
    var now = _now(), nx = _nxOf(bi, key);
    if (is) { if (nx) _ready(nx, now); else _pend[key] = now; }
    else { delete _pend[key]; if (nx) _lastLive[nx] = now; }
  } catch (e) {}
}

/** Un corte NUESTRO (justo antes de pedirlo al nativo): solo cuenta si el enlace estaba listo. */
export function baseCut(bi, deviceId, why) {
  // paso 1: la vista sabe que este corte es nuestro (no da por listo otra vez un enlace que se está cortando)
  try { if (bi && bi._linkCutAt && _isBt(deviceId)) bi._linkCutAt.set(_mac(deviceId), Date.now()); } catch (e0) {}
  try {
    if (!_isBt(deviceId) || !bi || !bi._deviceStates) return;
    var st = bi._deviceStates.get(_mac(deviceId));
    if (!st || !LIVE[st.state]) return;
    var d = _day(); d.cut[why] = (d.cut[why] || 0) + 1; _dirty = true;
  } catch (e) {}
}

/** Un escaneo pedido por la app. */
export function baseScan() {
  try {
    var now = _now(), d = _day();
    _scans = _scans.filter(function(x) { return now - x < 30000; }); _scans.push(now);
    d.sc++; if (_scans.length > d.scMax) d.scMax = _scans.length;
    _dirty = true;
  } catch (e) {}
}

/** Cada ciclo del vigilante: segundos con enlace repetido, enlaces que ya se sabe de quién son, y guardar. */
export function baseTick(bi) {
  try {
    var now = _now(), gap = _lastTick ? Math.min(Math.max(now - _lastTick, 0), MAX_TICK_MS) : 0, by = {};
    _lastTick = now;
    if (bi && bi._deviceStates) bi._deviceStates.forEach(function(st, key) {
      if (!_isBt(key) || !st || !LIVE[st.state]) return;
      var nx = _nxOf(bi, key);
      if (!nx) return;
      if (_pend[key]) { var t = _pend[key]; delete _pend[key]; _ready(nx, t); }
      _lastLive[nx] = now;
      by[nx] = (by[nx] || 0) + 1;
    });
    Object.keys(_pend).forEach(function(k) { if (now - _pend[k] > RECONN_MS) delete _pend[k]; });
    if (gap > 0) Object.keys(by).forEach(function(nx) {
      if (by[nx] < 2) return;
      var d = _day(); d.dup[nx] = Math.round(((d.dup[nx] || 0) + gap / 1000) * 10) / 10; _dirty = true;
    });
    _save();
  } catch (e) {}
}

var WHY = { medio_muerto: 'medio muerto', app: 'la app', camara: 'cámara' }; // i18n-ok: texto para el desarrollador

/** Líneas para el diagnóstico. `nameOf(nx)` da el nombre corto del contacto. */
export function baseLines(nameOf) {
  var out = [];
  try {
    var o = _load(), k = _dayKey(_now()), d = o[k];
    if (!d) return out;
    var nm = function(nx) { try { return typeof nameOf === 'function' ? nameOf(nx) : '…' + nx.slice(-4); } catch (e) { return '…' + nx.slice(-4); } };
    var rc = d.rc || {}, rk = Object.keys(rc).sort(function(a, b) { return rc[b].n - rc[a].n; }), rn = rk.reduce(function(s, x) { return s + rc[x].n; }, 0);
    out.push('  reconexiones: ' + rn + (rk.length ? ' · ' + rk.slice(0, 8).map(function(x) { return nm(x) + ' ' + rc[x].n + ' (máx ' + rc[x].mx + '/min)'; }).join(' · ') : '')); // i18n-ok
    var cut = d.cut || {}, ck = Object.keys(cut), cn = ck.reduce(function(s, x) { return s + cut[x]; }, 0);
    out.push('  cortes nuestros de enlaces listos: ' + cn + (ck.length ? ' (' + ck.map(function(x) { return (WHY[x] || x) + ' ' + cut[x]; }).join(', ') + ')' : '')); // i18n-ok
    var dup = d.dup || {}, dk = Object.keys(dup).sort(function(a, b) { return dup[b] - dup[a]; }), dn = dk.reduce(function(s, x) { return s + dup[x]; }, 0);
    out.push('  enlace repetido: ' + Math.round(dn) + ' s' + (dk.length ? ' (' + dk.slice(0, 8).map(function(x) { return nm(x) + ' ' + Math.round(dup[x]) + ' s'; }).join(', ') + ')' : '')); // i18n-ok
    out.push('  escaneos pedidos por la app: ' + (d.sc || 0) + ' (máx ' + (d.scMax || 0) + ' en 30 s)'); // i18n-ok
  } catch (e) {}
  return out;
}

/**
 * M9c (plan §5.7): las medidas que cuenta el NATIVO (LinkFsm, también con la app cerrada), tal como las da `getLinkStats`:
 * { since, readyMs: [ms…], reconn: { nx: [veces, máx/min] }, cuts: { motivo: n }, dupS: { nx: s }, frozen: { nx: n } }.
 * Devuelve las líneas del diagnóstico (vacío si no hay nada que contar).
 */
export function linkStatsLines(st, nameOf) {
  var out = [];
  try {
    if (!st || typeof st !== 'object') return out;
    var nm = function(nx) { try { return typeof nameOf === 'function' ? nameOf(nx) : '…' + String(nx).slice(-4); } catch (e) { return '…' + String(nx).slice(-4); } };
    var hh = function(t) { var d = new Date(t); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
    var s1 = function(ms) { return (Math.round(ms / 100) / 10) + ' s'; };
    var rd = (st.readyMs || []).map(Number).filter(function(x) { return x >= 0; });
    var rc = st.reconn || {}, cut = st.cuts || {}, dup = st.dupS || {}, fr = st.frozen || {};
    var sc = st.scan && typeof st.scan === 'object' && (st.scan.porHora > 0 || st.scan.negados > 0) ? st.scan : null, sr = st.sinRed && typeof st.sinRed === 'object' ? st.sinRed : {};
    var sd = Object.keys(sr).filter(function(d) { return /^\d{4}-\d\d-\d\d$/.test(d) && Array.isArray(sr[d]); }).sort().reverse().slice(0, 7);
    if (!rd.length && !Object.keys(rc).length && !Object.keys(cut).length && !Object.keys(dup).length && !Object.keys(fr).length && !sc && !sd.length) return out;
    out.push('  medido por el nativo' + (st.since ? ' desde ' + hh(st.since) : '') + ':'); // i18n-ok: texto para el desarrollador
    if (rd.length) {
      var so = rd.slice().sort(function(a, b) { return a - b; });
      out.push('  de conectado a listo: mediana ' + s1(so[Math.floor(so.length / 2)]) + ', máx ' + s1(so[so.length - 1]) + ' (' + so.length + ' veces)'); // i18n-ok
    }
    var rk = Object.keys(rc).sort(function(a, b) { return rc[b][0] - rc[a][0]; }), rn = rk.reduce(function(s, x) { return s + (rc[x][0] || 0); }, 0);
    out.push('  reconexiones (< 10 min): ' + rn + (rk.length ? ' · ' + rk.slice(0, 8).map(function(x) { return nm(x) + ' ' + rc[x][0] + ' (máx ' + rc[x][1] + '/min)'; }).join(' · ') : '')); // i18n-ok
    var ck = Object.keys(cut).sort(), cn = ck.reduce(function(s, x) { return s + cut[x]; }, 0);
    out.push('  cortes nuestros de enlaces listos: ' + cn + (ck.length ? ' (' + ck.map(function(x) { return (WHY[x] || x.replace(/_/g, ' ')) + ' ' + cut[x]; }).join(', ') + ')' : '')); // i18n-ok
    var dk = Object.keys(dup).filter(function(x) { return dup[x] > 0; }).sort(function(a, b) { return dup[b] - dup[a]; });
    if (dk.length) out.push('  enlace repetido: ' + dk.reduce(function(s, x) { return s + dup[x]; }, 0) + ' s (' + dk.slice(0, 8).map(function(x) { return nm(x) + ' ' + dup[x] + ' s'; }).join(', ') + ')'); // i18n-ok
    if (sc) { // M1c (§5.7): escaneos de TODO el proceso; el máximo en 30 s debe ser ≤ 4 (5 si lo pidió el usuario)
      var pq = sc.porQuien && typeof sc.porQuien === 'object' ? Object.keys(sc.porQuien).map(function(k) { return k + ' ' + sc.porQuien[k]; }).join(', ') : '';
      out.push('  escaneos (todo el proceso): ' + (sc.en30 || 0) + ' en 30 s, máx ' + (sc.max30 || 0) + ' · ' + (sc.porHora || 0) + ' en la última hora' + (pq ? ' (' + pq + ')' : '') + // i18n-ok
        // M1c paso B: «negados» = peticiones que esperaron su turno (cupo, transferencia, fallo de Android); el plan las arranca solo después
        (sc.negados ? ' · esperaron su turno ' + sc.negados + (sc.ultimoNo ? ' (último: ' + sc.ultimoNo + ')' : '') : '') + (sc.bloqueo ? ' · bloqueado: ' + sc.bloqueo : '') + // i18n-ok
        (sc.piden ? ' · piden ahora: ' + String(sc.piden).toLowerCase() : '') + (sc.xfer ? ' · con transferencia' : '')); // i18n-ok: texto para el desarrollador
    }
    if (sd.length) out.push('  buscando contactos sin internet (app oculta o cerrada): ' + sd.map(function(d) { return d.slice(5) + ' ' + (sr[d][0] | 0) + ' escaneos en ' + (sr[d][1] | 0) + ' min'; }).join(' · ')); // i18n-ok: F-BTSINRED-c
    var fk = Object.keys(fr);
    if (fk.length) out.push('  congelados ahora: ' + fk.slice(0, 8).map(function(x) { return nm(x) + ' ×' + fr[x]; }).join(', ')); // i18n-ok
  } catch (e) {}
  return out;
}

/**
 * M9c (§5.7 «y en el resumen diario»): copia corta de las medidas del nativo para guardarla en el día (usage_stats) — la última foto del
 * día manda (el nativo cuenta desde su arranque: `since`). Solo números y la cola del NEXO ID; topes para no engordar el almacenamiento.
 * null si no hay nada contado.
 */
export function linkStatsCompact(st) {
  if (!st || typeof st !== 'object' || !linkStatsLines(st).length) return null;
  var tail = function(nx) { return String(nx).slice(-4); };
  var pick = function(o, n) { var r = {}; Object.keys(o || {}).slice(0, n).forEach(function(k) { r[tail(k)] = o[k]; }); return r; };
  var cuts = {}; Object.keys(st.cuts || {}).slice(0, 12).forEach(function(k) { cuts[k] = st.cuts[k]; });
  return { since: Number(st.since) || 0, readyMs: (st.readyMs || []).map(Number).filter(function(x) { return x >= 0; }).slice(-60),
    reconn: pick(st.reconn, 12), cuts: cuts, dupS: pick(st.dupS, 12), frozen: pick(st.frozen, 12),
    scan: st.scan && typeof st.scan === 'object' ? { en30: st.scan.en30 | 0, max30: st.scan.max30 | 0, porHora: st.scan.porHora | 0, negados: st.scan.negados | 0 } : undefined, sinRed: st.sinRed && typeof st.sinRed === 'object' ? st.sinRed : undefined };
}

// Gancho de pruebas
export function baseReset() { _data = null; _dirty = false; _lastLive = {}; _times = {}; _pend = {}; _scans = []; _lastTick = 0; try { localStorage.removeItem(KEY); } catch (e) {} }
try { if (typeof window !== 'undefined') window.__nexoBtBase = { link: baseLink, cut: baseCut, scan: baseScan, tick: baseTick, lines: baseLines, reset: baseReset, data: function() { return _load(); } }; } catch (e) {}
