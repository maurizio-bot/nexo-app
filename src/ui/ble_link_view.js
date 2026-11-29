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
 * «Listo» (en el nativo) = conectado + suscripción confirmada en el sentido que toca, con su MTU apuntado y, desde el paso 2,
 * VERIFICADO: una pregunta (`lp`) fue y volvió por ese enlace, firmada si hay clave de pareja. Mientras tanto el enlace está
 * «VERIFICANDO» y aquí no es listo. Paso 2: la app ya NO vigila los enlaces (se quitó el ping/pong de la app, el «zombi» y el «sin
 * comprobar» al volver): el nativo pregunta cuando un enlace lleva 15 s callado, dice si la app del otro está despierta (`awake`) y, si
 * el otro deja de contestar, corta los dos papeles y avisa aquí con el motivo (`lostWhy`). La app solo late (`linkBeat`, cada 5 s a la
 * vista) para que el nativo pueda decir a los demás que está despierta.
 *
 * Lo que la vista hace con cada aviso:
 *  - un enlace pasa a listo → estado listo de esa dirección, su MTU, y UNA vez por vida del enlace («época» = enlace + desde cuándo):
 *    saludo, claves, lo pendiente (lo que antes hacía `onNotificationsEnabled`);
 *  - un enlace deja de estar listo o desaparece → se repasa poco después con la foto de TODOS los contactos (una dirección puede
 *    cambiar de contacto al identificarse: nunca se da por caída a mitad de ese cambio).
 */
import { BLE_STATES, _getContactByDeviceId, _hasNativeMethod, _isBLEContact, _normId, _normMac, _safeDispatchEvent, _safeNativeCall } from './ble_helpers.js';
import { baseCut } from './ble_base.js';

var RECONCILE_MS = 150;   // margen para juntar los avisos de un mismo cambio (el anónimo que pasa a contacto son dos avisos seguidos)
var OWN_CUT_MS = 5000;    // un enlace que la app acaba de mandar cortar no se vuelve a dar por listo mientras el corte llega
var BEAT_MS = 5000;       // latido al nativo mientras la app está a la vista (él da por dormida una app que lleva 15 s sin latir)
var LOST_NOTE_MS = 5000;  // cuánto vale el motivo de una pérdida para el repaso que la aplica
// Lo que el nativo dice de una pérdida que decidió él, para el registro (lo lee el desarrollador en el diagnóstico)
var LOST_TXT = { medio_muerto: 'medio muerto (no contesta la prueba de vida): el nativo lo cortó para rehacerlo', sin_respuesta: 'no contestó la primera prueba de vida: el nativo lo cortó', identidad: 'no probó ser de ese contacto: el enlace sigue, sin dueño' }; // i18n-ok: registro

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
    // paso 2: una dirección que NO probó ser de ese contacto (firma de pareja) no se le vuelve a apuntar mientras el nativo lo diga
    var failed = this._owner && this._owner._linkIdFail && this._owner._linkIdFail.get(_normMac(k));
    if (failed && v && _normId(v) === failed) return this;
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
    clearInterval(this._linkBeatT);
    this._linkBeatT = setInterval(function() { self._linkBeat(); }, BEAT_MS);
    this._linkBeat();
  },

  /** Latido: «mi app está a la vista y su JS corre». Con la app oculta no se late: el nativo contesta a los demás `aw: 0`. */
  _linkBeat() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'linkBeat')) return;
    _safeNativeCall(this.nativePlugin, 'linkBeat', {}).catch(function() {});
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
    // paso 2: un enlace que decía ser de un contacto y no lo probó: deja de ser SUYO en la app (nada de lo de ese contacto sale por él)
    if (/^a:/.test(nx)) {
      var macA = nx.slice(2), failed = _normId(s.idFail || '');
      if (/^nx[0-9a-z]{8}$/.test(failed) && links.length) {
        self._linkIdFail.set(macA, failed);
        if (self._linkOwner.has(macA)) self._linkOwner.set(macA, ''); // ya no es de nadie: si luego lo prueba, se le saluda
        if (_normId(self._macToNexoId.get(macA) || '') === failed) self._macToNexoId.delete(macA);
        if (self._nexoIdToMac.get(failed) === macA) self._nexoIdToMac.delete(failed);
      } else self._linkIdFail.delete(macA);
    } else links.forEach(function(e) { self._linkIdFail.delete(e.mac); });
    // el nativo no sabe de quién es y la app sí (lo recordaba de antes): se lo dice, y él vuelve a avisar ya con el contacto
    if (/^a:/.test(nx)) links.forEach(function(e) { var known = self._macToNexoId.get(e.mac); if (known) self._linkTellId(e.mac, known); });
    // paso 2: una pérdida que decidió el nativo (medio muerto, sin respuesta, identidad), una vez por pérdida
    var lostAt = Number(s.lostAt) || 0;
    if (lostAt && s.lostWhy && self._linkLostSeen.get(nx) !== lostAt) {
      var first = !self._linkLostSeen.has(nx) && !!seeded; // lo que ya venía en la foto al arrancar es historia, no una pérdida de ahora
      self._linkLostSeen.set(nx, lostAt);
      if (self._linkLostSeen.size > 300) self._linkLostSeen.delete(self._linkLostSeen.keys().next().value);
      if (!first) self._linkLost(nx, String(s.lostWhy));
    }
    // la ida y vuelta que midió el nativo, para las medidas de rendimiento (pasivo)
    if (s.rttMs >= 0 && s.awakeAt && self._linkRttAt.get(nx) !== s.awakeAt) {
      self._linkRttAt.set(nx, s.awakeAt);
      try { if (typeof window !== 'undefined' && window.nexoPerf) window.nexoPerf.record('rtt', s.rttMs); } catch (eP) {}
    }
    if (!links.length) { this._linkView.delete(nx); this._linkRttAt.delete(nx); } else this._linkView.set(nx, s);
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

  /** El nativo dio por perdido un enlace de ese contacto y dice por qué. El estado lo pone el repaso (`_linkReconcile`) con este motivo. */
  _linkLost(nx, why) {
    var isNx = /^nx[0-9a-z]{8}$/.test(nx);
    this._linkLostNote.set(nx, { why: why, t: Date.now() });
    if (this._linkLostNote.size > 100) this._linkLostNote.delete(this._linkLostNote.keys().next().value);
    console.warn('[BLEInterface] Enlace ' + nx + ' ' + (LOST_TXT[why] || why));
    // Como el «zombi» de antes: síntoma para el diagnóstico automático, solo si es un CONTACTO (una conexión de paso que no contesta
    // se suelta igual, pero no es un fallo que mandar al desarrollador) y solo cuando el enlace llegó a estar listo
    if (why === 'medio_muerto' && isNx && _isBLEContact(nx)) _safeDispatchEvent('nexo:diag:symptom', { kind: 'zombi', info: String(nx) });
  },

  _linkGain(e, nx, seeded) {
    var self = this, mac = e.mac, now = Date.now();
    if (self._cameraBlePaused) return;
    // «vida» de ESTE enlace (papel + dirección + desde cuándo está listo): lo de «una vez por enlace» se hace una vez por vida
    var fresh = self._linkEpoch.get(e.link) !== e.since;
    var st = self._deviceStates.get(mac);
    var deviceId = self._linkRawId(mac);
    var contact = _getContactByDeviceId(deviceId);
    var peer = self._macToNexoId.get(mac) || (contact ? _normId(contact.nexoId || contact.deviceUUID) : null) || (/^nx/.test(nx) ? nx : null);
    // paso 2: no probó ser ese contacto → para la app es un enlace sin dueño (aunque la libreta guarde esa dirección como suya)
    var idFail = self._linkIdFail.get(mac);
    if (idFail && peer && _normId(peer) === idFail) { peer = null; contact = null; }
    // la dirección ya está lista (por este enlace o por el del otro papel): solo se apunta la vida y el MTU…
    if (_isReady(st)) {
      self._linkEpoch.set(e.link, e.since); self._linkMtuSet(mac, e.mtu);
      // …salvo que el enlace haya cambiado de DUEÑO sin que la app llegara a verlo «no listo» (paso 2: un enlace sin identificar que
      // pasa a ser de un contacto y se verifica en menos de lo que tarda el repaso): a ese contacto aún no se le saludó ni se le
      // mandó lo pendiente
      var owner = self._linkOwner.get(mac);
      if (!(fresh && peer && owner !== undefined && owner !== _normId(peer))) return;
    }
    // el mismo enlace de antes, que la app acaba de mandar cortar: el corte está en camino, no se resucita
    if (!fresh && now - (self._linkCutAt.get(mac) || 0) < OWN_CUT_MS) return;
    self._linkCutAt.delete(mac);
    self._linkOwner.set(mac, peer ? _normId(peer) : '');
    if (self._linkOwner.size > 300) self._linkOwner.delete(self._linkOwner.keys().next().value);
    if (peer && !self._macToNexoId.get(mac)) { self._macToNexoId.set(mac, peer); if (!self._nexoIdToMac.get(peer)) self._nexoIdToMac.set(peer, mac); }
    if (!self.connectedDevices.has(deviceId)) self.connectedDevices.set(deviceId, { id: deviceId, name: (contact && contact.name) || '', direction: e.role === 'server' ? 'incoming' : 'outgoing', role: e.role, servicesReady: true, deviceUUID: peer });
    self._linkMtuSet(mac, e.mtu);
    self._setDeviceState(deviceId, BLE_STATES.READY_TO_CHAT, { role: e.role, notificationsEnabled: true, deviceUUID: peer, seeded: seeded || undefined });
    if (!fresh) return; // la misma vida del enlace (p. ej. cayó el otro papel de esa dirección): ya se saludó
    self._linkEpoch.set(e.link, e.since);
    // (3330: un enlace heredado ya no queda «sin comprobar»: el nativo lo ha seguido vigilando mientras la app no miraba)
    if (seeded) console.log('[BLEInterface] Conexión existente recuperada al arrancar:', deviceId, peer || '(sin id)', '(' + e.role + ')');
    try { self._resolveReadyToChat(deviceId); } catch (e1) {}
    try { self._processPendingMessages(deviceId); } catch (e2) {}
    if (peer) {
      self._notifyPeerReady(deviceId, peer);
      if (self.ackSystem && self.ackSystem.sendSessionSync) setTimeout(function() { try { self.ackSystem.sendSessionSync(deviceId, peer); } catch (e3) {} }, seeded ? 0 : 300);
      setTimeout(function() { try { self._resendPendingMessages(peer); } catch (e4) {} }, seeded ? 0 : 500);
    } else if (seeded && typeof self._askWhoIs === 'function') self._askWhoIs(deviceId); // 3263: heredado sin saber de quién es
    else if (typeof self._linkReadyUnknown === 'function') self._linkReadyUnknown(deviceId); // 3012: «Agregar»: preguntar quién es YA
    if (!seeded) self._lastPongTime.set(deviceId, now); // «última vez oído» de la app (para el tope y el desempate de repetidos)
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
      if (e) { self._setDeviceState(deviceId, BLE_STATES.CONNECTING, { role: e.role }); return; } // sigue conectado pero ya no listo (apagó su suscripción, o vuelve a verificarse)
      if (wasReady) {
        // paso 2: si lo cortó el nativo por medio muerto, se cuenta como corte nuestro (línea de base) y se reintenta como antes el «zombi»
        var nxG = _normId(self._macToNexoId.get(mac) || '') || ('a:' + mac), note = self._linkLostNote.get(nxG);
        var why = note && Date.now() - note.t < LOST_NOTE_MS ? note.why : '';
        console.log('[BLEInterface] Enlace ' + mac.slice(-4) + ': el nativo ya no lo tiene' + (why ? ' (' + why + ')' : ''));
        if (why === 'medio_muerto') baseCut(self, deviceId, 'zombi');
        self._onNativeDisconnected({ deviceId: deviceId, reason: why || 'vista' });
        // la reconexión sigue siendo la de siempre hasta el paso 3 (un reconector único en el nativo)
        if (why === 'medio_muerto' && typeof self._attemptAutoReconnect === 'function') setTimeout(function() { try { self._attemptAutoReconnect(deviceId); } catch (eR) {} }, 500);
      }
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
      // (3330: ya no hay enlaces «sin comprobar» al volver: el nativo no dejó de vigilarlos, y al pedir la foto repasa ya los callados)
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
  /** ¿La app del otro está despierta? true / false con enlace listo (lo dijo su última respuesta a la prueba de vida); null si no hay
   *  enlace listo. Un enlace listo con la app dormida NO se corta: lo que llega lo guarda y confirma su nativo. */
  btAwake(nx) { var s = this.linkSnap(nx); return s && s.state === 'LISTO' ? !!s.awake : null; },
  /** Ida y vuelta (ms) que midió el nativo en cada enlace listo: para las medidas de rendimiento. */
  linkRtts() { var out = []; this._linkView.forEach(function(s) { if (s && s.state === 'LISTO' && typeof s.rttMs === 'number' && s.rttMs >= 0) out.push(s.rttMs); }); return out; },
};
