/**
 * D-12 (dueño 22-12): CORREGIR EL NOMBRE UNA SOLA VEZ en los primeros 7 días (display_name.js). Aquí, cómo se enteran los contactos: una
 * acción oculta cifrada ({ type:'nexo_act', act:'nom', a: antes, n: ahora, ts }) a cada uno, que la app reintenta sola si está ausente.
 * Quien la recibe:
 *  · solo admite UNA por contacto, y solo mientras es reciente (7 días desde que lo agregué, más los 30 que puede tardar el aviso): nadie
 *    puede ir cambiando de nombre para hacerse pasar por otro, tampoco con una app modificada;
 *  · cambia el nombre solo si seguía siendo el que esa persona se puso (si yo le puse otro, se queda el mío);
 *  · deja escrito en el chat el nombre que yo tenía y el de ahora.
 */
import { t } from './i18n.js';
import { _getBLEContacts, _normId, _saveBLEContacts } from './ble_helpers.js';
import { _getCurrentContactId } from './chat_format.js';
import { _sendTextTo } from './send.js';
import { isBlocked } from './bloqueo.js';
import { vaultAppendMessage, vaultDeleteMessage } from '../vault/vault_manager.js';
import { NAME_FIX_MS, limpiaNombre, myDisplayName } from './display_name.js';

var FILE = 'nexo_name_fix.json', NX_RE = /^nx[0-9a-z]{8}$/, TARDA_MS = 3 * 86400000; // lo que la app insiste como mucho con un aviso oculto (late_ts.js)
var _st = null;          // { a, n, ts, to: [NEXO ID a los que aún no salió] }
var _ids = new Map();    // copia oculta → contacto (se borra al entregarse)
var _puesto = false;

function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _save() { var p = _pl(); if (p && typeof p.saveToFile === 'function') Promise.resolve(p.saveToFile({ filename: FILE, content: JSON.stringify(_st) })).catch(function() {}); }
function _id(c) { return _normId(c && (c.nexoId || c.deviceUUID)); }

function _manda(nx) {
  if (!_st || _st.to.indexOf(nx) < 0 || isBlocked(nx)) return false;
  var id = _sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'nom', a: _st.a, n: _st.n, ts: _st.ts }), '', true);
  if (!id) return false;
  _ids.set(id, nx);
  _st.to = _st.to.filter(function(x) { return x !== nx; });
  return true;
}

// Mi nombre se acaba de corregir: a todos los que me tienen con el de antes
export function avisaNombre(antes, ahora, ts) {
  _st = { a: antes, n: ahora, ts: ts, to: (_getBLEContacts() || []).map(_id).filter(function(nx) { return NX_RE.test(nx); }) };
  _st.to.slice().forEach(_manda);
  _save();
}

export function nombreCorrigeInit() {
  if (_puesto) return;
  _puesto = true;
  var p = _pl();
  if (p && typeof p.loadFromFile === 'function') Promise.resolve(p.loadFromFile({ filename: FILE })).then(function(r) {
    var o = r && r.exists && r.content ? JSON.parse(r.content) : null;
    if (!_st && o && o.a && o.n && Array.isArray(o.to)) _st = o;
  }).catch(function() {});
  window.addEventListener('nexo:ble:peerReady', function(e) { // a quien no se le pudo mandar entonces (bloqueado, por ejemplo)
    var nx = _normId(e && e.detail && e.detail.nexoId);
    if (_st && _manda(nx)) _save();
  });
  window.addEventListener('nexo:ble:ackStatus', function(e) {
    var d = e && e.detail, nx = d && _ids.get(d.msgId);
    if (nx && (d.status === 'delivered' || d.status === 'read')) { _ids.delete(d.msgId); vaultDeleteMessage(nx, d.msgId).catch(function() {}); }
  });
}

// ¿Se admite este cambio? (pura) c: el contacto como lo tengo. La hora que cuenta es la de AQUÍ (la suya la pone él): desde que lo agregué, los
// 7 días más lo que un aviso puede tardar en llegar. Sin saber desde cuándo lo tengo, no.
export function nombreAdmite(c, act, now) {
  if (!c || !act || c.nomAt) return false;
  var a = limpiaNombre(act.a), n = limpiaNombre(act.n), desde = Number(c.addedAt || c.createdAt) || 0;
  return !!a && !!n && a !== n && desde > 0 && now - desde < NAME_FIX_MS + TARDA_MS;
}

// Llega de un contacto (chat_actions._applyChatAction)
export function nombreLlega(sender, act) {
  var nx = _normId(sender), l = _getBLEContacts() || [], c = l.find(function(x) { return _id(x) === nx; }), now = Date.now();
  if (!nombreAdmite(c, act, now)) { console.log('[NOMBRE] ' + nx + ': cambio de nombre no admitido'); return; } // i18n-ok: registro
  // El «antes» que se escribe es el que YO tenía guardado, no el que dice él (podría decir el de otra persona). Si yo le puse otro nombre, se
  // queda el mío y solo se dice cómo se llama ahora.
  var antes = String(c.name || '').trim(), n = limpiaNombre(act.n), era = antes === String(act.a).trim();
  c.nomAt = now;
  c.suyo = n; // F-221
  if (era) { c.name = n; if (String(c.displayName || '').trim() === antes) c.displayName = n; }
  _saveBLEContacts(l);
  var id = 'nom' + now.toString(36), txt = era ? t('name_fix_note', '✏️ Corrigió su nombre: antes «{a}», ahora «{b}».') : t('name_fix_note2', '✏️ Corrigió su nombre: ahora «{b}».');
  txt = txt.replace(/\{a\}|\{b\}/g, function(k) { return k === '{a}' ? antes : n; });
  var abierto = _normId(_getCurrentContactId()) === nx;
  Promise.resolve(vaultAppendMessage(nx, { messageId: id, msgId: id, content: JSON.stringify({ type: 'nexo_txt', t: txt }), _own: false, status: 'read', timestamp: now, senderNexoId: nx, senderName: c.name })).then(function() {
    if (abierto) window.dispatchEvent(new CustomEvent('nexo:vault:messagesLoaded', { detail: { contactId: nx } }));
  }).catch(function() {});
  if (abierto) { var el = document.getElementById('chat-contact-name'); if (el) el.value = c.name; }
  var bi = window.bleInterface; if (bi && typeof bi.renderContactsList === 'function') bi.renderContactsList();
  console.log('[NOMBRE] ' + nx + ' corrigió su nombre'); // i18n-ok: registro, sin el nombre
}

// F-221: el nombre que un contacto se puso, cuando no me consta (quien lo mete en un grupo lo manda con el cambio). Oculto y cifrado, como mucho uno
// por minuto y contacto; se lo contesta su app sin que él haga nada: el mismo nombre que ya ven sus contactos
var _pedi = new Map(), _di = new Map(), PEDIR_MS = 60000;
function _toca(m, nx) { var a = Date.now(); if (a - (m.get(nx) || 0) < PEDIR_MS) return false; m.set(nx, a); return true; }
function _oculta(nx, act) { var id = _sendTextTo(nx, JSON.stringify(Object.assign({ type: 'nexo_act' }, act)), '', true); if (id) _ids.set(id, nx); }
export function nombrePide(nx) { nx = _normId(nx); if (NX_RE.test(nx) && !isBlocked(nx) && _toca(_pedi, nx)) _oculta(nx, { act: 'nmq' }); }
export function nombrePedido(sender, act) {
  var nx = _normId(sender), bi = window.bleInterface; if (!NX_RE.test(nx) || isBlocked(nx)) return;
  if (act.act === 'nmr') { if (typeof act.n === 'string' && bi && typeof bi._notePeerName === 'function') bi._notePeerName(nx, act.n); return; }
  if (myDisplayName() && _getBLEContacts().some(function(c) { return _id(c) === nx; }) && _toca(_di, nx)) _oculta(nx, { act: 'nmr', n: myDisplayName() });
}

if (typeof window !== 'undefined') { // pruebas
  window.NEXO_nombreAdmite = nombreAdmite; window.NEXO_nombreLlega = nombreLlega;
  window.NEXO_mandaNom = function(nx, a, n) { return _sendTextTo(_normId(nx), JSON.stringify({ type: 'nexo_act', act: 'nom', a: a, n: n, ts: Date.now() }), '', true); };
}
