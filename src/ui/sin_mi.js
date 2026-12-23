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
import { t } from './i18n.js';
import { _getBLEContacts, _normId, _safeDispatchEvent, _saveBLEContacts } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';
import { ratchetResetPeer } from '../vault/e2e_ratchet.js';
import { removedPending, removedSent } from './eliminados.js';
import { myProfile, maskPhone, maskEmail } from './profile_data.js';

var REQ_AGAIN_MS = 24 * 3600000, TELL_EVERY_MS = 3600000;
var _told = new Map(), _going = new Set();

function _c(all, nx) { return all.find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }) || null; }
export function sinMi(nexoId) { var c = _c(_getBLEContacts() || [], _normId(nexoId)); return !!(c && c.sinMi); }

// ---------- quien elimina: decírselo ----------
// dev: su enlace de cerca, si lo hay (al eliminarlo su dirección deja de constar). otra: volvió a escribir (como mucho una vez por hora)
export function avisaFuera(ble, nexoId, pk, dev, otra) {
  var nx = _normId(nexoId);
  if (!ble || !pk || isBlocked(nx)) return;
  if (otra && Date.now() - (_told.get(nx) || 0) < TELL_EVERY_MS) return;
  _told.set(nx, Date.now());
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
  removedPending().forEach(function(x) { if (!isBlocked(x.nx)) _porNet(ble, x.nx, x.pk); });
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
export function meTiene(ble, nexoId, pk, ts) {
  var nx = _normId(nexoId), all = _getBLEContacts() || [], c = _c(all, nx); ts = Number(ts) || 0;
  if (!c || c.publicKey !== pk || !(ts > (c.sinMi || 0)) || !(ts > (c.conMi || 0))) return;
  var estaba = !!c.sinMi, at = c.sinMiAt || 0;
  c.conMi = ts; delete c.sinMi; delete c.sinMiAt; delete c.sinMiReq;
  _saveBLEContacts(all);
  if (!estaba) return;
  // al eliminarme borró su sesión conmigo: la mía de antes ya no la puede leer (ni mis ✓✓); se empieza una nueva
  var ses = at ? ratchetResetPeer(nx, pk, at).catch(function() {}) : Promise.resolve();
  if (ble && typeof ble._reqStore === 'function') ble._reqSave('nexo_req_out', ble._reqStore('nexo_req_out').filter(function(x) { return x.id !== nx; }));
  _safeDispatchEvent('nexo:sinmi', { nexoId: nx });
  ses.then(function() { if (ble && typeof ble._avisar === 'function') ble._avisar(nx, 'agregado_otra_vez'); });
}

// «Agregar» desde el chat: su solicitud de siempre, por internet y de cerca. Se cumple si salió por alguno
export function pideAgregarme(ble, nexoId) {
  var nx = _normId(nexoId), c = _c(_getBLEContacts() || [], nx);
  if (!ble || !c || !c.publicKey) return Promise.resolve(false);
  var mp = myProfile(), dev = typeof ble._resolveDeviceIdForNexoId === 'function' ? ble._resolveDeviceIdForNexoId(nx) : null;
  // apuntada antes de salir: su «sí» puede llegar enseguida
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

// ---------- la caja de escribir ----------
export function paintSinMiBar(cid, name) {
  var area = typeof document !== 'undefined' ? document.getElementById('input-area') : null, bar = document.getElementById('nx-sinmi-bar'), nx = _normId(cid);
  if (!area) return;
  var c = nx && !isBlocked(nx) ? _c(_getBLEContacts() || [], nx) : null;
  if (!c || !c.sinMi) { if (bar) { bar.remove(); if (!document.getElementById('nx-blocked-bar')) area.classList.remove('nx-blocked'); } return; }
  area.classList.add('nx-blocked');
  if (!bar) { bar = document.createElement('div'); bar.id = 'nx-sinmi-bar'; area.appendChild(bar); }
  bar.textContent = '';
  var who = String(name || c.name || '').trim() || nx.toUpperCase(), pedida = c.sinMiReq && Date.now() - c.sinMiReq < REQ_AGAIN_MS, s = document.createElement('span');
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
