import { motivoBt } from '../core/ruta/diag_v2.js'; // F-252
import { _hasNativeMethod, _normMac, _normId, _getContactByDeviceId, BLE_STATES, _getBLEContacts, _saveBLEContacts, _autoScanUnregister, _safeDispatchEvent, _autoScanRegister, _autoScanStart, _safeNativeCall } from './ble_helpers.js';
import { CODED_ONLY_MS, CODED_HOLD_MS, CODED_NEAR_RSSI, CODED_HOLD_NEAR_MS } from './ble_interface_shared.js';
// 3203: una ráfaga de desconexiones pide UN solo startAdvertising (ver _kickAdvertising)
const ADV_KICK_MS = 400, ADV_KICK_MAX_MS = 2000;
const ADV_KICK_LATE_MS = 100, ADV_KICK_LATE_N = 3; // S-21: el plazo sonó tarde (hilo parado) → se vuelve a esperar, como mucho 3 veces
// Métodos de BLEInterface: AVISOS DEL NATIVO: escaneo (lo que se encuentra), servidor listo, conexiones y desconexiones, estado de cada teléfono.
// Reestructuración 15-11: movidos TAL CUAL desde ble_interface.js, que los une a la clase (como métodos normales).
function _rdy(s) { return s === BLE_STATES.READY_TO_CHAT || s === BLE_STATES.NOTIFICATIONS_READY; }
export const bleNativeEvents = {

  _setupNativeScanListeners() {
    if (!this.nativePlugin) return;
    if (!_hasNativeMethod(this.nativePlugin, 'addListener')) return;
    var self = this;
    this._nativeDeviceFoundListener = this.nativePlugin.addListener('onDeviceFound', function(data) { self._onScanFound(data); });
    // 23-11 (multitud / EDC): con muchos teléfonos cerca el nativo junta los avisos del escaneo en una tanda (ScanBook.kt), los más
    // cercanos primero. Un contacto con algo esperando sigue llegando suelto y al momento (onDeviceFound).
    this._nativeDevicesFoundListener = this.nativePlugin.addListener('onDevicesFound', function(data) { self._onScanBatch(data && data.list); });
    this._nativeScanFailedListener = this.nativePlugin.addListener('onScanFailed', function(data) {
      self._onScanFailed(data);
    });
    // Ronda 2766: el nativo paró la búsqueda (a los 15 s): la app ya no busca (antes se quedaba en "buscando" y ninguna
    // búsqueda automática volvía a arrancar)
    // 3082: Bluetooth apagado/encendido por el usuario (Kotlin registerBluetoothStateReceiver)
    this._nativeBtStateListener = this.nativePlugin.addListener('onBluetoothStateChanged', function(data) {
      try { self._onBtState(data); } catch (e) {}
    });
    // M1c paso B: el único escáner del proceso arrancó o paró (lo pidiera la app, la bandeja o la búsqueda rápida): «buscando» en pantalla
    this._nativeScanStateListener = this.nativePlugin.addListener('onScanState', function(d) {
      try { if (d && d.on) { self._scanOn(true); } } catch (e) {}
    });
    this._nativeScanStoppedListener = this.nativePlugin.addListener('onScanStopped', function() {
      try { if (self.isScanning) { self.isScanning = false; self._autoScanActive = false; self.updateScanButton(); } } catch (e) {}
      try { if (typeof window.NEXO_findScanStopped === 'function') window.NEXO_findScanStopped(); } catch (e) {} // 3345: «Buscar a…» lo relanza
    });
  },

  // Una tanda de avisos del escaneo: se atiende por partes (40 y se cede el paso) para no trabar la pantalla con cientos de golpe
  _onScanBatch(list) {
    if (!Array.isArray(list) || !list.length) return;
    var self = this, i = 0;
    (function step() {
      var end = Math.min(list.length, i + 40);
      for (; i < end; i++) { try { self._onScanFound(list[i]); } catch (e) {} }
      if (i < list.length) setTimeout(step, 0);
    })();
  },

  _onScanFound(data, retried) {
    var self = this;
    try {
      var deviceId = data.deviceId || '';
      var name = data.name || '';
      if (!deviceId) return;
      // 3009 (diagnóstico S24 11-11 10:14, «el Bluetooth está lento»): cada teléfono con NEXO anuncia por DOS direcciones —la normal
      // (1M) y la de LARGO ALCANCE (LE Coded)— con el mismo código. La app se conectaba también a la de largo alcance de teléfonos que
      // estaban al lado (rssi -49/-63) y esas conexiones fallaban (133/147) tras 2–10 s cada una, una y otra vez, ocupando la cola de
      // conexiones de Android mientras la normal entraba en < 0,5 s. Si al mismo código se lo vio por la dirección normal hace < 20 s,
      // la copia de largo alcance se ignora (está cerca); si SOLO se ve por largo alcance (lejos de verdad), se usa como siempre.
      var advTok = String(data.nexoId || '');
      if (advTok) {
        var nowC = Date.now();
        self._seen1MTok = self._seen1MTok || new Map();
        if (!data.coded) {
          self._seen1MTok.set(advTok, nowC); if (self._seen1MTok.size > 300) self._seen1MTok.delete(self._seen1MTok.keys().next().value);
          if (self._codedOnly) self._codedOnly.delete(advTok); // se ve por la normal: está cerca
        }
        else if (nowC - (self._seen1MTok.get(advTok) || 0) < 20000) {
          self._codedSkipLog = self._codedSkipLog || new Map();
          if (nowC - (self._codedSkipLog.get(advTok) || 0) > 60000) { self._codedSkipLog.set(advTok, nowC); console.log('[BLEInterface] Copia de largo alcance (LE Coded) de un teléfono que está cerca: no me conecto por ahí (' + _normMac(deviceId).slice(-4) + ')'); }
          return;
        }
        // 3012 (registro del teléfono de Marcos, 11-11 13:45: «Agregar» tardó ~75 s): si la copia de largo alcance llegaba ANTES que
        // la normal (el orden es arbitrario), la 3009 la dejaba pasar → conexión que falla a los segundos y atasca la cola de
        // Android. Ahora una copia de largo alcance sin la normal ESPERA CODED_HOLD_MS: si en ese rato aparece la normal, se
        // descarta; si no (teléfono lejos de verdad, solo llega por largo alcance), se usa — y las siguientes ya sin esperar.
        else if (!data._codedOk) {
          self._codedOnly = self._codedOnly || new Map();
          if (nowC - (self._codedOnly.get(advTok) || 0) > CODED_ONLY_MS) {
            self._codedHold = self._codedHold || new Map();
            if (!self._codedHold.has(advTok)) {
              self._codedHold.set(advTok, setTimeout(function() {
                self._codedHold.delete(advTok);
                if (Date.now() - (self._seen1MTok.get(advTok) || 0) < 20000) return; // apareció por la normal: está cerca
                self._codedOnly.set(advTok, Date.now()); if (self._codedOnly.size > 300) self._codedOnly.delete(self._codedOnly.keys().next().value);
                self._onScanFound(Object.assign({}, data, { _codedOk: true }), retried);
              }, typeof data.rssi === 'number' && data.rssi >= CODED_NEAR_RSSI ? CODED_HOLD_NEAR_MS : CODED_HOLD_MS)); // F-17 S4: señal fuerte = cerca → espera más a la normal
            }
            return;
          }
        }
      }
      // Ronda 2755: código rotativo → NEXO ID del contacto, o NEXO anónimo (relay.noteAnon) y nada más
      var nexoId = self._ridFound(data, retried);
      if (nexoId === null) return;
      if (self._cameraBlePaused) {
        console.log('[BLEInterface] Scan event ignorado (cámara pausada):', deviceId);
        return;
      }
      var nd = _normMac(deviceId);
      var nx = _normId(nexoId);
      // S4 (seguridad 3341, P-6): el anuncio solo dice «visto cerca» (su NEXO ID o su código lo repite cualquiera). A quien se llama lo
      // decide el nativo con `_linkSeenTell` (abajo); el mapa dirección↔contacto de un contacto CON clave solo lo escribe la prueba
      // (_linkProof). Sin clave (no contacto / primer contacto) queda como pista si nada lo tenía apuntado.
      if (nd && nx && !self._macToNexoId.get(nd) && !self._nexoIdToMac.get(nx) && !self._contactKey(nx)) self._pairSet(nd, nx);
      if (nx && self.relay) self.relay.noteSeen(nx, deviceId, data.rssi);
      // paso 3: el contacto reconocido en esta dirección está cerca: se lo digo al nativo, que es quien llama (y sabe si se le quiere)
      if (nx && /^nx[0-9a-z]{8}$/.test(nx)) self._linkSeenTell(deviceId, nx, data.rssi, !!data.coded);
      self.onDeviceFound({ id: deviceId, name: name, rssi: data.rssi, nexoId: nexoId });
      if (nx && typeof self._strangerSeen === 'function') self._strangerSeen(deviceId, nx); // 12-12: sin nombre → se le pregunta
    } catch (e) {}
  },

  _setupNativeServerReadyListener() {
    if (!this.nativePlugin) return;
    if (!_hasNativeMethod(this.nativePlugin, 'addListener')) return;
    var self = this;
    this._nativeServerReadyListener = this.nativePlugin.addListener('onServerReady', function(data) {
      try { console.log('[BLEInterface] onServerReady:', data); } catch (e) {}
    });
    // 3129: la app se abrió (o volvió) con un enlace de invitación (InviteLink.kt ya validó dirección, ID y código)
    this._nativeInviteListener = this.nativePlugin.addListener('onInviteLink', function(data) {
      try { console.log('[INVITE] abierto con una invitación de ' + String((data && data.id) || '').toUpperCase()); self._pendingInvite = { id: data && data.id, code: (data && data.code) || '', name: (data && data.name) || '', x: (data && typeof data.x === 'string' && /^\d{80}\.\d{39}$/.test(data.x)) ? data.x : '' }; _safeDispatchEvent('nexo:invite', self._pendingInvite); } catch (e) {}
    });
  },

  _setupNativeConnectionListeners() {
    if (!this.nativePlugin) return;
    if (!_hasNativeMethod(this.nativePlugin, 'addListener')) return;
    var self = this;
    this._nativeDeviceConnectedListener = this.nativePlugin.addListener('onDeviceConnected', function(data) {
      try {
        var deviceId = data.deviceId || '';
        if (!deviceId) return;
        var nd = _normMac(deviceId);
        var peerUUID = null;
        var contact = _getContactByDeviceId(deviceId);
        if (contact) peerUUID = contact.nexoId || contact.deviceUUID;
        var displayName = data.name || (contact ? contact.name : null) || '';
        self.connectedDevices.set(deviceId, { id: deviceId, name: displayName, direction: data.direction || 'outgoing', role: data.role || 'client', servicesReady: data.servicesReady || false, deviceUUID: peerUUID });
        // paso 1: «conectado» NO es «listo» (tampoco el que entra a nuestro servidor: hasta que se suscribe no se le puede contestar).
        // Listo lo marca solo la vista, cuando lo dice el nativo (ble_link_view.js). Si esa dirección ya tenía un enlace listo (el otro
        // papel), su estado no se toca.
        var stNow = self._getDeviceState(deviceId);
        if (stNow.state !== BLE_STATES.READY_TO_CHAT && stNow.state !== BLE_STATES.NOTIFICATIONS_READY) self._setDeviceState(deviceId, BLE_STATES.CONNECTING, { direction: data.direction, role: data.role, deviceUUID: peerUUID });
        // S4 (P-6): «conectado» tampoco prueba quién es; el contacto sale de la libreta por esta dirección, que solo apunta la prueba
        if (peerUUID && nd && !self._macToNexoId.get(nd) && !self._nexoIdToMac.get(_normId(peerUUID)) && !self._contactKey(peerUUID)) self._pairSet(nd, peerUUID);
        if (peerUUID) {
          var contacts = _getBLEContacts();
          var idx = contacts.findIndex(function(c) { return _normId(c.nexoId || c.deviceUUID) === _normId(peerUUID); });
          if (idx >= 0) { contacts[idx].online = true; contacts[idx].lastSeen = Date.now(); contacts[idx].deviceId = deviceId; _saveBLEContacts(contacts); } // F-3b: su fila la repinta aro_camino.js, no la lista entera
          _autoScanUnregister(peerUUID);
        }
        _safeDispatchEvent('nexo:ble:deviceConnected', { deviceId: deviceId, deviceUUID: peerUUID, name: displayName });
        // 3012: alguien desconocido se conectó a este teléfono (lado servidor) con «Agregar» abierto: preguntarle quién es
        // (0,6 s: lo que tarda el otro en poder recibir; _linkReadyUnknown insiste una vez más si no contesta)
        if (!peerUUID && data.role === 'server' && typeof self._linkReadyUnknown === 'function') setTimeout(function() { try { self._linkReadyUnknown(deviceId); } catch (e) {} }, 600);
        if (peerUUID) {
          setTimeout(function() {
            var st = self._getDeviceState(deviceId);
            if (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY) {
              self._notifyPeerReady(deviceId, peerUUID);
              self._processPendingMessages(deviceId);
              try { self._avisar(peerUUID, 'nativo_enlace'); } catch (e) {}
            }
          }, 1500);
        }
        setTimeout(function() {
          // paso 2: solo por un enlace LISTO (verificado). Antes salía a los 2 s de conectar, estuviera listo o no: por un enlace
          // que no llega a verificarse (la copia de largo alcance del 26-11, un proceso congelado) la app no debe escribir nada
          var st2 = self._getDeviceState(deviceId);
          if (st2.state !== BLE_STATES.READY_TO_CHAT && st2.state !== BLE_STATES.NOTIFICATIONS_READY) return;
          if (self.ackSystem && self.ackSystem.sendSessionSync && peerUUID) {
            self._linkGreetSync(deviceId, peerUUID);
          }
        }, 2000);
      } catch (e) {}
    });

    this._nativeDeviceDisconnectedListener = this.nativePlugin.addListener('onDeviceDisconnected', function(data) { self._onNativeDisconnected(data); });
  },

  // 3250: el manejo de «enlace desconectado», aparte para poder usarlo también al apagarse el Bluetooth (ble_connections._onBtState)
  _onNativeDisconnected(data) {
    var self = this;
      try {
        var deviceId = (data && data.deviceId) || '';
        if (!deviceId) return;
        // Si la desconexión es por pausa de cámara, no limpiar mapeos ni lanzar eventos de "offline"
        var camTarde = !self._cameraBlePaused && self._camSoltadas && (self._camSoltadas.get(_normMac(deviceId)) || 0) > Date.now();
        if (self._cameraBlePaused || camTarde) {
          if (camTarde) self._camSoltadas.delete(_normMac(deviceId));
          console.log('[BLEInterface] Desconexión causada por pausa de cámara' + (camTarde ? ' (llegó tras reanudar)' : '') + ':', deviceId);
          self.connectedDevices.delete(deviceId);
          self._setDeviceState(deviceId, BLE_STATES.DISCONNECTED);
          return;
        }
        var peerUUID = null;
        var contact = _getContactByDeviceId(deviceId);
        if (contact) peerUUID = contact.nexoId || contact.deviceUUID;
        // ESPERAS ETERNAS (diag. S24 04-12 19:13, «Enlace ? (40c5)»): la libreta guarda UNA dirección por contacto y Android la rota, así
        // que el enlace caído casi nunca es la dirección guardada: salía «?» y, sin dueño, no se apuntaba la pérdida → con el S23 sin
        // internet y 3 archivos suyos sin ✓✓ NO arrancaba su búsqueda Bluetooth (arrancó 34 s después, al escribirle). De quién es la
        // dirección lo sabe la app por el enlace mismo (kx, prueba de vida del nativo: _macToNexoId); si es de un contacto, cuenta.
        var mapNx = _normId(self._macToNexoId.get(_normMac(deviceId)) || '');
        var lostNx = peerUUID ? null : (/^nx[0-9a-z]{8}$/.test(mapNx) && _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === mapNx; }) ? mapNx : null);
        // Ronda 2760: al diagnóstico (con la dirección: puede haber varios enlaces con el mismo contacto)
        // 07-12 (diag. S24 3239 14:58): la hora REAL del corte (evAt del nativo) por contacto, para el vigilante de caminos (calidad_live:
        // un corte de cuando la app estaba detrás no es un cambio de ahora) y en el registro si llegó tarde (sin ella no se sabía cuándo fue)
        var evAt = Number(data.evAt) || 0, tardeS = evAt > 0 ? Math.round((Date.now() - evAt) / 1000) : 0;
        var cutNx = _normId(peerUUID || lostNx || mapNx || '');
        if (evAt > 0 && /^nx[0-9a-z]{8}$/.test(cutNx)) { self._bleCutAt = self._bleCutAt || new Map(); self._bleCutAt.set(cutNx, evAt); if (self._bleCutAt.size > 300) self._bleCutAt.delete(self._bleCutAt.keys().next().value); }
        if (/^nx[0-9a-z]{8}$/.test(cutNx)) { self._bleMotivo = self._bleMotivo || new Map(); var mAnt = self._bleMotivo.get(cutNx), mNue = motivoBt(data); if (!mAnt || !/^sin_código/.test(mNue)) self._bleMotivo.set(cutNx, mNue); if (self._bleMotivo.size > 100) self._bleMotivo.delete(self._bleMotivo.keys().next().value); } // F-252: por qué, para ENL-
        console.log('[BLEInterface] Enlace ' + (peerUUID || lostNx || '?') + ' (' + _normMac(deviceId).slice(-4) + ') desconectado' + (data.reason ? ': ' + data.reason : '') + (tardeS >= 2 ? ' (cortado hace ' + tardeS + ' s: llegó tarde, app detrás)' : '')); // i18n-ok: registro
        // 3068 (diagnóstico automático S24 13-11 15:04, recién actualizado: «enlace_abre_cierra» con el Motorola, su app cerrada): solo
        // cuenta como «abre y cierra» un enlace que llegó a estar LISTO (peerReady). Los intentos «sin servicio» (no_service y su eco
        // sin motivo ~1 s después) nunca abrieron nada: los frena la pausa por no_service y ya salen en el diagnóstico; contarlos
        // aquí daba la alarma cada vez que el otro tiene la app cerrada (y tras reiniciar la app, que vuelve a probar 4 veces).
        var flapNx = peerUUID || self._macToNexoId.get(_normMac(deviceId));
        if (typeof self._noteLinkFlap === 'function' && flapNx && data.reason !== 'bt_off' && self._notifiedPeers.has(_normMac(deviceId) + ':' + _normId(flapNx))) self._noteLinkFlap(flapNx, 'desconexion', Number(data.evAt) || 0); // 3020; 28-11: con la hora real del corte
        self.connectedDevices.delete(deviceId);
        self._setDeviceState(deviceId, BLE_STATES.DISCONNECTED);
        // Fase 2 de Bluetooth, paso 3: aquí la app cancelaba la reconexión del nativo cuando el otro cortaba un enlace repetido
        // («cortado por el otro», 3167b/3168). Ya no hay nada que cancelar: el nativo no reabre por su cuenta y los repetidos los
        // resuelve una regla que los dos teléfonos calculan igual (LinkDial: se queda el enlace que abrió el NEXO ID menor).
        // 3265 (vivoarriba.js con la fase 2): el freno de 15 s del «quién soy» (kx) es por CONEXIÓN; si el enlace se cae y vuelve antes de
        // 15 s, el otro lado se quedaba sin saber de quién era el enlace nuevo («Enlace ? …») y no reenviaba lo pendiente
        if (self._kxSentAt) { var kxM = _normMac(deviceId); delete self._kxSentAt[kxM]; delete self._kxSentAt[kxM + ':rq']; }
        self._heardAt.delete(deviceId);
        // 3283 (diagnóstico automático S24 22-11 14:56, build 3117, «6 desconexiones en 10 min» con el vivo): con una dirección distinta
        // de la guardada en su contacto («Enlace ? …») la marca «llegó a estar listo» no se borraba y cada reintento fallido o aviso
        // repetido contaba como otra caída. Se borra también por el NEXO ID de la dirección (flapNx).
        var notiNx = peerUUID || flapNx;
        if (notiNx) { var key = _normMac(deviceId) + ':' + _normId(notiNx); self._notifiedPeers.delete(key); }
        if (peerUUID) {
          var contacts = _getBLEContacts();
          var idx = contacts.findIndex(function(c) { return _normId(c.nexoId || c.deviceUUID) === _normId(peerUUID); });
          if (idx >= 0) { contacts[idx].online = false; _saveBLEContacts(contacts); }
          // (paso 3: la racha de «sin servicio» y su pausa las lleva el nativo —LinkMemory, regla B16—; la app las lee en la foto)
          self._markPeerLost(peerUUID);
          _autoScanRegister(peerUUID);
          _autoScanStart();
        } else if (lostNx && !(typeof self._bleReadyFor === 'function' && self._bleReadyFor(lostNx))) self._markPeerLost(lostNx); // sin otro enlace listo con él: si tiene algo pendiente, se le busca ya
        // F-187 (btcorte.js): los textos que esperaban su acuse por este enlace no lo esperan más si el contacto tiene otro camino
        if (cutNx && self.ackSystem && typeof self.ackSystem._btCaido === 'function' && !(typeof self._bleReadyFor === 'function' && self._bleReadyFor(cutNx))) self.ackSystem._btCaido(deviceId, cutNx);
        if (self.l2Fast) self.l2Fast.sinEnlace(); // F-6: lo que esperaba turno en el canal rápido con él
        if (self.relay) self.relay.onLinkChange();
        _safeDispatchEvent('nexo:ble:deviceDisconnected', { deviceId: deviceId, deviceUUID: peerUUID });
        if (self.isAdvertising) self._kickAdvertising(); // 3203: agrupado (una ráfaga de desconexiones = un solo startAdvertising)
      } catch (e) {}
  },

  // 3203 (diagnóstico de Roberto, Motorola edge 40 neo 3087, 17-11 09:32): al volver a la app, 24 «[ADVERTISING] startAdvertising»
  // seguidos en el mismo milisegundo (09:32:04.155–.182): uno por cada desconexión que se acumuló con la app en segundo plano (llegan
  // todas de golpe al volver; 21 eran del mismo teléfono sin identificar). Las peticiones de una ráfaga se juntan: sale UNA,
  // ADV_KICK_MS después de la última (como mucho ADV_KICK_MAX_MS después de la primera), y con el estado de ese momento (el último
  // pedido gana: si entre tanto se dejó de anunciar, no se pide). Una desconexión suelta sigue pidiéndolo (no se pierde el reinicio).
  _kickAdvertising() {
    var self = this, now = Date.now();
    var k = self._advKick || (self._advKick = { first: now, t: null });
    if (k.t) clearTimeout(k.t);
    var ms = Math.max(0, Math.min(ADV_KICK_MS, k.first + ADV_KICK_MAX_MS - now));
    k.t = setTimeout(function() {
      // S-21: si el hilo estuvo parado, este plazo vencido corre ANTES que las desconexiones aún en cola: se espera otra vez para
      // que entren en el mismo pedido (salían dos). El pedido no se pierde: a la 3.ª sale igual.
      if ((k.late || 0) < ADV_KICK_LATE_N && Date.now() - now - ms >= ADV_KICK_LATE_MS) { k.late = (k.late || 0) + 1; k.first = Date.now(); k.t = null; self._kickAdvertising(); return; }
      self._advKick = null;
      if (self.isAdvertising && self.nativePlugin && _hasNativeMethod(self.nativePlugin, 'startAdvertising')) _safeNativeCall(self.nativePlugin, 'startAdvertising', {}).catch(function() {});
    }, ms);
  },

  _setupNativeStateListeners() {
    if (!this.nativePlugin) return;
    if (!_hasNativeMethod(this.nativePlugin, 'addListener')) return;
    var self = this;
    this._nativeServicesReadyListener = this.nativePlugin.addListener('onServicesReady', function(data) {
      try {
        var deviceId = data.deviceId || '';
        if (!deviceId) return;
        var stSv = self._getDeviceState(deviceId);
        if (stSv.state !== BLE_STATES.READY_TO_CHAT && stSv.state !== BLE_STATES.NOTIFICATIONS_READY) self._setDeviceState(deviceId, BLE_STATES.DISCOVERING_SERVICES, { servicesReady: true });
        var device = self.connectedDevices.get(deviceId);
        if (device) { device.servicesReady = true; self.connectedDevices.set(deviceId, device); }
        // paso 1: fuera el «listo a los 3 s aunque la suscripción no llegue» (era un enlace por el que no se oía nada): listo = lo dice el nativo
      } catch (e) {}
    });

    // paso 1: lo que hacía aquí «onNotificationsEnabled» (marcar listo, saludar, mandar lo pendiente) lo hace la vista al recibir del
    // nativo que el enlace está listo (ble_link_view.js `_linkGain`), igual para los enlaces que abrimos y para los que nos abren.

    this._nativeConnectionFailedListener = this.nativePlugin.addListener('onConnectionFailed', function(data) {
      try {
        var deviceId = data.deviceId || '';
        if (!deviceId) return;
        self._setDeviceState(deviceId, BLE_STATES.ERROR, { lastError: data.reason });
      } catch (e) {}
    });
    // E1 cambio de caminos (CAMBIO_CAMINOS_PLAN §1): la señal del enlace abierto, cada 10 s (calidad_live.js)
    this._nativeLinkRssiListener = this.nativePlugin.addListener('onLinkRssi', function(data) {
      try { if (self.calidad) self.calidad.bleRssi(data || {}); } catch (e) {}
    });
  },

  _setDeviceState(deviceId, state, meta) {
    meta = meta || {};
    if (!deviceId) return;
    var stateObj = Object.assign({}, meta, { state: state, timestamp: Date.now() });
    // 3081: cuánto tarda una conexión Bluetooth en quedar lista (desde «conectando» hasta lista para hablar), para el diagnóstico
    var prevC = this._deviceStates.get(_normMac(deviceId));
    if (!/^(lan|net|wd|gw)/i.test(String(deviceId)) && (!prevC || prevC.state !== state) && typeof window !== 'undefined' && typeof window.NEXO_tConn === 'function') { try { window.NEXO_tConn(this, _normMac(deviceId), state); } catch (e) {} } // D1: flujo T de la conexión
    if (!/^(lan|net)/i.test(String(deviceId))) {
      if (state === BLE_STATES.CONNECTING) stateObj.connAt = (prevC && prevC.state === BLE_STATES.CONNECTING && prevC.connAt) || Date.now();
      else if (prevC && prevC.connAt && (state === BLE_STATES.READY_TO_CHAT || state === BLE_STATES.NOTIFICATIONS_READY)) { try { if (typeof window.NEXO_noteConnect === 'function') window.NEXO_noteConnect('bluetooth', Date.now() - prevC.connAt); } catch (e) {} }
      else if (prevC && prevC.connAt && state !== BLE_STATES.DISCONNECTED) stateObj.connAt = prevC.connAt;
    }
    // 3262: cuándo se abrió ESTE enlace (se conserva entre sus cambios de estado; al caerse se olvida). El desempate de enlaces
    // repetidos del mismo papel se queda con el más reciente (antes miraba `since`, que nadie ponía: siempre 0)
    if (state !== BLE_STATES.DISCONNECTED && state !== BLE_STATES.ERROR) {
      var sameLife = !!(prevC && prevC.openedAt && prevC.state !== BLE_STATES.DISCONNECTED && prevC.state !== BLE_STATES.ERROR);
      stateObj.openedAt = sameLife ? prevC.openedAt : Date.now();
      if (sameLife && prevC.greeted && _rdy(prevC.state) && _rdy(state)) stateObj.greeted = prevC.greeted; // M3b: el saludo de sincronía ya hecho en esta vida del enlace
    }
    // 3027: el papel del enlace (cliente/servidor) se conserva entre cambios de estado del MISMO enlace (lo usa el dedup
    // para desempatar igual que el otro teléfono); al desconectarse se olvida
    if (!('role' in meta) && state !== BLE_STATES.DISCONNECTED) {
      var prevSt = this._deviceStates.get(_normMac(deviceId));
      if (prevSt && prevSt.role && prevSt.state !== BLE_STATES.DISCONNECTED) stateObj.role = prevSt.role;
    }
    // FIX v6.1.3: clave normalizada; los eventos nativos traen 'AA:BB:..' y el mapeo NXID->MAC 'aabb..'
    this._deviceStates.set(_normMac(deviceId), stateObj);
  },

  // M3b (CALIDAD_CAMINOS.md, 03-12): la comparación de sesión («ss») al quedar listo un enlace sale UNA vez por vida del enlace y
  // contacto. Antes salía dos veces en cada conexión (la vista del enlace a los 0,3 s y onDeviceConnected a los 2 s) y otra vez a cada
  // enlace listo al volver a la app, además de la de chat_nav (que sí tiene la calma de 2 min con el chat igual): por Bluetooth lento
  // cada «ss» repetido despierta al otro y gasta escrituras. Volver a la app ya no saluda aquí: lo hace chat_nav._syncAllOnResume.
  _linkGreetSync(deviceId, nexoId) {
    var nx = _normId(nexoId), st = deviceId ? this._deviceStates.get(_normMac(deviceId)) : null;
    if (!nx || !st || !this.ackSystem || typeof this.ackSystem.sendSessionSync !== 'function') return false;
    if (st.greeted === nx) return false;
    st.greeted = nx;
    this.ackSystem.comparaSiToca(deviceId, nx); // F-80b: solo si en esta apertura aún no se comparó con él
    try { if (this.calidad && typeof this.calidad.avisarEst === 'function') this.calidad.avisarEst(nx, false); } catch (e) {} // P1: mi estado, una vez por enlace
    return true;
  },

  _getDeviceState(deviceId) {
    if (!deviceId) return { state: BLE_STATES.DISCONNECTED };
    return this._deviceStates.get(_normMac(deviceId)) || { state: BLE_STATES.DISCONNECTED };
  },
};
