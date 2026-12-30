/**
 * NEXO — Tiempo de uso y gasto de batería (3119; dueño 15-11: «el tiempo de uso de la aplicación y cuánto gasta NEXO de batería en el
 * tiempo de uso que se le da»). Para la meta de EDC («batería para un día entero»).
 * - Tiempo con la app A LA VISTA por día.
 * - Gasto de batería SIN CARGAR, separado en «con la app a la vista» y «en segundo plano», en % por hora. Se mide el nivel de batería del
 *   teléfono (getPowerStatus del nativo) al abrir y cerrar la app y cada SAMPLE_MS mientras corre; entre dos muestras sin cargar, lo que
 *   bajó se reparte según cuánto de ese rato estuvo la app a la vista.
 * Límite honesto: Android no le dice a una app cuánto gasta ELLA SOLA (eso está en Ajustes → Batería → Uso por app); esto es lo que gasta
 * el TELÉFONO mientras NEXO está a la vista o detrás, que es una buena aproximación para comparar versiones y días.
 * 3120: también los DATOS que usa NEXO (bytes recibidos + enviados, cuenta de Android de la propia app desde que se encendió el
 * teléfono): entre dos muestras se suma lo que creció, por Wi-Fi o por datos móviles si las dos muestras estaban en la misma red
 * (si no, «al cambiar de red»). Va aunque esté cargando. Un reinicio del teléfono pone la cuenta en cero: ese tramo no se cuenta.
 * Solo números, en localStorage (`nexo_power`, 14 días). Sale en el resumen diario y en el diagnóstico.
 * Perillas de prueba: window.NEXO_POWER_NOW (reloj), window.NEXO_POWER_SAMPLE_MS.
 */
import { usoToma, usoLinea, usoActToma, usoPersonaToma } from '../core/diag/uso_datos.js';
import { redToma, redWeb, lecturaToma, gastoResta, gastoSuma, gastoLineas, redMovil } from '../core/diag/uso_red.js'; // F-191 (b)
import { versionSuma, versionLineas, versionBuild } from '../core/diag/gasto_version.js'; // 26-12: el gasto de esta versión contra la anterior
import { fondoResta, fondoSuma, fondoLinea } from './usage_fondo.js'; // F-32
var CC_MAX_MA = 5000, CC_CHECK_PCT = 3; // D2: más de 5 A de media no es un teléfono; el cuadre con el % solo en tramos de ≥ 3 puntos
var ULT = 'nexo_power_ult'; // F-191 (b): la última muestra, para contar también lo gastado con la app cerrada y el servicio trabajando
var KEY = 'nexo_power', KEEP_DAYS = 14, SAMPLE_MS = 10 * 60 * 1000, MAX_GAP_MS = 12 * 3600 * 1000;
var _vis = false, _visT = 0, _visAccum = 0, _last = null, _timer = null, _inited = false;

function _now() { return (typeof window !== 'undefined' && typeof window.NEXO_POWER_NOW === 'function') ? window.NEXO_POWER_NOW() : Date.now(); }
function _lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function _load() { try { var o = JSON.parse(_lsGet(KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
function _save(o) { var ks = Object.keys(o).sort(); while (ks.length > KEEP_DAYS) delete o[ks.shift()]; _lsSet(KEY, JSON.stringify(o)); }
function _dayKey(ms) { var d = new Date(ms), p = function(n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function _day(o, k) { var d = o[k] || (o[k] = { fg: 0, fm: 0, fd: 0, bm: 0, bd: 0 }); if (d.nw == null) { d.nw = 0; d.nm = 0; d.no = 0; } return d; }
function _mb(b) { return b >= 1048576 ? _n1(b / 1048576) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
function _n1(x) { return (Math.round(x * 10) / 10).toString().replace('.', ','); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

/** Lo que bajó la batería entre dos muestras, repartido según el rato a la vista (visMs); null si no cuenta (cargando, subió, hueco). */
export function powerAccount(prev, cur, visMs) {
  if (!prev || !cur || prev.charging || cur.charging || typeof prev.level !== 'number' || typeof cur.level !== 'number') return null;
  var dt = cur.at - prev.at; if (!(dt > 0) || dt > MAX_GAP_MS) return null;
  var drop = prev.level - cur.level; if (drop < 0) return null; // subió: se cargó entre medio
  var v = Math.max(0, Math.min(dt, visMs || 0)), share = v / dt;
  var out = { fgMs: v, fgDrop: drop * share, bgMs: dt - v, bgDrop: drop * (1 - share), fuente: 'pct' };
  // D2 (13-12): con el contador de carga (BATTERY_PROPERTY_CHARGE_COUNTER, µAh; como Battery Historian) el gasto sale en mAh aunque el %
  // no baje un escalón entero. Si falta o no se puede creer, se queda el % (fuente 'pct' y el motivo): nunca se pierde el tramo.
  if (_ccOk(prev.cc) && _ccOk(cur.cc)) {
    var d = prev.cc - cur.cc, ma = (d / 1000) / (dt / 3600000);
    if (d < 0) out.motivo = 'cc_sube';
    else if (ma > CC_MAX_MA) out.motivo = 'cc_imposible';
    else if (drop >= CC_CHECK_PCT && prev.level > 0) {
      var esp = prev.cc / prev.level * drop; // lo esperado por el %: carga por punto (cc/nivel) × puntos bajados
      if (d > 2 * esp || d < esp / 2) out.motivo = 'cc_no_cuadra';
    }
    if (!out.motivo) { out.fuente = 'cc'; out.fgMah = d / 1000 * share; out.bgMah = d / 1000 * (1 - share); }
  }
  return out;
}
function _ccOk(x) { return typeof x === 'number' && isFinite(x) && x > 0 && x !== -2147483648; }

/** 3120: datos de NEXO entre dos muestras ({bytes, net: 'wifi'|'movil'|'otra'}); null si falta el dato o el teléfono se reinició. */
export function dataAccount(prev, cur) {
  if (!prev || !cur || typeof prev.rx !== 'number' || typeof cur.rx !== 'number' || typeof prev.tx !== 'number' || typeof cur.tx !== 'number') return null;
  var b = (cur.rx + cur.tx) - (prev.rx + prev.tx); if (!(b >= 0)) return null; // la cuenta volvió a cero: se reinició el teléfono
  var net = (prev.net && prev.net === cur.net) ? (cur.net === 'Wi-Fi' ? 'wifi' : (cur.net === 'datos móviles' ? 'movil' : 'otra')) : 'otra';
  return { bytes: b, net: net };
}

/** Líneas de un día: tiempo a la vista y gasto sin cargar (solo con datos suficientes: 20 min a la vista / 1 h en segundo plano). */
export function powerLines(key) {
  var d = _load()[key || _dayKey(_now())]; if (!d) return [];
  var out = [];
  // F-211: las lecturas de chats, solo desde 1 por minuto (que no se lea es lo normal y no ocupa sitio)
  if (d.fg > 0) out.push('tiempo con la app a la vista: ' + Math.max(1, Math.round(d.fg / 60000)) + ' min' + (d.lt >= 60000 && d.lc >= d.lt / 60000 ? ' · lecturas de chats: ' + _n1(d.lc / (d.lt / 60000)) + ' por min' : '')); // i18n-ok: texto para el desarrollador
  // D2: junto al %, lo mismo en mAh por el contador de carga (más fino), con los mismos mínimos de tiempo
  var parts = [], cv = d.cfm >= 20 * 60000, ca = d.cbm >= 3600000, mah = function(si, q, ms) { return si ? ', ' + Math.round(q / (ms / 3600000)) + ' mAh/h' : ''; };
  if (d.fm >= 20 * 60000) parts.push('a la vista ' + _n1(d.fd / (d.fm / 3600000)) + ' %/h (en ' + Math.round(d.fm / 60000) + ' min)' + mah(cv, d.cfa, d.cfm)); // i18n-ok: texto para el desarrollador
  if (d.bm >= 3600000) parts.push('en segundo plano ' + _n1(d.bd / (d.bm / 3600000)) + ' %/h (en ' + _n1(d.bm / 3600000) + ' h)' + mah(ca, d.cba, d.cbm)); // i18n-ok: texto para el desarrollador
  if (parts.length) out.push('batería sin cargar (teléfono): ' + parts.join(' · ')); // i18n-ok: texto para el desarrollador
  if (!cv && !ca && d.ccx) out.push('contador de carga no usado: ' + d.ccx); // i18n-ok: texto para el desarrollador
  if (typeof d.tmx === 'number') out.push('temperatura máx.: ' + (Math.round(d.tmx * 10) / 10).toFixed(1).replace('.', ',') + ' °C (' + new Date(d.tmxAt || 0).toTimeString().substring(0, 5) + ')'); // i18n-ok: texto para el desarrollador; 3256
  var fl = fondoLinea(d.f, _mb); if (fl) out.push(fl); // F-32: qué parte de lo de atrás es de Nexbeat
  out = out.concat(gastoLineas(d, _mb), versionLineas()); // F-191 (b); 26-12: esta versión contra la anterior
  var nt = (d.nw || 0) + (d.nm || 0) + (d.no || 0);
  if (nt > 0) {
    var dp = [];
    if (d.nw > 0) dp.push('Wi-Fi ' + _mb(d.nw)); // i18n-ok: texto para el desarrollador
    if (d.nm > 0) dp.push('datos móviles ' + _mb(d.nm)); // i18n-ok: texto para el desarrollador
    if (d.no > 0) dp.push('otra red ' + _mb(d.no)); // i18n-ok: texto para el desarrollador
    out.push('datos de NEXO: ' + _mb(nt) + ' (' + dp.join(' · ') + ')' + (d.act > 0 ? ' · de actualizaciones de la app ' + _mb(d.act) : '')); // i18n-ok: texto para el desarrollador
    var ul = usoLinea(d.mu, d.nm || 0, _mb); if (ul) out.push(ul); // F-82: en qué se van los datos móviles
    var rm = redMovil(d, d.nm || 0, _mb); if (rm) out.push(rm); // F-226: y por qué causa, en megas
  }
  return out;
}

function _note(fn) { try { var o = _load(); fn(_day(o, _dayKey(_now()))); _save(o); } catch (e) {} }
// tiempo a la vista hasta ahora (lo suma al día y a lo pendiente de la próxima muestra)
function _flushVis() {
  if (!_vis || !_visT) return;
  var now = _now(), ms = Math.max(0, now - _visT);
  _visAccum += ms; _visT = now;
  var le = lecturaToma(); _note(function(d) { d.fg += ms; d.lt = (d.lt || 0) + ms; d.lc = (d.lc || 0) + le; }); // F-211: lt = lo de fg desde que se cuentan
}
function _tor() { try { var n = window.bleInterface.net; return !!(n && n.tor && (n.tor.ready || n.tor.starting)); } catch (e) { return false; } } // F-226
// F-191 (b): procesador y paquetes desde la muestra anterior, también si fue antes de abrir la app y aunque esté cargando
function _gasto(cur, vis) {
  try {
    var p = _last || JSON.parse(_lsGet(ULT) || 'null'), app = redToma(), dt = p ? cur.at - p.at : 0, g = dt > 0 && dt <= MAX_GAP_MS ? gastoResta(p, cur) : null;
    var red = g && p.net === cur.net ? (cur.net === 'Wi-Fi' ? 'wifi' : cur.net === 'datos móviles' ? 'movil' : 'otra') : 'otra';
    if (g) _note(function(d) { gastoSuma(d, g, vis >= dt / 2, red, app, new Date(cur.at).getHours(), _tor()); });
    _lsSet(ULT, JSON.stringify(cur));
    return app;
  } catch (e) {}
}
// la última muestra escrita, si no es de hace demasiado
function _ult(cur) { try { var p = JSON.parse(_lsGet(ULT) || 'null'), dt = p ? cur.at - p.at : 0; return dt > 0 && dt <= MAX_GAP_MS ? p : null; } catch (e) { return null; } }
/** F-191: muestra ya escrita, para llamar justo antes de algo que puede matar la app (instalar). Nunca hace esperar más de 1,5 s ni falla. */
export function powerGuarda() {
  var t; return Promise.race([_sample(), new Promise(function(ok) { t = setTimeout(ok, 1500); })]).then(function() { clearTimeout(t); }, function() { clearTimeout(t); });
}
function _sample() {
  var pl = _plugin(); if (!pl || typeof pl.getPowerStatus !== 'function') return Promise.resolve(null);
  _flushVis();
  var vis = _visAccum; _visAccum = 0;
  return Promise.resolve(pl.getPowerStatus({ gasto: true, web: redWeb() })).then(function(r) {
    if (!r || typeof r.level !== 'number') return null;
    var cur = { at: _now(), level: r.level, charging: !!r.charging, rx: r.rx, tx: r.tx, prx: r.prx, ptx: r.ptx, net: r.net, cc: r.cc, med: r.med, temp: r.temp, v: versionBuild() };
    if (typeof r.temp === 'number') _note(function(d) { if (!(d.tmx >= r.temp)) { d.tmx = r.temp; d.tmxAt = _now(); } }); // 3256: temperatura máxima del día
    var a = powerAccount(_last, cur, vis);
    if (a) _note(function(d) {
      d.fm += a.fgMs; d.fd += a.fgDrop; d.bm += a.bgMs; d.bd += a.bgDrop;
      if (a.fuente === 'cc') { d.cfm = (d.cfm || 0) + a.fgMs; d.cfa = (d.cfa || 0) + a.fgMah; d.cbm = (d.cbm || 0) + a.bgMs; d.cba = (d.cba || 0) + a.bgMah; } // D2: mAh por contador
      else if (a.motivo) d.ccx = a.motivo; // por qué este día no fue por contador
    });
    var ant = _last || _ult(cur), da = dataAccount(ant, cur); // F-191: también lo gastado entre la última muestra y que el sistema cerrara la app
    if (da && da.bytes > 0) _note(function(d) { if (da.net === 'wifi') d.nw += da.bytes; else if (da.net === 'movil') d.nm += da.bytes; else d.no += da.bytes; });
    var ac = usoActToma(); if (ac > 0) _note(function(d) { d.act = (d.act || 0) + ac; });
    var fr = a && a.fgMs === 0 && _last ? fondoResta(_last.med, cur.med) : null; // F-32: solo el rato entero detrás y sin cargar
    if (fr) _note(function(d) { d.f = fondoSuma(d.f, fr, da ? da.bytes : 0, ac); });
    var us = usoToma(); if (Object.keys(us).length) _note(function(d) { d.mu = d.mu || {}; Object.keys(us).forEach(function(k) { d.mu[k] = (d.mu[k] || 0) + us[k]; }); }); // F-82
    versionSuma(ant, cur, a, fr, da, _gasto(cur, vis), usoPersonaToma(), ac);
    _last = cur;
    return a;
  }).catch(function() { return null; });
}
function _onVis() {
  var v = typeof document === 'undefined' || document.visibilityState !== 'hidden';
  if (v === _vis) return;
  if (v) { _sample().then(function() { _vis = true; _visT = _now(); }); } // lo de antes fue en segundo plano
  else { _flushVis(); _vis = false; _visT = 0; _sample(); }                   // lo de antes fue a la vista
}

export function powerInit() {
  if (_inited) return; _inited = true;
  try {
    _vis = typeof document === 'undefined' || document.visibilityState !== 'hidden';
    _visT = _vis ? _now() : 0;
    _sample();
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', _onVis);
    var gap = (typeof window !== 'undefined' && typeof window.NEXO_POWER_SAMPLE_MS === 'number') ? window.NEXO_POWER_SAMPLE_MS : SAMPLE_MS;
    _timer = setInterval(_sample, gap);
  } catch (e) {}
}

// Gancho de pruebas
try { if (typeof window !== 'undefined') window.__nexoPower = { lines: powerLines, account: powerAccount, data: dataAccount, sample: _sample }; } catch (e) {}
