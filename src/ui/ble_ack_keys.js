import { e2eOuterAd, e1SendRetired } from '../vault/e2e_proto.js';
import { ratchetCanEncrypt } from '../vault/e2e_ratchet.js';
import { _normId, _nxOf } from './ble_ack_shared.js';
import { _netHeld } from './ble_helpers.js'; // S-7: una clave en espera no se usa
import { pideSuClave } from './sin_mi.js'; // F-229
// Métodos de BleAckSystem: con QUÉ clave se cifra a un contacto y el pedido de su clave (kx) cuando falta.
// Partido 14-12 (prueba TAMAÑO: ble_ack.js pasaba de 1.000 líneas con S2): movidos TAL CUAL desde ble_ack.js; ble_ack.js los une a la clase.

// S-7: error interno de un envío retenido (queda ⏳ hasta «Aceptar y enviar»)
function _eHeld() {
  var e = new Error('La clave del contacto llegó por internet sin verificar: acéptala en el chat para enviar'); // i18n-ok: error interno (code NO_KEY)
  e.code = 'NO_KEY'; e.netHold = 1;
  return e;
}

export const ackKeys = {
  // Clave para cifrar a este contacto (null si no hay). Decisión del dueño 23-11 (5A, auditoría C-N4): con una clave NUEVA pendiente de
  // aceptar se sigue cifrando con la ya aceptada (antes se frenaba todo el envío: cualquiera cerca lo provocaba con un kx falso y el
  // contacto se quedaba sin mensajes hasta tocar un botón). Si el cambio era real (reinstaló), lo de ese rato no se confirma y al
  // aceptar la clave nueva se le vuelve a mandar con ella (acceptContactKey → _resendPendingMessages).
  _peerKey(deviceId, dst) {
    var c = this._contactOf(deviceId, dst);
    return (c && c.publicKey && !_netHeld(c)) ? c.publicKey : null; // S-7: tampoco credenciales de Wi-Fi para una clave en espera
  },
  // Con qué cifrar para este contacto: { nx, key, proto } o null. Con protocolo 2 hace falta su paquete de
  // claves (o una sesión); nunca se vuelve al 1 con quien ya tiene el 2.
  _target(deviceId, dst) {
    var c = this._contactOf(deviceId, dst);
    if (!c || !c.publicKey || _netHeld(c)) return null; // S-7 // 5A: con una clave pendiente, se cifra con la aceptada
    var nx = _normId(c.nexoId || c.deviceUUID);
    if (c.proto === 2) return ratchetCanEncrypt(nx, c.publicKey) ? { nx: nx, key: c.publicKey, proto: 2 } : null;
    if (e1SendRetired()) return null; // SEG-4 / 3248 (A): ya no se cifra con el 1: se pide su paquete del 2 (kx) y, sin él, queda ⏳
    return { nx: nx, key: c.publicKey, proto: 1 };
  },
  // P6: NEXO ID del contacto si le falta solo su paquete del protocolo 2 (tiene clave aceptada, sigue en el 1 y el 1 ya no cifra); si no, null
  _e1Of(c) { return (c && c.publicKey && !c.pendingKey && c.proto !== 2 && e1SendRetired()) ? _normId(c.nexoId || c.deviceUUID) : null; },
  _outAd(t, id) { return e2eOuterAd(this.ble && this.ble.localNexoId, t.nx, id); },
  _inAd(from, id) { return e2eOuterAd(from, this.ble && this.ble.localNexoId, id); },
  // F-ROTID2: recién abierta, el Nexbeat ID propio puede no estar leído aún (almacén lento) y va en los datos autenticados y en el remitente:
  // lo que salía así no lo podía abrir nadie. null = ya está (se sigue); si no, promesa: espera a tenerlo y entonces hace `fn`.
  // Si al final no lo hay, no sale nada: queda ⏳. id: mientras espera cuenta como en marcha (el reenvío de pendientes no lo manda otra vez)
  _sinMyNx(fn, id) {
    var self = this, ble = this.ble;
    if (!ble || ble.localNexoId || !ble._nexoIdP) return null;
    if (id && this.preparing) this.preparing.add(id);
    var en = this._yoEspera || (this._yoEspera = new Map()), e = id && (en.get(id) || { n: 0 });
    if (e) { e.n++; en.set(id, e); }
    return this._whenMyNx().then(function(me) {
      if (id && self.preparing) self.preparing.delete(id);
      if (e && !--e.n) en.delete(id);
      if (e && e.fuera) throw Object.assign(new Error('Borrado mientras esperaba: no sale'), { code: 'PEER_ABSENT' }); // i18n-ok: error interno (F-ROTID3)
      if (!me) throw Object.assign(new Error('Aún sin el Nexbeat ID propio: queda pendiente'), { code: 'PEER_ABSENT' }); // i18n-ok: error interno
      return fn.call(self);
    });
  },
  // F-ROTID3: se borró (él o su contacto) mientras esperaba mi ID: no sale al tenerlo
  sinMyNxCorta(id) { var e = this._yoEspera && this._yoEspera.get(id); if (e) e.fuera = true; },
  // Destino para cifrar; si falta su clave (o su paquete del protocolo 2) se pide (kx) y se espera hasta 5 s.
  // to: el contacto al que va (directo). Ronda 2766 (revisión: el arreglo de la 2764 no bastaba): se cifra para él y
  // solo si la conexión es suya; si resulta ser de otro, ni se cifra ni se manda (queda pendiente). Antes se cifraba
  // para quien dijera la conexión: un archivo para el S24 salía cifrado para el Vivo y el Vivo lo leía.
  _ensurePeerKey(deviceId, dst, to) {
    var sinYo = this._sinMyNx(function() { return this._ensurePeerKey(deviceId, dst, to); }); if (sinYo) return sinYo; // F-ROTID2: mi ID va en lo que se sella
    to = _nxOf(to) || null; // solo un NEXO ID (no una dirección)
    var self = this, who = dst || to || null;
    if (to && !dst && self.ble && typeof self.ble._destNx === 'function') {
      var owner = self.ble._destNx(deviceId);
      if (owner && owner !== _normId(to)) {
        console.warn('[SEND] No se cifra para ' + _normId(to) + ' por la conexión de ' + owner + ': queda pendiente');
        var ew = new Error('La conexión es de otro contacto: queda pendiente'); ew.code = 'PEER_ABSENT';
        return Promise.reject(ew);
      }
    }
    // S-7 (21-12): su 1.ª clave llegó por internet sin verificar y la persona aún no la aceptó: no se cifra nada para ella (queda pendiente)
    if (_netHeld(self._contactOf(deviceId, who))) return Promise.reject(_eHeld());
    var k = self._target(deviceId, who);
    if (k) return Promise.resolve(k);
    var c = self._contactOf(deviceId, who);
    if (c && c.pendingKey) {
      // Clave cambiada sin aceptar: no se cifra para la nueva (podría ser un impostor) ni para la vieja
      var ek = new Error('La clave del contacto cambió: acéptala en el chat para enviar');
      ek.code = 'NO_KEY';
      return Promise.reject(ek);
    }
    // P6 (diag. 3266/3283: «Sin clave» cada 6–13 s): contacto en el protocolo 1 que ya está esperando su paquete del 2 → ni kx ni 5 s de
    // espera en cada intento; el paquete lo pide _p2Upgrade (1 cada 6 h y al aparecer) y el mensaje sale al llegar (_markProto2).
    var e1 = self._e1Of(c);
    if (e1 && self.ble && self.ble._e1Wait && self.ble._e1Wait.has(e1)) {
      var ew1 = new Error('Sin clave de cifrado del contacto (espera su paquete del protocolo 2)'); ew1.code = 'NO_KEY'; ew1.e1 = e1; // i18n-ok: error interno
      return Promise.reject(ew1);
    }
    // P6c (diag. 3323: «Sin clave» cada 5 s, kx ×35 en la hora): sin su clave (o sin su paquete del protocolo 2) el pedido va con espera
    // creciente por contacto, 5 → 10 → 20 s… hasta 5 min con algo de azar (como el reintento de TCP, RFC 6298, y libp2p; APROBACIONES
    // 13-12 10:38). Mientras dura, ni kx ni 5 s de espera: NO_KEY al momento y queda ⏳. Sale por el hecho (_kxGot: llega su clave o su paquete).
    var wnx = _normId(who || (typeof self._resolveNexoId === 'function' ? self._resolveNexoId(deviceId) : '') || '');
    // D1: sin su clave, además se pide por el buzón de internet (kq), con su propio tope de 10 min y aunque dure la espera P6c
    if (wnx && c && !c.publicKey && self.ble && typeof self.ble._netKeyAsk === 'function') { try { self.ble._netKeyAsk(wnx); pideSuClave(self.ble, wnx); } catch (eN) {} } // F-229: y si no me tiene, mi solicitud
    var kw = wnx && self.ble && typeof self.ble._kxWaitOf === 'function' ? self.ble._kxWaitOf(wnx) : null;
    if (kw) {
      var ew2 = new Error('Sin clave de cifrado del contacto (pedida; espera su respuesta)'); ew2.code = 'NO_KEY'; ew2.kxWait = kw.until; // i18n-ok: error interno
      return Promise.reject(ew2);
    }
    // Destino por otro teléfono: la clave se pide de extremo a extremo (kx dirigido), no al puente
    if (dst && self.ble && typeof self.ble._sendKxRouted === 'function') self.ble._sendKxRouted(dst, true);
    else if (self.ble && typeof self.ble._sendKx === 'function') self.ble._sendKx(deviceId, true);
    return new Promise(function(resolve, reject) {
      var t0 = Date.now();
      (function poll() {
        var key = self._target(deviceId, who);
        if (key) return resolve(key);
        if (_netHeld(self._contactOf(deviceId, who))) return reject(_eHeld()); // S-7: llegó mientras se esperaba, pero por internet
        if (Date.now() - t0 > 5000) {
          var e = new Error('Sin clave de cifrado del contacto');
          e.code = 'NO_KEY';
          e.e1 = self._e1Of(self._contactOf(deviceId, who));
          // P6c: sin kx hasta que pase la espera (o llegue la clave). F-17 S1: la espera sube SIEMPRE que el pedido acaba sin clave, también con
          // «e1» por Bluetooth (antes solo por internet, D1): el texto largo, el archivo y la bandeja no pasan por _e1Note (solo el texto corto
          // en _doSend) y repetían kx + 5 s de sondeo + este registro en cada vuelta. Una línea por espera, no por llamada.
          if (wnx && self.ble && typeof self.ble._kxWaitBump === 'function') e.kxWait = self.ble._kxWaitBump(wnx);
          console.warn('[E2E] Sin clave pública de ' + (who || self._resolveNexoId(deviceId)) + ': el mensaje queda pendiente');
          return reject(e);
        }
        setTimeout(poll, 250);
      })();
    });
  },
  // Mientras se espera la clave y se cifra, el id cuenta como en vuelo (si no, un reenvío simultáneo lo
  // mandaba otra vez)
  _preparingFor(id, promise) {
    var self = this;
    if (!id) return promise;
    self.preparing.add(id);
    var done = function() { self.preparing.delete(id); };
    promise.then(done, done);
    return promise;
  },
};
