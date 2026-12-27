/**
 * ESCRIBIRSE 1 A 1 PIDE QUE LOS DOS SE TENGAN (F-90, dueño 23-12).
 * Quien elimina a un contacto se lo dice a su teléfono con un paquete firmado y sellado para él ('gone'): por su buzón de solicitudes
 * (net_req.js, 7 días) y, si está cerca, por el enlace directo (ble_near_req.js). El otro deja de tener la caja de escribir en ese chat y
 * se le ofrece «Agregar»; NUNCA se le dice que lo eliminaron. Al volver a tenerse los dos, la caja vuelve y sale lo pendiente.
 * - A un BLOQUEADO no se le manda jamás: no puede notar nada. Ni al eliminarlo, ni después de desbloquearlo.
 * - Una versión anterior no conoce 'gone' y lo ignora (tampoco avisa con la app cerrada).
 * - Vale solo si lo firma la clave que tengo de ese contacto, y solo si es más nuevo que lo último que probó tenerme (c.conMi).
 * En la ficha del contacto: sinMi (cuándo dejó de tenerme), conMi (última prueba de que me tiene), sinMiReq (cuándo le pedí agregarme).
 */
import { nombreO } from './i18n.js'; // F-222
import { t } from './i18n.js';
import { nexoIdMatchesPk, _getBLEContacts, _normId, _safeDispatchEvent, _saveBLEContacts } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';
import { cancelada, cancelaOlvida, cancelaPendientes } from './req_cancela.js';
import { valePende } from './senal_vale.js'; import { hayNet } from '../net/net_oida.js'; // F-229
import { ratchetResetPeer } from '../vault/e2e_ratchet.js';
import { removedEspera, removedKey, removedMudo, removedPending, removedSent } from './eliminados.js';
import { myProfile, maskPhone, maskEmail } from './profile_data.js';

var RECIEN_MS = 120000, REQ_AGAIN_MS = 24 * 3600000, TELL_MIN_MS = 5000, TELL_MAX_MS = 3600000;
var _told = new Map(), _going = new Set();

function _c(all, nx) { return all.find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }) || null; }
export function sinMi(nexoId) { var c = _c(_getBLEContacts() || [], _normId(nexoId)); return !!(c && c.sinMi); }

// ---------- quien elimina: decírselo ----------
// dev: su enlace de cerca, si lo hay (al eliminarlo su dirección deja de constar). otra: volvió a escribir
export function avisaFuera(ble, nexoId, pk, dev, otra) {
  var nx = _normId(nexoId);
  if (!ble || !pk || isBlocked(nx) || removedMudo(nx)) return;
  if (removedKey(nx) !== pk) { // otra clave que la que tenía suya (o de antes de guardarla): solo si su NEXO ID sale de ella
    if (!removedKey(nx)) Promise.resolve(nexoIdMatchesPk(nx, pk)).then(function(ok) { if (ok) _avisa(ble, nx, pk, dev, otra); }).catch(function() {});
    return;
  }
  _avisa(ble, nx, pk, dev, otra);
}
// SEG-M2 (25-12): con pregunta personal, si aún hace falta la parte de mi respaldo que guarda, el aviso espera (fenix_guarda.js)
function _espera(ble, nx) { var f = ble.fenix, si = !!f && typeof f._gdFalta === 'function' && f._gdFalta(nx); removedEspera(nx, si); return si; }
function _avisa(ble, nx, pk, dev, otra) {
  if (_espera(ble, nx)) return;
  // si vuelve a escribir es que no lo sabe (de cerca, «salió» no prueba que llegara): 5 s, 20 s, 80 s… hasta una vez por hora
  var u = (otra && _told.get(nx)) || { n: 0, at: 0 }, now = Date.now();
  if (otra && now - u.at < Math.min(TELL_MAX_MS, TELL_MIN_MS * Math.pow(4, u.n - 1))) return;
  u.n++; u.at = now; _told.set(nx, u);
  if (dev && typeof ble._sendNear === 'function') Promise.resolve(ble._sendNear(nx, 'gone', dev)).catch(function() {});
  _porNet(ble, nx, pk);
}
function _porNet(ble, nx, pk) {
  if (!ble.net || typeof ble.net.sendRequest !== 'function' || _going.has(nx)) return;
  _going.add(nx);
  ble.net.sendRequest(nx, 'gone', '', { sealTo: pk }).then(function() { removedSent(nx); }, function() {}).then(function() { _going.delete(nx); });
}
// Se eliminó sin internet: sale cuando lo haya (7 días). La llama el latido de net_link
export function avisaPendientes(ble) {
  cancelaPendientes(ble);
  removedPending().forEach(function(x) { if (!isBlocked(x.nx) && !_espera(ble, x.nx)) _porNet(ble, x.nx, x.pk); });
}

// ---------- quien deja de estar en su lista ----------
export function llegaFuera(nexoId, pk, ts) {
  var nx = _normId(nexoId), all = _getBLEContacts() || [], c = _c(all, nx); ts = Number(ts) || 0;
  if (!c || c.publicKey !== pk || !(ts > Math.max(c.conMi || 0, c.sinMi || 0, c.addedAt || 0))) return false;
  c.sinMi = ts; c.sinMiAt = Date.now(); delete c.sinMiReq;
  _saveBLEContacts(all);
  console.log('[ADD] ' + nx + ': para escribirse, los dos tienen que tenerse agregados'); // i18n-ok: registro
  _safeDispatchEvent('nexo:sinmi', { nexoId: nx });
  return true;
}
// Prueba firmada de que (otra vez) me tiene: vuelve la caja y sale lo pendiente
// pide: es una solicitud suya: ya no me tenía, así que tampoco su sesión conmigo (aunque su aviso no haya llegado)
export function meTiene(ble, nexoId, pk, ts, pide) {
  var nx = _normId(nexoId), all = _getBLEContacts() || [], c = _c(all, nx); ts = Number(ts) || 0;
  if (!c || c.publicKey !== pk || !(ts > (c.sinMi || 0)) || !(ts > (c.conMi || 0))) return;
  var estaba = !!c.sinMi, at = c.sinMiAt || 0,
    nuevo = Date.now() - (Number(c.addedAt) || 0) < RECIEN_MS || ts - (c.conMi || 0) < RECIEN_MS; // la misma solicitud, repetida mientras nos agregábamos: la sesión de ahora ya es la buena
  c.conMi = ts; delete c.sinMi; delete c.sinMiAt; delete c.sinMiReq;
  _saveBLEContacts(all);
  // al eliminarme borró su sesión conmigo: la mía de antes ya no la puede leer (ni mis ✓✓); se empieza una nueva. Con un grupo común la guardó
  var gs = ble && ble.groups, comun = !!(gs && typeof gs._comparte === 'function' && gs._comparte(nx)), antes = pide && (estaba || !nuevo) ? Date.now() : at;
  var ses = antes && !comun ? ratchetResetPeer(nx, pk, antes).catch(function() {}) : Promise.resolve();
  if (!estaba) return;
  if (ble && typeof ble._reqStore === 'function') ble._reqSave('nexo_req_out', ble._reqStore('nexo_req_out').filter(function(x) { return x.id !== nx; }));
  _safeDispatchEvent('nexo:sinmi', { nexoId: nx });
  ses.then(function() { if (ble && typeof ble._avisar === 'function') ble._avisar(nx, 'agregado_otra_vez'); });
}

// Un mensaje suyo de 1 a 1, ya abierto con su clave y escrito después: también lo prueba (p. ej. me agregó desde una tarjeta)
export function meEscribe(ble, nexoId, msgId) {
  var c = _c(_getBLEContacts() || [], _normId(nexoId)), m = /^msg_?(1\d{12})/.exec(String(msgId || ''));
  if (c && m) meTiene(ble, nexoId, c.publicKey, Number(m[1]));
}

// «Agregar» desde el chat: su solicitud de siempre, por internet y de cerca. Se cumple si salió por alguno
export function pideAgregarme(ble, nexoId) {
  var nx = _normId(nexoId), c = _c(_getBLEContacts() || [], nx);
  if (!ble || !c || !c.publicKey) return Promise.resolve(false);
  var mp = myProfile(), dev = typeof ble._resolveDeviceIdForNexoId === 'function' ? ble._resolveDeviceIdForNexoId(nx) : null;
  cancelaOlvida(nx); // apuntada antes de salir: su «sí» puede llegar enseguida
  ble._reqSave('nexo_req_out', [{ id: nx, at: Date.now(), k: c.publicKey }].concat(ble._reqStore('nexo_req_out').filter(function(o) { return o.id !== nx; })));
  return Promise.all([
    ble.net ? ble.net.sendRequest(nx, 'req', ble.localDeviceName || '', { sealTo: c.publicKey, ph: maskPhone(mp.phone), em: maskEmail(mp.email) }).then(function() { return true; }, function() { return false; }) : false,
    dev && typeof ble._sendNear === 'function' ? Promise.resolve(ble._sendNear(nx, 'req', dev)).catch(function() { return false; }) : false
  ]).then(function(r) {
    if (!r[0] && !r[1]) { ble._reqSave('nexo_req_out', ble._reqStore('nexo_req_out').filter(function(o) { return o.id !== nx; })); return false; }
    var all = _getBLEContacts(), cc = _c(all, nx);
    if (cc && cc.sinMi) { cc.sinMiReq = Date.now(); _saveBLEContacts(all); }
    _safeDispatchEvent('nexo:sinmi', { nexoId: nx });
    return true;
  });
}

// ---------- un contacto del que no tengo su clave (F-229) ----------
// PORQUÉ (diagnóstico del dueño 27-12): me compartieron a alguien y la tarjeta llegó sin su clave (quien la mandó tampoco la había aceptado).
// Pedírsela por su buzón (kq) no sirve: a quien no tiene agregado no le contesta. Al escribirle sale una solicitud de contacto, la de siempre:
// la ve en Solicitudes, como cuando la clave sí venía, y su «sí» firmado la trae.
// Una sola vez, y solo si yo le escribí: ni las fotos, ni los grupos, ni volver a tener red mandan solicitudes a nadie.
export function pideSuClave(ble, nexoId) {
  var nx = _normId(nexoId), c = _c(_getBLEContacts() || [], nx), fuera = function() { return ble._reqStore('nexo_req_out').filter(function(o) { return o.id !== nx; }); };
  if (!c || c.publicKey || c.rejectedKey || !c.lastMessageAt || isBlocked(nx) || cancelada(nx)) return false;
  if (!ble || !ble.net || typeof ble._reqStore !== 'function' || !hayNet(ble.net) || ble._reqStore('nexo_req_out').some(function(o) { return o.id === nx; })) return false;
  ble._reqSave('nexo_req_out', [{ id: nx, at: Date.now() }].concat(fuera())); // apuntada antes de salir: su «sí» puede llegar enseguida
  console.log('[ADD] ' + nx + ': sin su clave y le escribo: le mando mi solicitud'); // i18n-ok: registro
  ble.net.sendRequest(nx, 'req', ble.localDeviceName || '').catch(function() { ble._reqSave('nexo_req_out', fuera()); }); // no salió: la siguiente vuelta lo repite
  return true;
}
// Su solicitud o su «sí», firmados por la clave de la que sale su NEXO ID, cuando es contacto mío sin clave. Entra como toda clave que llega
// por internet: sin verificar y en espera de «Aceptar y enviar» (_noteNetKey, S-7). true = era eso
export function traeSuClave(ble, nexoId, pk, info) {
  var nx = _normId(nexoId), c = _c(_getBLEContacts() || [], nx);
  if (!c || c.publicKey || !info || !info.sgOk || isBlocked(nx) || !ble._noteNetKey(nx, pk)) return false;
  var all = _getBLEContacts(), cc = _c(all, nx); if (cc && !cc.nt) { cc.nt = 1; _saveBLEContacts(all); }
  var l = ble._reqStore('nexo_req_out'), mia = l.find(function(o) { return o.id === nx; });
  if (mia) ble._reqSave('nexo_req_out', l.filter(function(o) { return o !== mia; }));
  if (info.kind === 'acc' && mia && !mia.cv) valePende(ble, nx, false); // F-104: mi solicitud salió sin vale; sale al aceptar su clave
  // me pide agregarlo y ya lo tengo: eso es mi «sí» (F-90)
  if (info.kind === 'req' && !info.bc && !info.near && ble.net && ble._reqFlood(nx, true)) ble.net.sendRequest(nx, 'acc', ble.localDeviceName || '', { sealTo: pk }).catch(function() {});
  return true;
}

// ---------- la caja de escribir ----------
export function paintSinMiBar(cid, name) {
  var area = typeof document !== 'undefined' ? document.getElementById('input-area') : null, bar = document.getElementById('nx-sinmi-bar'), nx = _normId(cid);
  if (!area) return;
  var c = nx && !isBlocked(nx) ? _c(_getBLEContacts() || [], nx) : null;
  if (!c || !c.sinMi) { if (bar) { bar.remove(); if (!document.getElementById('nx-blocked-bar')) area.classList.remove('nx-blocked'); } return; }
  area.classList.add('nx-blocked');
  if (!bar) { bar = document.createElement('div'); bar.id = 'nx-sinmi-bar'; area.appendChild(bar); }
  bar.textContent = '';
  var who = nombreO(name, c.name), pedida = c.sinMiReq && Date.now() - c.sinMiReq < REQ_AGAIN_MS, s = document.createElement('span');
  var txt = pedida ? t('sinmi_sent', 'Solicitud enviada. Podrán escribirse cuando {name} la acepte.') : t('sinmi_note', 'Para escribirse, {name} y tú tienen que tenerse como contactos.');
  s.textContent = txt.replace('{name}', function() { return who; });
  bar.appendChild(s);
  if (pedida) return;
  var b = document.createElement('button');
  b.type = 'button'; b.textContent = t('sinmi_add', 'Agregar');
  b.onclick = function(e) {
    e.stopPropagation(); b.disabled = true;
    pideAgregarme(window.bleInterface, nx).then(function(ok) {
      if (ok) return;
      b.disabled = false;
      if (window.NEXO_toast) window.NEXO_toast(t('sinmi_fail', 'La solicitud no pudo salir. Prueba otra vez cuando tengas internet o estén cerca.'));
    });
  };
  bar.appendChild(b);
}
