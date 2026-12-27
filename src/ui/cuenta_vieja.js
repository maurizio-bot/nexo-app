/**
 * F-79 (diagnósticos de la 3693, 22-12): una cuenta vieja (Nexbeat ID al azar, no sale de su clave) que agrega por internet manda una
 * solicitud que el otro no puede comprobar y descarta (regla S8, `_onNetRequest`: correcta, no se toca). Quien agregaba no se enteraba y
 * se quedaba esperando sin clave. Aquí: (1) saber si MI cuenta es de esas, para decirlo en pantalla; (2) si esa solicitud sigue
 * pendiente y su teléfono aparece cerca, mandársela por el camino de cerca (`_nearRequest`), que sí llega a su bandeja.
 */
import { nombreO } from './sin_nombre.js'; // F-222
import { nexoIdFromPk, _isBLEContact, _normId, _showToast } from './ble_helpers.js';
import { t } from './i18n.js';
import { e2eMyPublicKey } from '../vault/e2e_crypto.js';
import { isBlocked } from './bloqueo.js';

var CADUCA_MS = 7 * 86400000;  // lo que dura una solicitud en el buzón
var REINTENTO_MS = 600000;     // si no llegó a salir por el enlace, otra vez pasados 10 min (nunca tras haber salido)
var PIDE_MS = 120000;         // preguntarle quién es (el deseo de enlace dura 2 min)
var SIN_PRUEBA_MS = 3600000;  // salió, pero su ID no sale de su clave (también cuenta vieja): si su «sí» se perdió, se repite cada hora que se vea cerca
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
  // (null = no se pudo calcular: no se da por vieja y se vuelve a mirar)
  s.p = nexoIdFromPk(pk).then(function(d) {
    if (!d) { if (sabido === s) sabido = { de: '', v: null, p: null }; return false; }
    s.v = _normId(d) !== _normId(miId);
    return s.v;
  });
  return s.p;
}

export const BLE_CUENTAVIEJA_METHODS = {
  // La solicitud mía a ese teléfono que aún hay que mandar de cerca, o null
  _cercaDebe(nx) {
    var ent = this._nearOut(nx), now = Date.now();
    if (!ent || _isBLEContact(nx) || isBlocked(nx) || cuentaViejaYa(this.localNexoId) !== true) return null;
    if (now - (ent.at0 || ent.at || 0) > CADUCA_MS) return null;
    if (ent.near && (!ent.at0 || now - ent.at < REINTENTO_MS)) return null; // la del «+», o una que está saliendo
    return ent;
  },

  // Un teléfono que no es contacto se ve cerca: ¿le debo una solicitud que por internet no le llega? Primero dice (kx) su clave: quien
  // anuncia un ID puede no ser él. PORQUÉ (lectura en frío): la clave solo se apunta en la solicitud si ese ID SALE de ella o es la del
  // enlace con que se agregó; si no, un impostor cercano la ponía y con un «sí» por internet sin firma quedaba agregado sin que nadie tocara nada
  _cercaPendiente(nexoId, device) {
    var self = this, nx = _normId(nexoId), ent = device && device.id ? self._cercaDebe(nx) : null;
    if (!ent) return;
    var kxp = self._kxPeers && self._kxPeers.get(nx);
    if (!kxp || !kxp.pk) {
      self._cercaPide = self._cercaPide || {};
      if (Date.now() - (self._cercaPide[nx] || 0) > PIDE_MS) { self._cercaPide[nx] = Date.now(); self._nearEnlaza(device.id, nexoId, device.rssi); }
      return;
    }
    if (kxp.cf || (ent.sal === kxp.pk && (ent.pk || Date.now() - ent.at < SIN_PRUEBA_MS))) return; // dos teléfonos dicen ser él, o a ese ya le salió
    if (ent.k && kxp.pk !== ent.k) {
      self._cercaNo = self._cercaNo || {};
      if (self._cercaNo[nx] !== kxp.pk) { self._cercaNo[nx] = kxp.pk; console.warn('[ADD] ' + nx + ' está cerca, pero su clave no es la del enlace con el que se agregó: no se le manda'); } // i18n-ok: registro
      return;
    }
    var pk = kxp.pk;
    nexoIdFromPk(pk).then(function(d) {
      var e = self._cercaDebe(nx); // la de ahora (pudo cambiar mientras se calculaba)
      if (e && (!e.k || e.k === pk) && self._kxPeers.get(nx) === kxp && kxp.pk === pk && !kxp.cf) {
        var suya = pk === e.k || (!!d && _normId(d) === nx);
        console.log('[ADD] ' + nx + ' está cerca y la solicitud por internet no le puede llegar (cuenta vieja): se le manda de cerca'); // i18n-ok: registro
        self._nearRequest(nexoId, device.name || '', device, e, suya ? pk : '');
        self._nearEnlaza(device.id, nexoId, device.rssi);
      }
    });
  },

  // La solicitud de cerca salió por el enlace: a ese teléfono (esa clave) no se le vuelve a mandar sola otro día
  _cercaSalio(nx) {
    var out = this._reqStore('nexo_req_out'), e = out.find(function(x) { return x.id === nx; }), kxp = this._kxPeers && this._kxPeers.get(nx);
    if (!e || !e.at0 || !kxp || e.sal === kxp.pk) return;
    e.sal = kxp.pk;
    this._reqSave('nexo_req_out', out);
    _showToast(t('near_req_sent', 'Solicitud enviada a {name}. Aparecerá en tus contactos cuando la acepte.').replace(/\{name\}/g, function() { return nombreO(e.name); }), 'info');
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
