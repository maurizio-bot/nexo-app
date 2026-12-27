/**
 * profile_share.js — Dueño 27-12: mi teléfono y mi correo NO se mandan a los contactos ni se ven en su ficha; sirven para encontrarme (busca_*.js).
 * Antes (04-11) viajaban completos, por el canal E2E, como acción oculta ({type:'nexo_act', act:'prof', n, p, e}). Ahora:
 *  - a quien ya se los mandé le sale UNA vez la misma acción sin ellos: con esta versión o con una anterior, su ficha deja de enseñarlos;
 *  - de lo que llega (otro con una versión anterior) se guarda solo el nombre, y lo que ya estaba guardado se borra del teléfono.
 * En la solicitud solo va lo ENMASCARADO (net_link.js / ble_links.js).
 */
import { _normId, _getBLEContacts } from './ble_helpers.js';
import { _sendTextTo } from './send.js';
import { isBlocked } from './bloqueo.js';
import { vaultDeleteMessage } from '../vault/vault_manager.js';
import { myProfile } from './profile_data.js';

var SENT_FILE = 'nexo_prof_sent.json';
var NX_RE = /^nx[0-9a-z]{8}$/;
var NAME_MAX = 60, SIN = 'sin'; // SIN: a este ya le salió la versión sin teléfono ni correo

var _cache = {};              // NEXO ID → { n } del contacto
var _sent = {};               // NEXO ID → SIN, o la marca de cuando se mandaban completos
var _outIds = new Map();      // id de la copia oculta → NEXO ID (se borra al entregarse)
var _started = false;

function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _load(name) {
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function') return Promise.resolve(null);
  return pl.loadFromFile({ filename: name }).then(function (r) { return r && r.exists && r.content ? JSON.parse(r.content) : null; }).catch(function () { return null; });
}
function _save(name, obj) { var pl = _pl(); if (pl && typeof pl.saveToFile === 'function') pl.saveToFile({ filename: name, content: JSON.stringify(obj) }).catch(function () {}); }
function _clean(s, max) { return String(s == null ? '' : s).replace(/[<>]/g, '').trim().slice(0, max); }
function _contactIds() { return _getBLEContacts().map(function (c) { return _normId(c.nexoId || c.deviceUUID); }).filter(function (nx) { return NX_RE.test(nx) && !isBlocked(nx); }); } // bloqueo (24-11): a un bloqueado no le sale lo mío

export function profileShareInit() {
  if (_started) return;
  _started = true;
  _load(SENT_FILE).then(function (r) { if (r && typeof r === 'object') _sent = r; });
  // Cargar los perfiles ya recibidos de los contactos
  _getBLEContacts().map(function (c) { return _normId(c.nexoId || c.deviceUUID); }).filter(function (nx) { return NX_RE.test(nx); }).forEach(function (nx) {
    _load('nexo_prof_' + nx + '.json').then(function (o) { if (!o || typeof o !== 'object') return; if (!_cache[nx]) _cache[nx] = { n: o.n || '' }; if (o.p || o.e) _save('nexo_prof_' + nx + '.json', _cache[nx]); });
  });
  window.addEventListener('nexo:ble:peerReady', function (e) {
    var nx = _normId(e && e.detail && e.detail.nexoId);
    if (NX_RE.test(nx)) setTimeout(function () { sendProfileTo(nx); }, 5000);   // tras la foto (avatar usa 4 s)
  });
  window.addEventListener('nexo:ble:ackStatus', function (e) {
    var d = e && e.detail, nx = d && _outIds.get(d.msgId);
    if (nx && (d.status === 'delivered' || d.status === 'read')) { _outIds.delete(d.msgId); vaultDeleteMessage(nx, d.msgId).catch(function () {}); }
  });
}

// Solo a quien tenga los míos completos de antes: una vez, sin ellos. A los demás no se les manda nada.
export function sendProfileTo(nx) {
  nx = _normId(nx);
  if (!NX_RE.test(nx) || !_sent[nx] || _sent[nx] === SIN || _contactIds().indexOf(nx) < 0) return;
  var id = _sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'prof', h: SIN, n: _clean(myProfile().name, NAME_MAX) }), '', true);
  if (!id) return;
  _outIds.set(id, nx);
  _sent[nx] = SIN;
  _save(SENT_FILE, _sent);
  console.log('[PROFILE] ' + nx + ': mi teléfono y mi correo ya no salen en su ficha'); // i18n-ok: registro
}

// Lo que llega de un contacto (chat_actions._applyChatAction): guardar su perfil.
export function applyContactProfile(sender, act) {
  var nx = _normId(sender);
  if (!NX_RE.test(nx) || !act) return;
  var prof = { n: _clean(act.n, NAME_MAX) };
  _cache[nx] = prof;
  _save('nexo_prof_' + nx + '.json', prof);
  console.log('[PROFILE] datos de perfil recibidos de ' + nx);
  try { window.dispatchEvent(new CustomEvent('nexo:profile', { detail: { nx: nx } })); } catch (e) {}
}

// Para la ficha del contacto (profile.js). Devuelve { name } o null.
export function getContactProfile(nx) {
  var p = _cache[_normId(nx)];
  if (!p || !p.n) return null;
  return { name: p.n };
}

// Ganchos de prueba (tests/sim): el plugin no está en jsdom pero esto es JS puro.
try {
  if (typeof window !== 'undefined') {
    window.__nexoSendProfileTo = sendProfileTo;
    window.__nexoGetContactProfile = getContactProfile;
    window.__nexoApplyContactProfile = applyContactProfile;
  }
} catch (e) {}
