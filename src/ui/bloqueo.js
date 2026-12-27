/**
 * BLOQUEAR CONTACTO (dueño 24-11, como WhatsApp). Se elige en el ⋮ del contacto en la lista, en las opciones del chat (tocar su
 * círculo en la cabecera) y en su perfil; se desbloquea desde los mismos sitios y desde la lista de Ajustes → Seguridad → Privacidad.
 * - Lo suyo NO entra: mensajes, llamadas, estados, foto de perfil, sus datos, acciones del chat y solicitudes (ble_receive._handlePayload,
 *   el punto por el que pasa todo lo que llega: Bluetooth, Wi-Fi, internet, puente). Sin aviso y SIN ✓✓: sus mensajes se le quedan en ✓.
 * - Lo mío NO le sale: ni mensajes, ni llamadas, ni estados, ni foto, ni mis datos (ble_send.sendChatMessage rechaza con BLOCKED), ni el
 *   saludo de internet que me pone «en línea» para él (net_link._hello). Por Bluetooth de cerca el enlace sigue (hace de puente).
 * - Él no se entera: no se le manda nada que lo diga.
 * - En los GRUPOS se le sigue viendo (como WhatsApp): sus mensajes de grupo y las llamadas de grupo siguen.
 * - PRINCIPIO NEXO: se le sigue haciendo de PUENTE (Jump, puente a internet) para los demás: eso va cifrado y no es «lo suyo para mí».
 * Con la app cerrada o congelada lo hace la parte nativa (setMutedChats blocked → MutedChats.kt / BgInbox.classify): ni buzón, ni aviso,
 * ni llamada, ni ✓✓; y por internet la escucha nativa no recibe su clave de pareja (net_link._bgConfig), salvo que compartamos un
 * grupo: entonces la recibe marcada «gm» y de él solo atiende lo del grupo (NetBgGrp.guarda y deMiembro).
 * Se guarda en este teléfono (localStorage, lectura al instante desde el primer paquete) y la parte nativa lo guarda cifrado.
 */
// Sin dependencias de la interfaz (lo importan también net_link y ble_send); lo de pantalla está en bloqueo_ui.js
import { nombreO } from './i18n.js'; // F-222
import { storeGuard } from '../vault/carga_segura.js';
import { t } from './i18n.js';
import { cierreMarca } from '../fenix/fenix_cierre.js';

export var BLOCK_KEY = 'nexo_blocked';
var _guard = null; // 07-12: sin poder leer la copia guardada no se escribe encima (carga_segura.js); se crea al usarse
export var BLOCK_FILE = 'nexo_blocked.json'; // copia cifrada en el teléfono (vault vía plugin), por si se borra la memoria de la vista web
var _fromStore = false; // ¿la lista salió de localStorage? (si no, al arrancar manda la copia guardada)
var NX_RE = /^nx[0-9a-z]{8}$/;
var _b = null;   // NEXO ID → cuándo se bloqueó (ms)

function _n(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _all() {
  if (_b) return _b;
  _b = {};
  try {
    var raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BLOCK_KEY) : null;
    _fromStore = raw != null;
    var o = raw ? JSON.parse(raw) : null;
    if (o && typeof o === 'object') Object.keys(o).forEach(function(k) { var nx = _n(k); if (NX_RE.test(nx)) _b[nx] = Number(o[k]) || 1; });
  } catch (e) {}
  return _b;
}

export function isBlocked(nx) { var id = _n(nx); return NX_RE.test(id) && Object.prototype.hasOwnProperty.call(_all(), id); }
export function blockedIds() { return Object.keys(_all()).sort(); }

// La parte nativa (app cerrada o congelada): solo la lista de bloqueados («chats» no se manda: los silenciados quedan como están)
export function pushBlockedNative() {
  var p = _plugin();
  if (!p || typeof p.setMutedChats !== 'function') return;
  var past = _past(), l = Object.keys(past).filter(function(k) { return NX_RE.test(k) && Array.isArray(past[k]); }).map(function(k) { return { id: k, p: past[k] }; }); // F-90: también los periodos, para lo que llegue después
  try { Promise.resolve(p.setMutedChats({ blocked: blockedIds(), blockedPast: l })).catch(function() {}); } catch (e) {}
}

function _changed(id) {
  try { window.dispatchEvent(new CustomEvent('nexo:block', { detail: { id: id, blocked: isBlocked(id) } })); } catch (e) {}
  var bi = typeof window !== 'undefined' ? window.bleInterface : null;
  if (bi) {
    // la escucha nativa de internet deja de tener (o vuelve a tener) su clave de pareja, o pasa a atender solo lo del grupo
    try { if (bi.net && typeof bi.net._bgConfig === 'function') bi.net._bgConfig(); } catch (e) {}
    try { if (bi.net && typeof bi.net.alcLimpia === 'function') bi.net.alcLimpia(id); } catch (e) {} // P4·F4: bloquear/desbloquear borra «ido pero le llega»
    if (typeof bi.renderContactsList === 'function') { try { bi.renderContactsList(); } catch (e) {} }
  }
}

// Lo que mandó MIENTRAS estaba bloqueado no entra tampoco después (como WhatsApp): su teléfono lo sigue reintentando (no tuvo ✓✓) y
// al desbloquear llegaría. Se guardan los periodos de bloqueo de cada uno ([desde, hasta, desde, hasta…], 14 días) y se compara con la hora del mensaje (la de su
// teléfono: con 10 s de margen, para no tirar algo escrito justo después de desbloquear con su reloj un poco atrasado).
export var BLOCK_PAST_KEY = 'nexo_blocked_past';
var PAST_MS = 14 * 24 * 3600000, SKEW_MS = 10000, PAST_MAX = 10;
function _past() {
  var o = {};
  try { var raw = typeof localStorage !== 'undefined' ? localStorage.getItem(BLOCK_PAST_KEY) : null; var p = raw ? JSON.parse(raw) : null; if (p && typeof p === 'object') o = p; } catch (e) {}
  return o;
}
export function sentWhileBlocked(nx, ts) {
  var id = _n(nx), t = Number(ts);
  if (!NX_RE.test(id) || !isFinite(t) || t <= 0) return false;
  var p = _past()[id];
  if (!Array.isArray(p)) return false;
  for (var i = 0; i + 1 < p.length; i += 2) if (Date.now() - p[i + 1] < PAST_MS && t >= p[i] && t < p[i + 1] - SKEW_MS) return true;
  return false;
}

// ¿Este mensaje (id «msg» + hora de cuando lo escribió; si no, ts) lo mandó mientras lo tenía bloqueado?
export function msgWhileBlocked(nx, msgId, ts) {
  var m = String(msgId || '').match(/^msg_?(1\d{12})/);
  return sentWhileBlocked(nx, m ? m[1] : ts);
}

// F-104: con qué nombre lo bloqueé: de quien nunca fue contacto (o ya no lo es) la lista de Ajustes solo podía decir su Nexbeat ID.
// Solo en este teléfono, y se borra al desbloquear
export var BLOCK_NAMES_KEY = 'nexo_blocked_nombres';
function _nombres() { try { var o = JSON.parse(localStorage.getItem(BLOCK_NAMES_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
export function blockedName(nx) { var o = _nombres(), id = _n(nx); return isBlocked(id) && Object.prototype.hasOwnProperty.call(o, id) ? String(o[id]) : ''; }
function _nombra(id, nombre) {
  try {
    var o = _nombres(), n = String(nombre || '').trim().slice(0, 40);
    if (n) o[id] = n; else if (Object.prototype.hasOwnProperty.call(o, id)) delete o[id]; else return;
    localStorage.setItem(BLOCK_NAMES_KEY, JSON.stringify(o));
  } catch (e) {}
}

export function setBlocked(nx, on, nombre) {
  var id = _n(nx);
  if (!NX_RE.test(id)) return false;
  if (!on && _all()[id]) {
    try {
      var past = _past(), now = Date.now();
      Object.keys(past).forEach(function(k) { if (!Array.isArray(past[k]) || now - past[k][past[k].length - 1] > PAST_MS) delete past[k]; });
      past[id] = (past[id] || []).concat([Number(_all()[id]) || 0, now]).slice(-PAST_MAX * 2);
      if (typeof localStorage !== 'undefined') localStorage.setItem(BLOCK_PAST_KEY, JSON.stringify(past));
    } catch (e) {}
  }
  if (on) _all()[id] = Date.now(); else delete _all()[id];
  _nombra(id, on ? nombre : '');
  _persist();
  pushBlockedNative();
  console.log('[BLOQUEO] ' + id + (on ? ' bloqueado' : ' desbloqueado'));
  _changed(id);
  return isBlocked(id);
}

// Los de la cuenta recuperada, a los que ya haya aquí (cuenta_datos.js)
export function traeBloqueados(ids) {
  var a = _all(), n = 0;
  (ids || []).slice(0, 500).forEach(function(k) { var nx = _n(k); if (NX_RE.test(nx) && !a[nx]) { a[nx] = Date.now(); n++; } });
  if (!Object.keys(a).length) return;
  _persist(); pushBlockedNative(); if (n) _changed('');
}

function _bg() { return _guard || (_guard = storeGuard(BLOCK_FILE, _persist)); }
function _persist() {
  var s = JSON.stringify(_all());
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(BLOCK_KEY, s); } catch (e) {}
  var p = _plugin();
  if (p && typeof p.saveToFile === 'function' && !_bg().hold()) { try { Promise.resolve(p.saveToFile({ filename: BLOCK_FILE, content: s })).catch(function() {}); } catch (e) {} }
}

// Al arrancar: si la memoria de la vista web no la tiene, se toma la copia guardada; la parte nativa recibe la lista
export function loadBlocked() {
  _all();
  var p = _plugin();
  if (_fromStore || !p || typeof p.loadFromFile !== 'function') { _bg().done(); pushBlockedNative(); return Promise.resolve(); }
  try {
    return _bg().load(p, function(o) {
      var n = 0;
      if (o && typeof o === 'object') Object.keys(o).forEach(function(k) { var nx = _n(k); if (NX_RE.test(nx) && !_all()[nx]) { _all()[nx] = Number(o[k]) || 1; n++; } });
      if (n) { try { localStorage.setItem(BLOCK_KEY, JSON.stringify(_all())); } catch (e) {} console.log('[BLOQUEO] ' + n + ' bloqueado(s) desde la copia guardada'); _changed(''); pushBlockedNative(); }
    }).then(function() { pushBlockedNative(); });
  } catch (e) { pushBlockedNative(); return Promise.resolve(); }
}

// F-90: a un bloqueado solo le sale lo de un grupo (la copia de un mensaje suyo se reconoce por su id) y lo que se deja pasar por su id
var COPIA_RE = /^gm[0-9a-z]+_[0-9a-z]{8}(?:_hd)?$/, _libres = new Set();
export function dejaId(id) { if (!id) return; _libres.add(String(id)); if (_libres.size > 500) _libres.delete(_libres.values().next().value); }
export function puedeSalir(nx, id) { if (cierreMarca()) return false; /* cuenta cerrada aquí: queda pendiente */ return !isBlocked(nx) || COPIA_RE.test(String(id || '')) || _libres.has(String(id || '')); }
// ¿Un archivo 1 a 1 para alguien a quien ahora no le sale nada? (lo que solo pasa por él y los respaldos, sí)
export function archivoMudo(nx, id, meta) { var m = meta || {}; return !m.fwd && !/^(fenix|gavbig)$/.test(m.type || '') && !puedeSalir(nx, id); }
export function sinSalida() { return Promise.reject(Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' })); } // i18n-ok: error interno
// Un trozo de algo 1 a 1 para mí (los ids de un chat son msg…; los de un grupo, gm…) que no se contesta: de un bloqueado, o escrito cuando
// lo estaba. autor = quien lo dice el primer trozo, el del envío ya empezado o, sin saberlo, el del enlace. dt = va para otro: se hace de puente
export function trozoMudo(autor, msg, yo) {
  var id = String((msg && (msg.m || msg.msgId)) || '');
  if (!/^msg/.test(id) || msg.g || (msg.dt && _n(msg.dt) !== _n(yo))) return false;
  return isBlocked(autor) || msgWhileBlocked(autor, id);
}

// ¿Este contenido (lo que sale a un bloqueado o llega de él) es de un GRUPO? Eso sigue (en los grupos se le sigue viendo)
export function isGroupWire(content) {
  if (typeof content !== 'string' || (content.indexOf('"nexo_grp"') < 0 && content.indexOf('"nexo_gcall"') < 0)) return false;
  // Tiene que SERLO (lo mismo que piden parseGroupEnvelope y isGroupCallEnvelope): con solo buscar la palabra, algo 1 a 1 que la llevara dentro
  // entraba de alguien bloqueado
  try {
    var o = JSON.parse(content);
    return !!o && (o.type === 'nexo_gcall' || (o.type === 'nexo_grp' && /^gr[0-9a-z]{8}$/.test(_n(o.g)) && Array.isArray(o.m) && typeof o.c === 'string'));
  } catch (e) { return false; }
}

try { if (typeof window !== 'undefined') window.__nexoBlock = { set: setBlocked, isBlocked: isBlocked, list: blockedIds }; } catch (e) {} // gancho de pruebas (bloqueo.js)

// F-104: «Tienes a X en tus bloqueados» (al pedirle agregarse)
export function unblockAskText(nx, name) { var who = nombreO(name, blockedName(nx)); return t('unblock_ask_t', 'Tienes a {name} en tus bloqueados').replace(/\{name\}/g, function() { return who; }); }
