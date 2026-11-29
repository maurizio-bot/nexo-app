/*
 * Fase 2 de Bluetooth, paso 1 (docs/PLAN_BLUETOOTH_28-11.md §5.6): la VISTA del estado del Bluetooth por contacto.
 *
 * PORQUÉ: hasta aquí la app decidía por su cuenta cuándo un enlace estaba «listo» —al entrar alguien a nuestro servidor (antes de
 * que se suscribiera: no se le podía contestar), 3 s después de ver sus servicios aunque la suscripción no llegara, o «recuperándolo»
 * al volver a la app con una limpieza a los 10 s— y el nativo llevaba otra cuenta. Dos cuentas = enlaces «listos» por los que no
 * salía nada. Ahora la cuenta es UNA y vive en el nativo (LinkHost/LinkFsm, que no se duerme con la app): la app la recibe
 * (`onContactLink`, y la foto entera con `getLinkSnapshot` al arrancar y al volver) y esta vista es la ÚNICA que marca un enlace
 * Bluetooth como listo o deja de darlo por listo.
 *
 * «Listo» (en el nativo) = conectado + suscripción confirmada en el sentido que toca, con su MTU apuntado. La prueba de ida y vuelta
 * es el paso 2; hasta entonces el vigilante de pings de la app sigue igual.
 *
 * Lo que la vista hace con cada aviso:
 *  - un enlace pasa a listo → estado listo de esa dirección, su MTU, y UNA vez por vida del enlace («época» = enlace + desde cuándo):
 *    saludo, claves, lo pendiente (lo que antes hacía `onNotificationsEnabled`);
 *  - un enlace deja de estar listo o desaparece → se repasa poco después con la foto de TODOS los contactos (una dirección puede
 *    cambiar de contacto al identificarse: nunca se da por caída a mitad de ese cambio).
 */
import { BLE_STATES, SUPERVISOR_STATES, _getContactByDeviceId, _hasNativeMethod, _normId, _normMac, _safeNativeCall } from './ble_helpers.js';

var RECONCILE_MS = 150;   // margen para juntar los avisos de un mismo cambio (el anónimo que pasa a contacto son dos avisos seguidos)
var OWN_CUT_MS = 5000;    // un enlace que la app acaba de mandar cortar no se vuelve a dar por listo mientras el corte llega

function _isReady(st) { return !!st && (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY); }
function _isBtKey(key) { return !/^(lan|net)nx/.test(String(key)); }

/** «c:<mac>|LISTO|247|<desde>» → { link, role, mac, state, mtu, since } */
export function parseLinks(all) {
  return (Array.isArray(all) ? all : []).map(function(t) {
    var p = String(t).split('|'), link = p[0] || '';
    return { link: link, role: link.charAt(0) === 's' ? 'server' : 'client', mac: link.slice(2), state: p[1] || '', mtu: Number(p[2]) || 0, since: Number(p[3]) || 0 };
  }).filter(function(e) { return /^[0-9a-f]{12}$/.test(e.mac); });
}

/** dirección → contacto, que además se lo dice al nativo (un solo punto: los ~10 sitios que lo apuntan no pueden olvidarlo). */
export class LinkIdMap extends Map {
  constructor(owner) { super(); this._owner = owner; }
  set(k, v) {
    var prev = super.get(k);
    super.set(k, v);
    if (v && prev !== v && this._owner) { try { this._owner._linkTellId(k, v); } catch (e) {} }
    return this;
  }
}

export var BLE_LINK_VIEW_METHODS = {
  _setupLinkView() {
    var self = this;
    if (!this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'addListener')) return;
    this._nativeContactLinkListener = this.nativePlugin.addListener('onContactLink', function(data) { try { self._onContactLink(data, false); } catch (e) {} });
  },

  _linkTellId(mac, nx) {
    if (!this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'setLinkIdentity')) return;
    var id = _normId(nx), nd = _normMac(mac);
    if (!/^nx[0-9a-z]{8}$/.test(id) || !/^[0-9a-f]{12}$/.test(nd)) return;
    _safeNativeCall(this.nativePlugin, 'setLinkIdentity', { deviceId: nd, nx: id }).catch(function() {});
  },

  /** La dirección tal como la usa el resto de la app (la que dio el nativo al conectar); si no la hay, en la forma de Android. */
  _linkRawId(mac) {
    var found = null;
    this.connectedDevices.forEach(function(d, deviceId) { if (!found && _normMac(deviceId) === mac) found = deviceId; });
    return found || mac.replace(/(..)(?=.)/g, '$1:').toUpperCase();
  },

  /** Un contacto cambió (o, con `seeded`, la foto pedida al arrancar o al volver). */
  _onContactLink(s, seeded) {
    if (!s || !s.nx) return;
    var self = this, nx = String(s.nx), links = parseLinks(s.all);
    // el nativo no sabe de quién es y la app sí (lo recordaba de antes): se lo dice, y él vuelve a avisar ya con el contacto
    if (/^a:/.test(nx)) links.forEach(function(e) { var known = self._macToNexoId.get(e.mac); if (known) self._linkTellId(e.mac, known); });
    if (!links.length) this._linkView.delete(nx); else this._linkView.set(nx, s);
    links.forEach(function(e) { if (e.state === 'LISTO') self._linkGain(e, nx, !!seeded); });
    if (!seeded) { clearTimeout(this._linkRecT); this._linkRecT = setTimeout(function() { self._linkReconcile(false); }, RECONCILE_MS); }
  },

  /** Lo que la foto dice de cada dirección (de todos los contactos): la mejor entrada de sus dos papeles. */
  _linkMacs() {
    var out = new Map();
    this._linkView.forEach(function(s) {
      parseLinks(s.all).forEach(function(e) {
        var cur = out.get(e.mac);
        if (!cur || (e.state === 'LISTO' && (cur.state !== 'LISTO' || e.mtu > cur.mtu))) out.set(e.mac, e);
      });
    });
    return out;
  },

  _linkGain(e, nx, seeded) {
    var self = this, mac = e.mac, now = Date.now();
    if (self._cameraBlePaused) return;
    // «vida» de ESTE enlace (papel + dirección + desde cuándo está listo): lo de «una vez por enlace» se hace una vez por vida
    var fresh = self._linkEpoch.get(e.link) !== e.since;
    var st = self._deviceStates.get(mac);
    // la dirección ya está lista (por este enlace o por el del otro papel): solo se apunta la vida y el MTU
    if (_isReady(st)) { self._linkEpoch.set(e.link, e.since); self._linkMtuSet(mac, e.mtu); return; }
    // el mismo enlace de antes, que la app acaba de mandar cortar: el corte está en camino, no se resucita
    if (!fresh && now - (self._linkCutAt.get(mac) || 0) < OWN_CUT_MS) return;
    self._linkCutAt.delete(mac);
    var deviceId = self._linkRawId(mac);
    var contact = _getContactByDeviceId(deviceId);
    var peer = self._macToNexoId.get(mac) || (contact ? _normId(contact.nexoId || contact.deviceUUID) : null) || (/^nx/.test(nx) ? nx : null);
    if (peer && !self._macToNexoId.get(mac)) { self._macToNexoId.set(mac, peer); if (!self._nexoIdToMac.get(peer)) self._nexoIdToMac.set(peer, mac); }
    if (!self.connectedDevices.has(deviceId)) self.connectedDevices.set(deviceId, { id: deviceId, name: (contact && contact.name) || '', direction: e.role === 'server' ? 'incoming' : 'outgoing', role: e.role, servicesReady: true, deviceUUID: peer });
    self._linkMtuSet(mac, e.mtu);
    self._setDeviceState(deviceId, BLE_STATES.READY_TO_CHAT, { role: e.role, notificationsEnabled: true, deviceUUID: peer, seeded: seeded || undefined });
    if (!fresh) return; // la misma vida del enlace (p. ej. cayó el otro papel de esa dirección): ya se saludó
    self._linkEpoch.set(e.link, e.since);
    if (seeded) {
      // 3330: un enlace heredado al volver puede ser medio muerto (el servicio del otro se reinició): «sin comprobar» hasta oír algo por él
      console.log('[BLEInterface] Conexión existente recuperada al arrancar:', deviceId, peer || '(sin id)', '(' + e.role + ')');
      self._unverified = self._unverified || new Map(); self._unverified.set(deviceId, now);
    }
    try { self._resolveReadyToChat(deviceId); } catch (e1) {}
    try { self._processPendingMessages(deviceId); } catch (e2) {}
    if (peer) {
      self._notifyPeerReady(deviceId, peer);
      if (self.ackSystem && self.ackSystem.sendSessionSync) setTimeout(function() { try { self.ackSystem.sendSessionSync(deviceId, peer); } catch (e3) {} }, seeded ? 0 : 300);
      setTimeout(function() { try { self._resendPendingMessages(peer); } catch (e4) {} }, seeded ? 0 : 500);
    } else if (seeded && typeof self._askWhoIs === 'function') self._askWhoIs(deviceId); // 3263: heredado sin saber de quién es
    else if (typeof self._linkReadyUnknown === 'function') self._linkReadyUnknown(deviceId); // 3012: «Agregar»: preguntar quién es YA
    self._pingFailCount.set(deviceId, 0);
    if (!seeded) self._lastPongTime.set(deviceId, now);
    self._supervisorStates.set(deviceId, { state: SUPERVISOR_STATES.HEALTHY, since: now });
  },

  _linkMtuSet(mac, mtu) {
    if (!(mtu >= 23)) return;
    if (typeof this._noteMtu === 'function') this._noteMtu(mac, mtu); else this._mtuByDevice.set(mac, mtu);
  },

  /** Repaso contra la foto: lo que la app da por listo y la foto ya no. `full` (tras pedir la foto entera): también lo que la app
   *  tenía a medias y el nativo ya no tiene. */
  _linkReconcile(full) {
    var self = this, macs = self._linkMacs(), gone = [];
    self._deviceStates.forEach(function(st, key) {
      if (!_isBtKey(key) || !st || st.state === BLE_STATES.DISCONNECTED) return;
      var e = macs.get(key);
      if (_isReady(st)) { if (!e || e.state !== 'LISTO') gone.push([key, e, true]); }
      else if (full && !e && st.state !== BLE_STATES.ERROR) gone.push([key, null, false]);
    });
    gone.forEach(function(g) {
      var mac = g[0], e = g[1], wasReady = g[2], deviceId = self._linkRawId(mac);
      if (e) { self._setDeviceState(deviceId, BLE_STATES.CONNECTING, { role: e.role }); return; } // sigue conectado pero ya no listo (apagó su suscripción)
      if (wasReady) { console.log('[BLEInterface] Enlace ' + mac.slice(-4) + ': el nativo ya no lo tiene'); self._onNativeDisconnected({ deviceId: deviceId, reason: 'vista' }); }
      else { self.connectedDevices.delete(deviceId); self._setDeviceState(deviceId, BLE_STATES.DISCONNECTED); }
    });
    // vidas de enlaces que ya no existen o ya no están listos: fuera (el siguiente a esa dirección es una vida nueva)
    var live = {};
    self._linkView.forEach(function(s) { parseLinks(s.all).forEach(function(e) { if (e.state === 'LISTO') live[e.link] = 1; }); });
    self._linkEpoch.forEach(function(v, link) { if (!live[link]) self._linkEpoch.delete(link); });
  },

  /** La foto entera (al arrancar y al volver a la app): sustituye a «recuperar conexiones» y a la limpieza de estados viejos. */
  _linkSnapshotLoad() {
    var self = this;
    if (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'getLinkSnapshot')) return Promise.resolve(false);
    return _safeNativeCall(self.nativePlugin, 'getLinkSnapshot', { my: _normId(self.localNexoId || '') || '' }).then(function(res) {
      var list = (res && res.contacts) || [];
      self._linkView.clear();
      list.forEach(function(s) { self._onContactLink(s, true); });
      self._linkReconcile(true);
      // 3330: todo enlace que estaba listo mientras la app no miraba puede ser medio muerto (el otro se durmió o se reinició):
      // «sin comprobar» hasta oír algo por él; el vigilante le manda un ping ya y con uno sin respuesta lo rehace.
      var nowU = Date.now();
      self._linkMacs().forEach(function(e, mac) {
        if (e.state !== 'LISTO') return;
        var id = self._linkRawId(mac);
        self._unverified = self._unverified || new Map();
        self._unverified.set(id, nowU);
      });
      // 3332 (diagnóstico S24 24-11 17:23): con la foto ya entera, las conexiones de paso que resultan ser de un contacto con otro
      // enlace listo se cierran (nunca la última). Se repasan TODOS los listos, también los que la app ya tenía por listos.
      if (self.relay && typeof self.relay.identify === 'function') self._linkMacs().forEach(function(e, mac) {
        var nx = self._macToNexoId.get(mac);
        if (e.state === 'LISTO' && nx) { try { self.relay.identify(self._linkRawId(mac), nx); } catch (e6) {} }
      });
      return true;
    }).catch(function() { return false; });
  },

  // ── lectura (§5.6): lo que el enrutado y el diagnóstico pueden preguntar por contacto ──
  linkSnap(nx) { return this._linkView.get(_normId(nx)) || null; },
  btNear(nx) { var s = this.linkSnap(nx); return !!(s && (s.near || s.state !== 'SIN_ENLACE')); },
};
