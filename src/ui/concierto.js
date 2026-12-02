/**
 * MODO CONCIERTO (docs/MODO_CONCIERTO.md: diseño cerrado con el dueño el 25-11; esta es la parte de la app, 02-12).
 * Es un INTERRUPTOR del grupo (no otro tipo de grupo): quien lo enciende y quien acepta la invitación (con el aviso amarillo) entran
 * al modo durante 12 h (cada quien las suyas; renovables). Dentro del modo, cualquiera busca a cualquiera SIN pedir permiso cada vez
 * (el consentimiento se dio al aceptar) y el buscado lo ve («Ana te está buscando», silencioso). Reglas contra el abuso:
 *  - RECÍPROCO: solo busca quien también puede ser buscado (los dos con el modo encendido en ese grupo);
 *  - TRANSPARENTE: el buscado siempre lo sabe; SIN HISTORIAL: al terminar no queda ninguna ubicación guardada;
 *  - nunca con un bloqueado; TODO VENCE SOLO: el modo a las 12 h (15 min antes, «¿Sigues…?»), cada búsqueda a los 20 min.
 * Por dentro, en el grupo guardado (groups.js, nexo_groups.json): g.cc = { me: hasta cuándo estoy yo (0 = fuera), mem: { nx: hasta }
 * de los demás, inv: { by, at } invitación pendiente, ask: cuándo se preguntó «¿Sigues?» }.
 * Entre teléfonos, acciones ocultas por el chat de cada miembro (cifradas, cualquier camino, sin aviso ni burbuja):
 *   {type:'nexo_act', act:'cc', g, op, …}  op = inv (te invito; u = hasta cuándo estoy yo) · on (estoy, hasta u; r:1 = respuesta, no
 *   se contesta) · off (salí) · seek (te busco hasta u) · unseek (ya no; f:1 = te encontré) · loc (mi ubicación, la manda el buscado
 *   cada 15 s mientras lo buscan) · call (búsquenme).
 * La pantalla (barra del grupo, «¿Dónde están todos?», aviso al buscado, «¿Sigues?») está en concierto_ui.js; la de buscar, find_ui.js.
 */
import { t } from './i18n.js';
import { _normId } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';
import { nearInfo, locNote, locOf, locForget, distM, distShow } from './find_near.js';

export var CC_MS = 12 * 3600000;       // el modo dura 12 h (cada quien las suyas)
export var CC_ASK_MS = 15 * 60000;     // «¿Sigues en modo concierto?» 15 min antes
export var SEEK_MS = 20 * 60000;       // una búsqueda dura 20 min (batería)
export var CC_LOC_MS = 15000;          // el buscado manda su ubicación cada 15 s
export var FOUND_MS = 10000;           // «muy cerca» sostenido 10 s = encontrado
var EARLY_MS = 10 * 60000;             // una invitación que llega antes que el grupo se guarda 10 min
var NX_RE = /^nx[0-9a-z]{8}$/;

var _sought = new Map();   // quién me busca: nx → { g, until }
var _seeking = new Map();  // a quién busco yo: nx → { g, until }
var _early = [];           // acciones de un grupo que aún no conozco: { from, act, at }
var _geo = null;           // mi ubicación mientras me buscan: { stop, me }
var _locAt = new Map();    // nx → cuándo le mandé mi ubicación
var _timer = null;

function _bi() { return (typeof window !== 'undefined' && window.bleInterface) || null; }
function _gs() { var b = _bi(); return b && b.groups; }
function _me() { return _normId(_bi() && _bi().localNexoId); }
function _emit(d) { try { window.dispatchEvent(new CustomEvent('nexo:cc', { detail: d || {} })); } catch (e) {} }
// un cambio del modo (entrar, salir, invitación): también 'nexo:groups', para que se repinten la lista, las solicitudes y los ajustes
function _emitG(gid) { try { window.dispatchEvent(new CustomEvent('nexo:groups', { detail: { id: gid, cc: 1 } })); } catch (e) {} }
function _grp(gid) { var gs = _gs(), g = gs && gs.get(gid); return g && !g.left && !g.kicked && !g.inv ? g : null; }
function _cc(g) { if (!g.cc || typeof g.cc !== 'object') g.cc = { me: 0, mem: {} }; if (!g.cc.mem) g.cc.mem = {}; return g.cc; }
function _save() { var gs = _gs(); if (gs && typeof gs._save === 'function') gs._save(); }
function _cap(u, now) { u = Number(u) || 0; return Math.max(0, Math.min(u, now + CC_MS + 5 * 60000)); } // nadie se da más de 12 h

function _send(nx, o) {
  var bi = _bi();
  if (!bi || typeof bi.sendChatMessage !== 'function' || !NX_RE.test(nx)) return Promise.resolve(false);
  var mid = 'cc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  bi._quietOut = bi._quietOut || new Set(); bi._quietOut.add(mid); // sin aviso en el otro teléfono (es una acción, no un mensaje)
  return bi.sendChatMessage(nx, JSON.stringify(Object.assign({ type: 'nexo_act', act: 'cc' }, o)), mid).then(function() { return true; }, function() { return false; });
}
function _others(g) { var me = _me(); return (g.members || []).filter(function(x) { return x !== me && NX_RE.test(x) && !isBlocked(x); }); }
function _toAll(g, o) { _others(g).forEach(function(nx) { _send(nx, Object.assign({ g: g.id }, o)); }); }

// ─── consultas ───
/** ¿Estoy yo en el modo concierto de este grupo? */
export function ccOn(gid, now) { var g = _grp(gid); return !!(g && g.cc && g.cc.me > (now || Date.now())); }
/** Hasta cuándo estoy yo (0 = fuera). */
export function ccUntil(gid) { var g = _grp(gid); return (g && g.cc && g.cc.me) || 0; }
/** Invitación pendiente al modo de este grupo ({ by, at }) o null. */
export function ccInvite(gid) { var gs = _gs(), g = gs && gs.get(gid); return (g && !g.left && g.cc && g.cc.inv) || null; }
/** Los del grupo que están en el modo ahora (sin mí ni bloqueados). */
export function ccMembersOn(gid, now) {
  var g = _grp(gid);
  if (!g || !g.cc) return [];
  now = now || Date.now();
  return _others(g).filter(function(nx) { return (g.cc.mem[nx] || 0) > now; });
}
/** ¿Puedo buscar a nx (los dos en el modo de un grupo)? Devuelve el id de ese grupo o ''. */
export function ccShared(nx, now) {
  var gs = _gs(); nx = _normId(nx);
  if (!gs || !NX_RE.test(nx) || isBlocked(nx)) return '';
  now = now || Date.now();
  var l = gs.all ? gs.all() : [];
  for (var i = 0; i < l.length; i++) if (ccOn(l[i].id, now) && ccMembersOn(l[i].id, now).indexOf(nx) >= 0) return l[i].id;
  return '';
}
/** Grupos con el modo encendido para mí. */
export function ccGroups(now) { var gs = _gs(); return gs && gs.all ? gs.all().filter(function(g) { return ccOn(g.id, now); }) : []; }

/**
 * Color de alguien (dueño 25-11, cerrado): 🔵 blue juntos · 🟢 green cerca · 🟡 yellow intermedio (lo guía el Bluetooth) · 🔴 red muy
 * lejos (lo guía el GPS: solo con su ubicación, en una búsqueda) · ⚪ grey no se le alcanza. `me`: mi ubicación {la, lo, ac} o null.
 */
export var CC_COLORS = { blue: '#2f7bff', green: '#20c35a', yellow: '#f5c400', red: '#ef4444', grey: 'rgba(160,165,185,0.55)' };
export function ccColor(nx, me, now) {
  var i = nearInfo(nx, now);
  if (i.level >= 0) return i.level >= 3 ? 'blue' : i.level === 2 ? 'green' : 'yellow';
  var l = locOf(nx, now);
  if (l && me) return distShow(distM(me, l), me.ac, l.ac).close ? 'yellow' : 'red';
  return l ? 'red' : 'grey';
}

// ─── encender, aceptar, renovar, salir ───
/** Enciendo el modo en el grupo (al crearlo o desde sus ajustes): entro yo y a cada integrante le llega la invitación. */
export function ccStart(gid) {
  var g = _grp(gid);
  if (!g) return false;
  var c = _cc(g), now = Date.now();
  c.me = now + CC_MS; delete c.inv; delete c.ask;
  _save();
  _toAll(g, { op: 'inv', u: c.me });
  console.log('[CC] Modo concierto encendido en ' + g.id + ' hasta ' + new Date(c.me).toISOString().substring(11, 16));
  _tick(); _emit({ g: g.id }); _emitG(g.id);
  return true;
}
/** Acepto la invitación (con el aviso amarillo): entro 12 h y se lo digo a todos. */
export function ccAccept(gid) {
  var gs = _gs(), g = gs && gs.get(gid);
  if (!g || g.left || g.kicked) return false;
  var c = _cc(g), now = Date.now();
  delete c.inv; delete c.ask;
  c.me = now + CC_MS;
  _save();
  _toAll(g, { op: 'on', u: c.me });
  console.log('[CC] Entré al modo concierto de ' + g.id);
  _tick(); _emit({ g: g.id }); _emitG(g.id);
  return true;
}
/** Rechazo la invitación (nadie entra a la fuerza). */
export function ccDecline(gid) {
  var gs = _gs(), g = gs && gs.get(gid);
  if (!g || !g.cc || !g.cc.inv) return false;
  delete g.cc.inv; _save(); _emit({ g: g.id }); _emitG(g.id);
  console.log('[CC] Invitación al modo concierto de ' + g.id + ' rechazada');
  return true;
}
/** «Sí, sigo»: otras 12 h desde ahora. */
export function ccRenew(gid) {
  var g = _grp(gid);
  if (!g || !g.cc || !g.cc.me) return false;
  g.cc.me = Date.now() + CC_MS; delete g.cc.ask;
  _save(); _toAll(g, { op: 'on', u: g.cc.me }); _emit({ g: g.id }); _emitG(g.id);
  console.log('[CC] Modo concierto de ' + g.id + ' renovado');
  return true;
}
/** Salgo del modo (sin salir del grupo): dejo de buscar y de ser buscado al instante. */
export function ccLeave(gid, why) {
  var gs = _gs(), g = gs && gs.get(gid);
  if (!g || !g.cc || !g.cc.me) return false;
  g.cc.me = 0; delete g.cc.ask;
  _save();
  if (!g.left) _toAll(g, { op: 'off' });
  _endAll(g.id);
  console.log('[CC] Salí del modo concierto de ' + g.id + (why ? ' (' + why + ')' : ''));
  _tick(); _emit({ g: g.id, off: 1, why: why || '' }); _emitG(g.id);
  return true;
}

// ─── buscar ───
/** Empiezo a buscar a nx (dentro de un grupo con el modo de los dos): él lo ve y su teléfono me manda su ubicación. */
export function ccSeek(nx, gid) {
  nx = _normId(nx); gid = gid || ccShared(nx);
  if (!gid || ccMembersOn(gid).indexOf(nx) < 0 || !ccOn(gid)) return null;
  var until = Date.now() + SEEK_MS;
  _seeking.set(nx, { g: gid, until: until });
  _send(nx, { g: gid, op: 'seek', u: until });
  console.log('[CC] Busco a ' + nx + ' (grupo ' + gid + ')');
  _tick(); _emit({ g: gid, seek: nx });
  return { g: gid, until: until };
}
/** Dejo de buscar a nx (por tiempo, porque lo encontré —found— o porque cerré). Sin historial: su ubicación se olvida. */
export function ccUnseek(nx, found) {
  nx = _normId(nx);
  var s = _seeking.get(nx);
  if (!s) return false;
  _seeking.delete(nx); locForget(nx);
  _send(nx, { g: s.g, op: 'unseek', f: found ? 1 : 0 });
  console.log('[CC] Dejo de buscar a ' + nx + (found ? ' (encontrado)' : ''));
  _tick(); _emit({ g: s.g, unseek: nx });
  return true;
}
export function ccSeeking(nx) { var s = _seeking.get(_normId(nx)); return s && s.until > Date.now() ? s : null; }
/** Quién me está buscando ahora: [{ nx, g, until }]. */
export function ccSoughtBy() { var now = Date.now(), a = []; _sought.forEach(function(s, nx) { if (s.until > now) a.push({ nx: nx, g: s.g, until: s.until }); }); return a; }
/** «Búsquenme»: a los del modo en el grupo les llega «X pide que lo busquen». */
export function ccCallAll(gid) {
  if (!ccOn(gid)) return 0;
  var l = ccMembersOn(gid);
  l.forEach(function(nx) { _send(nx, { g: gid, op: 'call', ts: Date.now() }); });
  return l.length;
}

function _endAll(gid) {
  _seeking.forEach(function(s, nx) { if (s.g === gid) ccUnseek(nx); });
  _sought.forEach(function(s, nx) { if (s.g === gid) { _sought.delete(nx); _emit({ g: gid, sought: nx, end: 1 }); } });
  _geoCheck();
}

// ─── lo que llega de otro teléfono (chat_actions._applyChatAction) ───
export function ccOnAction(sender, act) {
  var nx = _normId(sender), gs = _gs();
  if (!act || !NX_RE.test(nx) || !gs || isBlocked(nx)) return;
  var gid = _normId(act.g), g = gs.get(gid);
  if (!g) { // la invitación puede llegar antes que el grupo (otro camino): se guarda un rato
    if (act.op === 'inv' || act.op === 'on') { _early.push({ from: nx, act: act, at: Date.now() }); if (_early.length > 50) _early.shift(); }
    return;
  }
  if (g.left || g.kicked || (g.members || []).indexOf(nx) < 0) return; // solo de un integrante
  var c = _cc(g), now = Date.now(), op = act.op;
  if (op === 'inv' || op === 'on') {
    c.mem[nx] = _cap(act.u, now);
    if (op === 'inv' && !(c.me > now)) { c.inv = { by: nx, at: now }; console.log('[CC] Invitación al modo concierto de ' + gid + ' de ' + nx); }
    else if (c.me > now && !act.r) _send(nx, { g: gid, op: 'on', u: c.me, r: 1 }); // ya estoy: que sepa hasta cuándo
    _save(); _emit({ g: gid, inv: op === 'inv' ? nx : '' }); _emitG(gid);
    return;
  }
  if (op === 'off') {
    c.mem[nx] = 0; _save();
    if (_sought.has(nx)) { _sought.delete(nx); _geoCheck(); }
    if (_seeking.has(nx)) { _seeking.delete(nx); locForget(nx); }
    _emit({ g: gid, off: nx }); _emitG(gid);
    return;
  }
  if (!(c.me > now) || !((c.mem[nx] || 0) > now)) { console.log('[CC] ' + op + ' de ' + nx + ' ignorado: no estamos los dos en el modo de ' + gid); return; } // recíproco
  if (op === 'seek') {
    var until = Math.min(Number(act.u) || 0, now + SEEK_MS + 60000);
    if (until <= now) return;
    var was = _sought.has(nx);
    _sought.set(nx, { g: gid, until: until });
    console.log('[CC] ' + nx + ' me está buscando (grupo ' + gid + ')');
    _locAt.delete(nx); _geoCheck(); _tick();
    _emit({ g: gid, sought: nx, isNew: !was });
    return;
  }
  if (op === 'unseek') {
    if (!_sought.delete(nx)) return;
    _locAt.delete(nx); _geoCheck();
    _emit({ g: gid, sought: nx, end: 1, found: !!act.f });
    return;
  }
  if (op === 'loc') { if (_seeking.has(nx) && locNote(nx, act)) _emit({ g: gid, loc: nx }); return; }
  if (op === 'call') { if (now - (Number(act.ts) || now) < 5 * 60000) _emit({ g: gid, call: nx }); }
}

// Al llegar (o aparecer) un grupo: aplicar las acciones que llegaron antes que él
function _flushEarly() {
  if (!_early.length) return;
  var gs = _gs(), now = Date.now(), keep = [];
  _early.forEach(function(e) {
    if (now - e.at > EARLY_MS) return;
    if (gs && gs.get(_normId(e.act.g))) ccOnAction(e.from, e.act); else keep.push(e);
  });
  _early = keep;
}

// ─── mi ubicación mientras me buscan (solo entonces; se para al terminar la última búsqueda) ───
var _geoImpl = null; // geoWatch de find_ui.js (lo registra al cargar: evita el ciclo de módulos)
export function ccSetGeo(fn) { _geoImpl = fn; }
function _geoCheck() {
  var need = ccSoughtBy().length > 0;
  if (need && !_geo && _geoImpl) {
    var st = { me: null };
    _geo = st;
    st.stop = _geoImpl(function(me) { if (_geo !== st) return; st.me = me; _locSend(); }, function() {});
  } else if (!need && _geo) { var s = _geo; _geo = null; try { if (s.stop) s.stop(); } catch (e) {} }
}
function _locSend() {
  if (!_geo || !_geo.me) return;
  var now = Date.now(), me = _geo.me;
  ccSoughtBy().forEach(function(s) {
    if (now - (_locAt.get(s.nx) || 0) < CC_LOC_MS) return;
    _locAt.set(s.nx, now);
    _send(s.nx, { g: s.g, op: 'loc', la: Math.round(me.la * 1e6) / 1e6, lo: Math.round(me.lo * 1e6) / 1e6, ac: Math.round(me.ac || 0), ts: me.ts || now });
  });
}

// ─── repaso: vencimientos, «¿Sigues?» y la ubicación ───
function _tick() {
  var gs = _gs(), now = Date.now(), any = false;
  if (gs && gs.all) gs.all().forEach(function(g) {
    if (!g.cc || !g.cc.me) return;
    if (g.cc.me <= now) { ccLeave(g.id, 'venció'); return; }
    any = true;
    if (g.cc.me - now <= CC_ASK_MS && !g.cc.ask) { g.cc.ask = now; _save(); _emit({ g: g.id, ask: 1 }); }
  });
  _seeking.forEach(function(s, nx) { if (s.until <= now) ccUnseek(nx); else any = true; });
  _sought.forEach(function(s, nx) { if (s.until <= now) { _sought.delete(nx); _emit({ g: s.g, sought: nx, end: 1 }); } else any = true; });
  _geoCheck(); _locSend();
  if (any && !_timer) _timer = setInterval(_tick, 5000);
  else if (!any && _timer) { clearInterval(_timer); _timer = null; }
}

export function installConcierto() {
  if (typeof window === 'undefined' || window.__nexoCC) return;
  window.__nexoCC = { tick: _tick, sought: ccSoughtBy, seeking: function() { return Array.from(_seeking.keys()); } }; // gancho de pruebas
  window.addEventListener('nexo:groups', function(e) {
    if (e && e.detail && e.detail.cc) return; // el aviso es nuestro
    _flushEarly();
    var id = e && e.detail && e.detail.id, gs = _gs(), g = id && gs && gs.get(id);
    if (g && (g.left || g.kicked) && g.cc && g.cc.me) { g.cc.me = 0; _endAll(g.id); _save(); _emit({ g: g.id, off: 1 }); } // salí del grupo: fuera del modo
  });
  var start = function() { _flushEarly(); _tick(); };
  var gs = _gs();
  if (gs && gs.ready && gs.ready.then) gs.ready.then(start); else setTimeout(start, 1500);
}

/** Texto «quedan 3 h 20 min» */
export function ccLeft(ms) {
  var m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60);
  return h ? t('cc_left_h', '{h} h {m} min').replace('{h}', h).replace('{m}', m % 60) : t('cc_left_m', '{m} min').replace('{m}', m);
}
