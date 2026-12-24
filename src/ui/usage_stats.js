/**
 * NEXO — Resumen diario de uso al desarrollador (2989; pendiente importante #2 de la conversación del dueño 10-11: «responde ¿lo usan entre
 * ellos? sin preguntar»). Cuenta, en este teléfono, SOLO NÚMEROS por día: mensajes enviados y recibidos, cuántos llegaron (✓✓) y cuántos se
 * leyeron, adjuntos por tipo y con cuántos chats hubo actividad. Nunca contenido, nombres ni identificadores de terceros (los chats se
 * cuentan por una marca corta y no vuelven a salir). Al abrir la app un día nuevo, el resumen del último día completo sale al desarrollador por
 * el mismo canal cifrado del diagnóstico automático (`nexo_diag`, síntoma «resumen_diario»), una vez por día y sujeto al MISMO interruptor
 * (Perfil → Ajustes → Diagnóstico automático). Un día en que la app se abrió pero no se escribió nada también se informa (eso ES el dato).
 * Los contadores viven en localStorage (`nexo_usage`, últimos 14 días).
 * Perillas de prueba (tests/sim/usage.js): window.__nexoUsage.
 */
import { vaultSetUsageHook } from '../vault/vault_manager.js';
import { _getBLEContacts, _showToast } from './ble_helpers.js';
import { autoDiagSendSummary, autoDiagBuild } from './autodiag.js';
import { t } from './i18n.js';
import { linkStatsCompact, linkStatsLines } from './ble_base.js'; // M9c: medidas del nativo en el resumen diario
import { powerInit, powerLines } from './usage_power.js'; // 3119: tiempo de uso y batería
import { medidaLineas } from '../net/net_medida.js'; // F-85 paso 1 y F-88
import { distPush } from './usage_dist.js'; // COLA 8: muestras acotadas, mediana y percentiles
import { distExtras, pfNote, pfLines, pfClassify, pkNote, pkLines, btLinksNow, acNote, acLines, acKindOf, mtClassify, mtRoleOf, mtNote, mtLines } from './usage_extra.js'; // COLA 7, 9, 10

var KEY = 'nexo_usage', KEY_SENT = 'nexo_usage_sent', KEY_TRY = 'nexo_usage_try', KEY_FIRST = 'nexo_usage_first';
var KEEP_DAYS = 14, RETRY_MS = 60 * 60 * 1000;

function _lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function _load() { try { var o = JSON.parse(_lsGet(KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
function _save(o) {
  var keys = Object.keys(o).sort();
  while (keys.length > KEEP_DAYS) delete o[keys.shift()];
  _lsSet(KEY, JSON.stringify(o));
}
/** Día LOCAL del teléfono (AAAA-MM-DD): «ayer» es el de quien lo usa. */
export function usageDayKey(ms) {
  var d = new Date(ms == null ? Date.now() : ms), p = function(n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function _hash(s) { var h = 5381; s = String(s || ''); for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
function _day(o, key) { return o[key] || (o[key] = { o: 0, s: 0, r: 0, d: 0, rd: 0, t: {}, c: [] }); }
function _kind(m) { var a = m && m.attachmentType; return !a ? 'texto' : (/^(image|video|audio|file|location|contact)$/.test(a) ? a : 'otro'); }

/** Gancho del almacén: un mensaje NUEVO (kind 'msg') o un cambio de estado de uno propio (kind 'status'). */
function _hook(kind, cid, m, prevStatus) {
  try {
    if (!m) return;
    if (m.hidden) { // F-142: reacciones y demás acciones ocultas, aparte
      var si = kind === 'msg' ? 'ho' : kind === 'status' && (m.status === 'delivered' || m.status === 'read') && prevStatus !== 'delivered' && prevStatus !== 'read' ? 'hd' : '';
      if (!si || !m._own) return;
      var oh = _load(), dh = _day(oh, usageDayKey(m.timestamp || Date.now())); dh[si] = (dh[si] || 0) + 1; _save(oh); return;
    }
    // 3198 (resumen del 15-11 de nx0g6ef54e: «enviados 1 · llegaron (✓✓) 2»): la ✓✓ y el leído se contaban en el día en que LLEGABAN,
    // no en el del mensaje: lo enviado ayer y entregado hoy inflaba el «llegaron» de hoy. Ahora cuentan en el día del mensaje (si ese día
    // ya se informó, ya no suma: el resumen sale al día siguiente y casi todo llega antes).
    var o = _load(), day = _day(o, usageDayKey(m.timestamp || Date.now()));
    if (kind === 'msg') {
      if (m._own) day.s++; else day.r++;
      var k = _kind(m); day.t[k] = (day.t[k] || 0) + 1;
      _actNote(m); // COLA 7
      var h = _hash(cid); if (day.c.indexOf(h) < 0) day.c.push(h);
    } else if (kind === 'status' && m._own) {
      var st = m.status;
      if ((st === 'delivered' || st === 'read') && prevStatus !== 'delivered' && prevStatus !== 'read') { day.d++; _dlCloseSoon(usageDayKey(m.timestamp || Date.now()), m.msgId || m.messageId || m.id); }
      if (st === 'read' && prevStatus !== 'read') day.rd++;
    } else return;
    _save(o);
  } catch (e) {}
}

// 3081 (paso 3 del dueño 14-11: «medir en el diagnóstico la velocidad real de cada camino en mis teléfonos»): por día, cada archivo
// enviado/recibido por un camino (bytes, tiempo hasta la ✓✓ o hasta tenerlo entero) y cuánto tardó cada camino en quedar listo.
// Solo números (ni nombres ni contenido). Lo anotan ble_ack (Bluetooth/Wi-Fi/internet), wifi_direct, el buzón de archivos, lan,
// net_link y ble_interface (conexión Bluetooth) por window.NEXO_noteSpeed / NEXO_noteConnect (sin importar este módulo: sin ciclos).
var VIAS = { wifi: 'Wi-Fi local', 'wifi-direct': 'Wi-Fi Direct', internet: 'internet', buzon: 'buzón de archivos', bluetooth: 'Bluetooth', l2: 'Bluetooth (canal rápido)', ruta: 'internet al abrir el chat', aware: 'Wi-Fi Aware', hotspot: 'punto de acceso', rfcomm: 'Bluetooth clásico' }; // i18n-ok: texto para el desarrollador (B.2.10: los tres últimos)
var VIA_ORDER = ['wifi', 'aware', 'wifi-direct', 'hotspot', 'internet', 'buzon', 'bluetooth', 'l2', 'rfcomm', 'ruta']; // ruta: 3147; B.2.10: aware, hotspot, rfcomm
function _kbs(bytes, ms) { return (bytes / 1024) / Math.max(0.001, ms / 1000); }
function _n1(x) { return (Math.round(x * 10) / 10).toString().replace('.', ','); }
// M4b (CALIDAD_CAMINOS.md, hueco 2 de Bluetooth; 03-12): además de la del día, la velocidad POR CONTACTO (lo último medido con ese
// teléfono, media móvil; vale 7 días). PORQUÉ: el canal rápido, Wi-Fi Direct o Bluetooth no van igual con un teléfono viejo que con
// uno nuevo; decidir con la media del día (otro teléfono) elegía mal el camino para ESE contacto. `who`: NEXO ID o el id del camino
// (dirección Bluetooth, «lan:»/«net:»/«wd:» + NEXO ID). Solo números y un NEXO ID que ya está en la libreta; máx. 300 entradas.
var PEER_VIAS = { l2: 1, 'wifi-direct': 1, bluetooth: 1, wifi: 1, aware: 1, hotspot: 1, rfcomm: 1 };
var PEER_KEY = 'nexo_peer_speed', PEER_SPEED_MS = 7 * 86400000, PEER_MAX = 300;
function _peerOf(who) {
  var s = String(who || '').toLowerCase().trim();
  if (/^nx[0-9a-z]{8}$/.test(s)) return s;
  var m = /^(lan|net|wd):(nx[0-9a-z]{8})$/.exec(s);
  if (m) return m[2];
  try { var bi = typeof window !== 'undefined' && window.bleInterface, nx = bi && bi._macToNexoId && bi._macToNexoId.get(s.replace(/[^0-9a-f]/g, '')); if (/^nx[0-9a-z]{8}$/.test(String(nx || ''))) return String(nx); } catch (e) {}
  return '';
}
function _peerLoad() { try { var o = JSON.parse(_lsGet(PEER_KEY) || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; } }
function _peerNote(nx, k, rate) {
  var o = _peerLoad(), now = Date.now(), key = nx + '|' + k, e = o[key];
  o[key] = { r: Math.round((e && e.r > 0 && now - e.at < PEER_SPEED_MS ? (e.r + rate) / 2 : rate) * 10) / 10, at: now };
  var keys = Object.keys(o);
  if (keys.length > PEER_MAX) keys.sort(function(a, b) { return o[a].at - o[b].at; }).slice(0, keys.length - PEER_MAX).forEach(function(x) { delete o[x]; });
  _lsSet(PEER_KEY, JSON.stringify(o));
}
/** KB/s medidos con ESE contacto por ese camino (últimos 7 días), o null. */
export function usagePeerSpeed(via, dir, who) {
  try { var nx = _peerOf(who), e = nx && _peerLoad()[nx + '|' + via + '|' + (dir || 'out')]; return e && e.r > 0 && Date.now() - e.at < PEER_SPEED_MS ? e.r : null; } catch (err) { return null; }
}
export function usageNoteSpeed(via, dir, bytes, ms, who) {
  try {
    if (!VIAS[via] || !(bytes > 0) || !(ms > 0) || (dir !== 'out' && dir !== 'in')) return;
    var o = _load(), day = _day(o, usageDayKey()), k = via + '|' + dir, rate = _kbs(bytes, ms);
    try { var pnx = who ? _peerOf(who) : ''; if (pnx) _peerNote(pnx, k, rate); } catch (e0) {}
    day.v = day.v || {};
    var e = day.v[k] || (day.v[k] = { n: 0, b: 0, ms: 0, lo: rate, hi: rate });
    e.n++; e.b += bytes; e.ms += ms; e.lo = Math.min(e.lo, rate); e.hi = Math.max(e.hi, rate);
    e.s = distPush(e.s, Math.round(rate * 10) / 10, e.n); // COLA 8
    e.last = Math.round(rate * 10) / 10; e.lastAt = Date.now(); // 3261: la velocidad «de este momento» (usageRecentSpeed)
    _save(o);
    console.log('[VELOCIDAD] ' + VIAS[via] + ' ' + (dir === 'out' ? 'enviado' : 'recibido') + ': ' + _n1(bytes / 1024) + ' KB en ' + _n1(ms / 1000) + ' s = ' + _n1(rate) + ' KB/s'); // i18n-ok
  } catch (err) {}
}
// 3241 (diagnósticos del dueño 18-11: «Wi-Fi local 382,9 s», «internet de 0,5 a 62 s» en otros teléfonos): con la pantalla apagada la app queda
// CONGELADA minutos y el tiempo de «conexión lista» contaba ese congelado (medida falsa que parecía lentitud de la red). Una medida que
// abarca un rato con la app en segundo plano (o empezó en él) no cuenta.
var _lastHiddenAt = 0, _lastVisibleAt = 0;
if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
  try {
    document.addEventListener('visibilitychange', function() {
      if (document.visibilityState === 'hidden') _lastHiddenAt = Date.now(); else _lastVisibleAt = Date.now();
    });
  } catch (e) {}
}
// 3261 (diseño del dueño 20-11: «evaluar la velocidad de internet de ESE momento»): KB/s de lo último que se midió por ese camino si
// es de hace poco (30 min); si no, la media de hoy; sin datos, null (quien pregunta usa su supuesto).
var RECENT_SPEED_MS = 30 * 60000;
export function usageRecentSpeed(via, dir, who) {
  try {
    // M4b: con ESE contacto, si hay medida, en los caminos donde el otro teléfono pesa (su radio, su Wi-Fi Direct); internet, buzón y
    // ruta dependen de MI conexión de este momento (3261): ahí manda lo medido hace poco con cualquiera (wdplan.js lo atrapó)
    if (who && PEER_VIAS[via]) { var ps = usagePeerSpeed(via, dir, who); if (ps) return ps; }
    var o = _load(), day = _day(o, usageDayKey()), e = day.v && day.v[via + '|' + (dir || 'out')];
    if (!e || !(e.n > 0)) return null;
    if (e.last > 0 && e.lastAt && Date.now() - e.lastAt < RECENT_SPEED_MS) return e.last;
    return e.ms > 0 ? Math.round(_kbs(e.b, e.ms) * 10) / 10 : null;
  } catch (err) { return null; }
}
// 01-12: cuánto tarda HOY, en promedio, dejar listo un camino (Wi-Fi Direct: grupo del otro + unirse). null sin medida.
export function usageRecentConnect(via) {
  try { var d = _load()[usageDayKey()], e = d && d.k && d.k[via]; return e && e.n > 0 ? Math.round(e.ms / e.n) : null; } catch (err) { return null; }
}
export function usageNoteConnect(via, ms) {
  try {
    if (!VIAS[via] || !(ms >= 0) || ms > 600000) return;
    var t0 = Date.now() - ms;
    if ((typeof document !== 'undefined' && document && document.visibilityState === 'hidden') || _lastHiddenAt >= t0 || _lastVisibleAt >= t0) return;
    var o = _load(), day = _day(o, usageDayKey());
    day.k = day.k || {};
    var e = day.k[via] || (day.k[via] = { n: 0, ms: 0, lo: ms, hi: ms });
    e.n++; e.ms += ms; e.lo = Math.min(e.lo, ms); e.hi = Math.max(e.hi, ms);
    e.s = distPush(e.s, Math.round(ms), e.n); // COLA 8
    _save(o);
    console.log('[VELOCIDAD] ' + VIAS[via] + ' listo en ' + _n1(ms / 1000) + ' s'); // i18n-ok
  } catch (err) {}
}
// 3258 (dueño 20-11: «cuando entre el Wi-Fi Direct, sí o sí me va a aparecer en el diagnóstico y tendré datos reales»): contadores del día de
// Wi-Fi Direct, de los DOS lados (quien envía y quien recibe): cuántos intentos, cuántos salieron, por qué fallaron, cuánto tardó cada fase (crear
// el grupo, unirse), la velocidad PURA de la transferencia (sin montar el grupo), cuánto tiempo estuvo trabajando, si el Wi-Fi normal se cayó
// mientras tanto y por qué se eligió (o no) Wi-Fi Direct para un archivo. Solo números. Se mide si FUNCIONA, para arreglarlo (principio del dueño).
var _wdActive = 0; // transferencias de Wi-Fi Direct en curso (el JS no ve cuántos clientes tiene el grupo: el nativo no lo expone)
function _wdAcc(map, k, ms) { var e = map[k] || (map[k] = { n: 0, ms: 0, lo: ms, hi: ms }); e.n++; e.ms += ms; e.lo = Math.min(e.lo, ms); e.hi = Math.max(e.hi, ms); }
// F-107: banda de una frecuencia. DFS = la que comparte con radares (canales 52-64 y 100-144): ahí muchos teléfonos no pueden montar un grupo
function _wdBanda(mhz) { return mhz < 3000 ? '2,4 GHz' : mhz > 5925 ? '6 GHz' : (mhz >= 5250 && mhz <= 5330) || (mhz >= 5490 && mhz <= 5730) ? '5 GHz DFS' : '5 GHz'; }
function _wdCanal(g, ap) { return (g > 0 ? 'grupo en ' + _wdBanda(g) : 'grupo sin montar') + (ap > 0 ? ' con Wi-Fi en ' + _wdBanda(ap) : ' sin Wi-Fi'); } // i18n-ok: texto para el desarrollador
export function usageNoteWd(ev, o) {
  try {
    o = o || {};
    var all = _load(), day = _day(all, usageDayKey()), w = day.wd || (day.wd = { out: { n: 0, ok: 0, f: {} }, in: { n: 0, ok: 0, f: {} }, t: {}, x: { n: 0, b: 0, ms: 0, lo: 0, hi: 0 }, ap: { keep: 0, lost: 0, none: 0, up: 0 }, rt: 0, rc: {}, act: 0, use: {}, no: {} });
    var dir = o.dir === 'in' ? 'in' : 'out';
    if (ev === 'try') { _wdActive++; pkNote(day, 'wd', _wdActive); } else if (ev === 'ok' || ev === 'fail') _wdActive = Math.max(0, _wdActive - 1); // COLA 9: transferencias a la vez
    if ((ev === 'ok' || ev === 'fail') && typeof o.ap === 'number') { var cn = _wdCanal(o.g, o.ap), ce = (w.cn || (w.cn = {}))[cn] || (w.cn[cn] = { n: 0, ok: 0 }); ce.n++; if (ev === 'ok') ce.ok++; } // F-107
    if (ev === 'try') w[dir].n++;
    else if (ev === 'ok') { w[dir].ok++; if (o.act > 0 && o.act < 3600000) w.act += o.act; }
    else if (ev === 'fail') { var c = String(o.cause || 'otro').slice(0, 40); w[dir].f[c] = (w[dir].f[c] || 0) + 1; if (o.act > 0 && o.act < 3600000) w.act += o.act; }
    else if (ev === 'group' && o.ms >= 0) { _wdAcc(w.t, 'grupo', o.ms); if (o.attempts > 1) w.rt += o.attempts - 1; String(o.reasons || '').split(',').forEach(function(r) { if (/^\d+$/.test(r)) w.rc[r] = (w.rc[r] || 0) + 1; }); }
    else if (ev === 'join' && o.ms >= 0) _wdAcc(w.t, 'unirse', o.ms);
    else if (ev === 'xfer' && o.bytes > 0 && o.ms > 0) { var r2 = _kbs(o.bytes, o.ms), x = w.x; x.lo = x.n ? Math.min(x.lo, r2) : r2; x.hi = Math.max(x.hi, r2); x.n++; x.b += o.bytes; x.ms += o.ms; }
    else if (ev === 'ap') { // Wi-Fi normal (MHz; 0 = sin Wi-Fi) antes y después de unirse/montar el grupo
      if (!(o.before > 0)) w.ap.none++; else if (o.after > 0) { w.ap.keep++; if (o.after !== o.before) w.ap.up++; } else w.ap.lost++;
    }
    else if (ev === 'listo' && o.ms >= 0) { var li = w.li || (w.li = { n: 0, u: 0, ms: 0 }); li.n++; if (o.usado) li.u++; li.ms += o.ms; } // F-30
    else if (ev === 'use') w.use[String(o.why).slice(0, 90)] = (w.use[String(o.why).slice(0, 90)] || 0) + 1;
    else if (ev === 'no') w.no[String(o.why).slice(0, 90)] = (w.no[String(o.why).slice(0, 90)] || 0) + 1;
    else return;
    _save(all);
  } catch (err) {}
}
// 3259 (dueño 20-11: «revisar red por red: velocidad de conexión, de transporte, capacidad y fallas recurrentes… ya no es resolver problemas, es pulir»):
// (1) ENTREGA de mensajes por camino al mandar: cuántos salieron, cuántos llegaron (✓✓) y en cuánto tiempo (<1 s, <5 s, <30 s, más); lo que
//     tardó con la app en segundo plano no cuenta como lentitud de la red (3034), solo se anota como «app dormida».
// (2) SÍNTOMAS del día por tipo (zombi, enlace que abre y cierra, entrega lenta…): la serie para ver si bajan o vuelven, por build y por día.
var DEL_VIAS = { bluetooth: 'Bluetooth', wifi: 'Wi-Fi (local o Wi-Fi Direct)', internet: 'internet', jump: 'puente de otro NEXO', none: 'sin camino al salir' }; // i18n-ok: texto para el desarrollador
var DEL_ORDER = ['bluetooth', 'wifi', 'internet', 'jump', 'none'];
function _dl(day, via) { day.dl = day.dl || {}; return day.dl[via] || (day.dl[via] = { n: 0, ok: 0, b: [0, 0, 0, 0], ms: 0, hi: 0, dorm: 0 }); }
// 11-12 (diag_resumen_10-12 #4: «4 sin ✓✓ sin camino al salir, app dormida» sin decir a quién ni de cuándo): cada envío guarda a quién
// iba (los 4 últimos del NEXO ID) y cuándo salió hasta su ✓✓; el resumen nombra los que siguen sin ✓✓ con su edad (ESTANDAR §7.4).
var DEL_PEND_MAX = 8, DEL_DONE_MAX = 300;
// diag_cuadre_13-12 (resumen 12-12 de nxx48te5xl: «llegaron 9» arriba y «2 sin ✓✓ …c283 hace 21 h» por camino): la ✓✓ del almacén (la
// misma que sube «llegaron») cierra también su salida por camino, aunque diag_state ya no tenga su traza ni su respaldo (app reabierta).
// `dz` = mensajes ya cerrados ese día: el mismo hecho que llega por los dos lados cuenta UNA vez.
function _dlDone(day, k) { day.dz = day.dz || []; if (day.dz.indexOf(k) >= 0) return true; day.dz.push(k); if (day.dz.length > DEL_DONE_MAX) day.dz.shift(); return false; }
// Se cierra a los DL_CLOSE_MS: si diag_state tiene la traza, su ✓✓ (con el tiempo medido) llega antes y gana; si no, cierra esta.
var DL_CLOSE_MS = 2000;
function _dlCloseSoon(key, msgId) {
  if (!msgId) return;
  setTimeout(function() {
    try {
      var all = _load(), day = all[key]; if (!day || !day.dl) return; var k = String(msgId).slice(-12);
      var v = Object.keys(day.dl).find(function(x) { return day.dl[x].pd && day.dl[x].pd[k]; }); if (!v) return;
      if (_dlDone(day, k)) return;
      var e = day.dl[v]; e.ok++; e.dorm++; delete e.pd[k]; // (sin tiempo medible: como «con la app dormida»)
      _save(all);
    } catch (err) {}
  }, DL_CLOSE_MS);
}
export function usageNoteSent(via, nx, msgId) {
  try {
    if (!DEL_VIAS[via]) return; var all = _load(), day = _day(all, usageDayKey()), e = _dl(day, via); e.n++;
    if (msgId) { var pd = e.pd = e.pd || {}; pd[String(msgId).slice(-12)] = [String(nx || '?').slice(-4), Date.now()]; var ks = Object.keys(pd); if (ks.length > DEL_PEND_MAX) delete pd[ks[0]]; }
    _save(all);
  } catch (e) {}
}
// 06-12 (resumen S23 05-12: «sin camino al salir: salieron 7, con ✓✓ 0» con 25 de 27 llegados): t0 = cuándo salió; la ✓✓ cuenta en el
// día en que salió (como «salieron»), no en el día en que llegó, para que ese día cuadre.
export function usageNoteDelivered(via, ms, msgId, t0) {
  try {
    if (!DEL_VIAS[via]) return;
    var all = _load(), day = _day(all, usageDayKey(t0 > 0 ? t0 : undefined)), e = _dl(day, via);
    if (msgId && _dlDone(day, String(msgId).slice(-12))) { _save(all); return; } // ya la cerró la ✓✓ del almacén
    e.ok++; if (e.pd && msgId) delete e.pd[String(msgId).slice(-12)];
    var ac = msgId && _act[msgId]; if (ac) { delete _act[msgId]; if (ms >= 0) acNote(day, ac.k, via, Date.now() - ac.t0); } // COLA 7: cronómetro de actividades
    if (!(ms >= 0)) e.dorm++; // app dormida mientras esperaba: llegó, pero el tiempo no es de la red
    else { e.b[ms < 1000 ? 0 : ms < 5000 ? 1 : ms < 30000 ? 2 : 3]++; e.ms += ms; e.hi = Math.max(e.hi, ms); }
    _save(all);
  } catch (err) {}
}
export function usageNoteSymptom(kind) {
  try { kind = String(kind || '').slice(0, 40); if (!kind) return; var all = _load(), day = _day(all, usageDayKey()); day.sy = day.sy || {}; day.sy[kind] = (day.sy[kind] || 0) + 1; _save(all); } catch (e) {}
}
// COLA 7: foto/archivo/vídeo/audio propios que el usuario soltó y aún no tienen ✓✓ (en memoria, acotado)
var _act = {}, _actN = 0;
function _actNote(m) {
  var k = acKindOf(m && m.attachmentType), id = m && (m.msgId || m.messageId || m.id);
  if (!k || !id || !m._own) return;
  if (_actN >= 40) { _act = {}; _actN = 0; }
  _act[id] = { k: k, t0: m.timestamp || Date.now() }; _actN++;
}
// COLA 10: falla de un camino con su causa. Las lanzan los avisos ya escritos en el REGISTRO: diag.js pasa cada línea [WIFI]/[NET]/[JUMP]/[GW] por
// usageNoteLog (sin tocar lan.js, net/ ni ble_*); la función suelta queda para quien quiera anotarla directo.
export function usageNotePathFail(via, cause) {
  try { var all = _load(), day = _day(all, usageDayKey()); if (pfNote(day, via, cause)) _save(all); } catch (e) {}
}
export function usageNoteLog(text) {
  try { var c = pfClassify(text); if (c) usageNotePathFail(c.via, c.cause); } catch (e) {}
  try { // COLA 13: enlaces a MTU mínimo (línea [MTU] de ble_send.js)
    var mt = mtClassify(text); if (!mt) return;
    var all = _load(), day = _day(all, usageDayKey());
    if (mtNote(day, mt.id, mt.mtu, mtRoleOf(typeof window !== 'undefined' && window.bleInterface, mt.id))) _save(all);
  } catch (e2) {}
}
// COLA 9: pico de enlaces Bluetooth abiertos a la vez (lee window.bleInterface._deviceStates, sin tocarlo). Cada 45 s y solo con la app despierta.
var BT_SAMPLE_MS = 45000;
export function usageSampleBt() {
  try {
    if (typeof document !== 'undefined' && document && document.visibilityState === 'hidden') return 0;
    var bi = typeof window !== 'undefined' && window.bleInterface; if (!bi) return 0;
    var n = btLinksNow(bi); if (!n) return 0;
    var all = _load(), day = _day(all, usageDayKey());
    if (pkNote(day, 'bt', n)) _save(all);
    return n;
  } catch (e) { return 0; }
}
function _pendTxt(e) {
  var pd = e && e.pd, ks = pd ? Object.keys(pd) : []; if (!ks.length) return '';
  var now = Date.now();
  return ' · sin ✓✓' + (e.n - e.ok > ks.length ? ' (los ' + ks.length + ' últimos)' : '') + ': ' + ks.map(function(k) { var m = Math.max(0, Math.round((now - pd[k][1]) / 60000)); return '…' + pd[k][0] + ' hace ' + (m >= 120 ? Math.round(m / 60) + ' h' : m + ' min'); }).join(', '); // i18n-ok: texto para el desarrollador
}
function _delLines(d) {
  var out = [];
  var parts = DEL_ORDER.filter(function(v) { return d.dl && d.dl[v] && d.dl[v].n; }).map(function(v) {
    var e = d.dl[v], timed = e.b[0] + e.b[1] + e.b[2] + e.b[3], pend = e.n - e.ok;
    return DEL_VIAS[v] + ': salieron ' + e.n + ', con ✓✓ ' + e.ok + (pend > 0 ? ' (' + pend + ' sin ✓✓ aún)' : '') + // i18n-ok
      (timed ? ' · <1 s ' + e.b[0] + ', <5 s ' + e.b[1] + ', <30 s ' + e.b[2] + ', más ' + e.b[3] + ' · media ' + _n1(e.ms / timed / 1000) + ' s, máx. ' + _n1(e.hi / 1000) + ' s' : '') +
      (e.dorm ? ' · con la app dormida ' + e.dorm : '') + _pendTxt(e); // i18n-ok: texto para el desarrollador
  });
  if (parts.length) { out.push('  entrega de mensajes por camino al salir (hasta la ✓✓; incluye archivos):'); parts.forEach(function(x) { out.push('    ' + x); }); } // i18n-ok
  // diag_cuadre_13-12: Σ salieron por camino = enviados; lo que falta se dice (no se deja que el lector lo reste)
  var nDl = d.dl ? Object.keys(d.dl).reduce(function(a, v) { return a + (d.dl[v].n || 0); }, 0) : 0;
  if (parts.length && d.s > nDl) out.push('    sin camino apuntado: ' + (d.s - nDl) + ' de ' + d.s + ' enviados'); // i18n-ok: texto para el desarrollador
  var sy = d.sy && Object.keys(d.sy).map(function(k) { return k + ' ×' + d.sy[k]; }).join(', ');
  if (sy) out.push('  síntomas de hoy: ' + sy); // i18n-ok
  return out;
}
function _wdCounts(m) { var k = Object.keys(m || {}); return k.map(function(c) { return c + ' ×' + m[c]; }).join(', '); }
function _wdLines(d) {
  var w = d && d.wd, out = [];
  if (!w) return out;
  var side = function(dir) {
    var e = w[dir]; if (!e.n) return '';
    var nf = 0, f = _wdCounts(e.f); Object.keys(e.f).forEach(function(c) { nf += e.f[c]; });
    var pend = e.n - e.ok - nf; // intentos sin resultado (en curso, o la app se cerró a mitad)
    return (dir === 'out' ? 'enviar ' : 'recibir ') + e.n + ' (salieron ' + e.ok + (nf ? ', fallaron ' + nf + ': ' + f : '') + (pend > 0 ? ', sin resultado ' + pend : '') + ')'; // i18n-ok
  };
  var s1 = [side('out'), side('in')].filter(Boolean).join(' · ');
  if (s1) out.push('  Wi-Fi Direct hoy: ' + s1 + (w.act ? ' · trabajando ' + _n1(w.act / 60000) + ' min en total' : '')); // i18n-ok
  var t = [];
  if (w.t.grupo) t.push('crear el grupo (quien recibe) ' + _n1(w.t.grupo.ms / w.t.grupo.n / 1000) + ' s' + (w.t.grupo.n > 1 ? ' (' + w.t.grupo.n + ' veces, de ' + _n1(w.t.grupo.lo / 1000) + ' a ' + _n1(w.t.grupo.hi / 1000) + ')' : '') + (w.rt ? ', ' + w.rt + ' reintento(s) del sistema' + (_wdCounts(w.rc) ? ' con código ' + _wdCounts(w.rc) : '') : '')); // i18n-ok
  if (w.t.unirse) t.push('unirse al grupo (quien envía) ' + _n1(w.t.unirse.ms / w.t.unirse.n / 1000) + ' s' + (w.t.unirse.n > 1 ? ' (' + w.t.unirse.n + ' veces, de ' + _n1(w.t.unirse.lo / 1000) + ' a ' + _n1(w.t.unirse.hi / 1000) + ')' : '')); // i18n-ok
  if (w.x.n) t.push('velocidad pura de la transferencia ' + _n1(_kbs(w.x.b, w.x.ms)) + ' KB/s' + (w.x.n > 1 ? ' (' + w.x.n + ' veces, de ' + _n1(w.x.lo) + ' a ' + _n1(w.x.hi) + ')' : '')); // i18n-ok
  if (t.length) out.push('  Wi-Fi Direct tiempos: ' + t.join(' · ')); // i18n-ok
  if (w.li) out.push('  Wi-Fi Direct preparado al abrir el chat: ' + w.li.n + (w.li.n === 1 ? ' vez' : ' veces') + ', usado ' + w.li.u + ', montado ' + _n1(w.li.ms / 60000) + ' min en total'); // i18n-ok
  var ap = w.ap;
  if (ap.keep || ap.lost || ap.none) out.push('  Wi-Fi Direct y el Wi-Fi normal: seguía conectado ' + ap.keep + (ap.up ? ' (cambió de canal ' + ap.up + ')' : '') + ' · se cayó ' + ap.lost + ' · no había Wi-Fi ' + ap.none); // i18n-ok
  if (w.cn) out.push('  Wi-Fi Direct por canal (salieron de intentos): ' + Object.keys(w.cn).map(function(k) { return k + ': ' + w.cn[k].ok + ' de ' + w.cn[k].n; }).join(' · ')); // i18n-ok: F-107
  var u = _wdCounts(w.use), n = _wdCounts(w.no);
  if (u || n) out.push('  Wi-Fi Direct en archivos de 20 KB o más: elegido por ' + (u || 'ninguno') + ' · no se pudo usar por ' + (n || 'ninguno')); // i18n-ok
  return out;
}
// M9c (§5.7): la última foto del día de lo que cuenta el nativo (getLinkStats, la lee diag_state cada minuto). Sin nombres: cola del ID.
export function usageNoteLinkStats(st) {
  try { var c = linkStatsCompact(st); if (!c) return false; var all = _load(); _day(all, usageDayKey()).ls = c; _save(all); return true; } catch (e) { return false; }
}
/** Líneas de velocidad y conexión de un día (para el resumen diario y el diagnóstico); [] si no hay datos. */
// 06-12 (auditoría, hallazgo 15): fallos en decisiones de enrutado (antes se tragaban en silencio); solo en el de hoy (vive en memoria)
function _rutaErrLines(key) {
  try {
    var re = (key == null || key === usageDayKey()) && typeof window !== 'undefined' && window.NEXO_rutaErr;
    if (re && re.total) return ['  Errores en decisiones de ruta: ' + re.total + ' (' + Object.keys(re.por).map(function(k) { return k + ' ×' + re.por[k]; }).join(', ') + ')']; // i18n-ok
  } catch (e) {}
  return [];
}
export function usageSpeedLines(key) {
  var d = _load()[key || usageDayKey()], out = [];
  if (!d) return _rutaErrLines(key);
  VIA_ORDER.forEach(function(v) {
    var parts = [];
    ['out', 'in'].forEach(function(dir) {
      var e = d.v && d.v[v + '|' + dir]; if (!e || !e.n) return;
      parts.push((dir === 'out' ? 'enviados ' : 'recibidos ') + e.n + ', media ' + _n1(_kbs(e.b, e.ms)) + ' KB/s' + (e.n > 1 ? distExtras(e.s, 'KB/s', 'p10') + ' (de ' + _n1(e.lo) + ' a ' + _n1(e.hi) + ')' : '')); // i18n-ok
    });
    if (parts.length) out.push('  archivos por ' + VIAS[v] + ': ' + parts.join(' · ')); // i18n-ok
  });
  var con = VIA_ORDER.filter(function(v) { return d.k && d.k[v] && d.k[v].n; }).map(function(v) {
    var e = d.k[v]; return VIAS[v] + ' ' + _n1(e.ms / e.n / 1000) + ' s' + (e.n === 1 ? ' (1 vez)' : distExtras((e.s || []).map(function(x) { return x / 1000; }), 's') + ' (' + e.n + ' veces, de ' + _n1(e.lo / 1000) + ' a ' + _n1(e.hi / 1000) + ')'); // i18n-ok
  });
  if (con.length) out.push('  conexión lista en (media): ' + con.join(' · ')); // i18n-ok
  out = out.concat(_wdLines(d)); // 3258
  out = out.concat(_rutaErrLines(key)); // 06-12 (hallazgo 15)
  out = out.concat(_delLines(d)); // 3259
  out = out.concat(acLines(d), pfLines(d), pkLines(d), mtLines(d)); // COLA 7 (cronómetro), 10 (fallas por camino), 9 (picos)
  if (d.ls && !(key == null || key === usageDayKey())) out = out.concat(linkStatsLines(d.ls)); // M9c: solo en el resumen de un día pasado (hoy ya sale en el diagnóstico en vivo)
  return out;
}
if (typeof window !== 'undefined') { window.NEXO_recentSpeed = usageRecentSpeed; window.NEXO_noteSpeed = usageNoteSpeed; window.NEXO_noteConnect = usageNoteConnect; window.NEXO_recentConnect = usageRecentConnect; window.NEXO_noteWd = usageNoteWd; window.NEXO_noteSent = usageNoteSent; window.NEXO_noteDelivered = usageNoteDelivered; window.NEXO_speedLines = usageSpeedLines; window.NEXO_noteLog = usageNoteLog; window.NEXO_notePathFail = usageNotePathFail; window.NEXO_noteLinkStats = usageNoteLinkStats; }

/** Texto del resumen de un día (solo números). */
export function usageSummaryText(key) {
  var d = _load()[key]; if (!d) return null;
  var tipos = ['image', 'video', 'audio', 'file', 'location', 'contact', 'otro'].filter(function(k) { return d.t && d.t[k]; }).map(function(k) { return k + ' ' + d.t[k]; }).join(' · ') || 'ninguno';
  var contactos = 0, grupos = 0; try { contactos = (_getBLEContacts() || []).length; } catch (e) {}
  try { var gs = window.bleInterface && window.bleInterface.groups; grupos = gs && typeof gs.all === 'function' ? (gs.all() || []).length : 0; } catch (e) {}
  var nc = d.c ? d.c.length : 0; // diag_cuadre_13-12: el numerador cuenta chats (grupos y no-contactos incluidos): el denominador también
  return 'abierta la app: ' + (d.o ? 'sí' : 'no') + '\n' +
    'mensajes enviados: ' + d.s + ' · recibidos: ' + d.r + '\n' +
    'de los enviados: llegaron (✓✓) ' + d.d + ' · leídos ' + d.rd + '\n' + // i18n-ok: texto para el desarrollador
    (d.ho || d.hd ? 'acciones ocultas (reacciones y demás), aparte: enviadas ' + (d.ho || 0) + ' · ✓✓ ' + (d.hd || 0) + '\n' : '') + // i18n-ok: F-142
    'por tipo (enviados y recibidos): texto ' + (d.t.texto || 0) + ' · adjuntos: ' + tipos + '\n' +
    'chats con actividad: ' + nc + ' de ' + Math.max(nc, contactos + grupos) + ' chats (' + contactos + ' contactos, ' + grupos + ' grupos)' + // i18n-ok
    (function() { var sl = usageSpeedLines(key); return sl.length ? '\nvelocidad por camino:\n' + sl.join('\n') : ''; })() + // i18n-ok: 3081
    (function() { var pw = powerLines(key); return pw.length ? '\n' + pw.join('\n') : ''; })() +
    (function() { var md = []; try { md = medidaLineas(new Date(key + 'T12:00:00').getTime()); } catch (e) {} return md.length ? '\nrelés y red:\n' + md.join('\n').substring(0, 1800) : ''; })(); // i18n-ok i18n-ok: 3119 tiempo de uso y batería
}

/** Manda el resumen del último día COMPLETO sin enviar (el de hoy no: está a medias). Devuelve el estado, p. ej. 'enviado', 'ya_enviado', 'sin_datos'. */
export function usageMaybeSend(force) {
  var today = usageDayKey(), o = _load(), sentUpTo = _lsGet(KEY_SENT) || '';
  var days = Object.keys(o).filter(function(k) { return k < today && k > sentUpTo; }).sort();
  if (!days.length) return 'sin_datos';
  var key = days[days.length - 1];           // el más reciente sin enviar (si hubo varios días sin abrir, solo ese: lo viejo ya no importa)
  if (!force && Date.now() - (parseInt(_lsGet(KEY_TRY), 10) || 0) < RETRY_MS) return 'espera';
  _lsSet(KEY_TRY, String(Date.now()));
  var text = usageSummaryText(key);
  if (!text) return 'sin_datos';
  var r = autoDiagSendSummary(key, text);
  if (r === 'enviado' || r === 'local') {
    _lsSet(KEY_SENT, key);
    console.log('[USO] resumen de ' + key + ' mandado (' + r + ')');
    if (!_lsGet(KEY_FIRST) && r === 'enviado') { _lsSet(KEY_FIRST, '1'); try { _showToast(t('usage_first_toast', 'Una vez al día se manda al desarrollador un resumen de uso: solo números, sin mensajes ni nombres. Puedes apagarlo en Perfil.'), 'info'); } catch (e) {} }
    return r === 'local' ? 'enviado' : r;
  }
  console.log('[USO] resumen de ' + key + ' no se mandó: ' + r);
  if (r === 'apagado') _lsSet(KEY_SENT, key);   // apagado a propósito: no se junta para después
  return r;
}

/** Arranque (main.js): engancha los contadores, marca el día como «abierta» y, ya con la app en marcha, manda el resumen pendiente. */
export function usageInit() {
  powerInit(); // 3119
  try { setInterval(usageSampleBt, BT_SAMPLE_MS); setTimeout(usageSampleBt, 5000); } catch (eB) {} // COLA 9
  try { window.addEventListener('nexo:diag:reporte', function(e) { usageNoteSymptom(e && e.detail && e.detail.kind); }); } catch (e0) {} // 3259 · F-92: TODOS los síntomas (autoDiagReport), no solo los que llegan por evento
  try {
    vaultSetUsageHook(_hook);
    var o = _load(); _day(o, usageDayKey()).o = 1; _save(o);
    setTimeout(function() { usageMaybeSend(false); }, 25000);
    document.addEventListener('visibilitychange', function() {
      if (document.visibilityState === 'visible') { var o2 = _load(); _day(o2, usageDayKey()).o = 1; _save(o2); usageMaybeSend(false); }
    });
  } catch (e) {}
}

try { if (typeof window !== 'undefined') window.__nexoUsage = { noteLinkStats: usageNoteLinkStats, key: usageDayKey, text: usageSummaryText, send: usageMaybeSend, load: _load, build: autoDiagBuild, hook: _hook }; } catch (e) {}
