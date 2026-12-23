/**
 * F-79 (diagnósticos de la 3693, 22-12): una cuenta vieja (Nexbeat ID al azar, no sale de su clave) que agrega por internet manda una
 * solicitud que el otro no puede comprobar y descarta (regla S8, `_onNetRequest`: correcta, no se toca). Quien agregaba no se enteraba y
 * se quedaba esperando sin clave. Aquí: (1) saber si MI cuenta es de esas, para decirlo en pantalla; (2) si esa solicitud sigue
 * pendiente y su teléfono aparece cerca, mandársela por el camino de cerca (`_nearRequest`), que sí llega a su bandeja.
 */
import { nexoIdMatchesPk, _isBLEContact, _normId } from './ble_helpers.js';
import { e2eMyPublicKey } from '../vault/e2e_crypto.js';
import { isBlocked } from './bloqueo.js';

var CADUCA_MS = 7 * 86400000;  // lo que dura una solicitud en el buzón
var REINTENTO_MS = 600000;     // si no llegó a salir por el enlace, otra vez pasados 10 min (nunca tras haber salido)
var sabido = { de: '', v: null, p: null };

// ¿Mi Nexbeat ID NO sale de mi clave? null = aún no se sabe (la clave o el ID no están listos, o se está mirando)
export function cuentaViejaYa(miId) {
  var pk = e2eMyPublicKey(), de = _normId(miId) + '|' + pk;
  if (!miId || !pk) return null;
  if (sabido.de === de) return sabido.v;
  cuentaVieja(miId);
  return null;
}
export function cuentaVieja(miId) {
  var pk = e2eMyPublicKey(), de = _normId(miId) + '|' + pk;
  if (!miId || !pk) return Promise.resolve(false);
  if (sabido.de === de) return sabido.p;
  var s = sabido = { de: de, v: null, p: null };
  s.p = nexoIdMatchesPk(miId, pk).then(function(m) { s.v = !m; return s.v; }, function() { if (sabido === s) sabido = { de: '', v: null, p: null }; return false; });
  return s.p;
}

export const BLE_CUENTAVIEJA_METHODS = {
  // Un teléfono que no es contacto se ve cerca: ¿le debo una solicitud que por internet no le llega? Devuelve true si sale ahora.
  _cercaPendiente(nexoId, device) {
    var self = this, nx = _normId(nexoId), ent = self._nearOut(nx), now = Date.now();
    if (!ent || !device || !device.id || _isBLEContact(nx) || isBlocked(nx)) return false;
    if (now - (ent.at0 || ent.at || 0) > CADUCA_MS) return false;
    if (ent.near && (!ent.at0 || ent.sal || now - ent.at < REINTENTO_MS)) return false; // la del «+», la que ya salió o la que está saliendo
    if (cuentaViejaYa(self.localNexoId) !== true) return false;
    // Salió de un enlace con SU clave: de cerca solo si ese teléfono dice (kx) esa misma clave; si no se sabe aún, se le pregunta
    if (ent.k) {
      var kxp = self._kxPeers && self._kxPeers.get(nx);
      if (!kxp || !kxp.pk) {
        self._cercaPide = self._cercaPide || {};
        if (now - (self._cercaPide[nx] || 0) > REINTENTO_MS) { self._cercaPide[nx] = now; self._nearEnlaza(device.id, nexoId, device.rssi); }
        return false;
      }
      if (kxp.cf || kxp.pk !== ent.k) { console.warn('[ADD] ' + nx + ' está cerca, pero su clave no es la del enlace con el que se agregó: no se le manda'); return false; } // i18n-ok: registro
    }
    console.log('[ADD] ' + nx + ' está cerca y la solicitud por internet no le puede llegar (cuenta vieja): se le manda de cerca'); // i18n-ok: registro
    self._nearRequest(nexoId, device.name || '', device, ent);
    self._nearEnlaza(device.id, nexoId, device.rssi);
    return true;
  },

  // La solicitud de cerca salió por el enlace: no se vuelve a mandar sola otro día
  _cercaSalio(nx) {
    var out = this._reqStore('nexo_req_out'), e = out.find(function(x) { return x.id === nx; });
    if (!e || !e.at0 || e.sal) return;
    e.sal = 1;
    this._reqSave('nexo_req_out', out);
  },

  // «Agregar» es intención del usuario: deseo «a mano» (el nativo hace un intento ya, aunque el contacto estuviera en espera)
  _nearEnlaza(devId, nexoId, rssi) {
    var self = this;
    self._linkSeenTell(devId, nexoId, rssi, false);
    self._wantLink(nexoId, { manual: true, why: 'agregar' });
    // Ronda 2764: si ya estaba conectado, su kx (clave y nombre del teléfono) no se repetía: se le pide
    if (typeof self._sendKx === 'function' && devId && !/^(lan|net)/i.test(String(devId))) setTimeout(function() { self._sendKx(devId, true, true); }, 800);
  },
};
