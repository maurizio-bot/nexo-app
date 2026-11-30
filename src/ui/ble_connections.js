/**
 * NEXO — Conexiones Bluetooth (métodos de BLEInterface sacados de ble_interface.js en la ronda 2752, sin cambios):
 * supervisor de enlaces, pings, reconexión, búsqueda de contactos perdidos, teléfonos encontrados al escanear y
 * esperar a que un enlace esté listo.
 */
import { t } from './i18n.js';
import { BLE_STATES, _getBLEContacts, _showToast, _netNx, _lanNx, _getContactByDeviceId, _getContactByUUID, _hasNativeMethod, _isBLEContact, _isResendable, _normId, _normMac, _safeDispatchEvent, _safeNativeCall, _vNx, _vaultLoadMessages, _wakeShouldFire, _wakeAdvance, _wakeNewEntry, WAKE_GIVEUP_MS, _isQuietHidden, _isPathDev } from './ble_helpers.js';
import { noteHelp as _gwNoteHelp } from '../net/gw_helpers.js';
import { BLE_CONN_SCAN } from './ble_conn_scan.js';
import { baseTick } from './ble_base.js';

// 3099: con una transferencia en curso la re-búsqueda de contactos perdidos se aplaza, pero como mucho esto seguido: luego una vuelta
var SCAN_HOLD_MAX_MS = 180000;

const _BLE_CONNECTION_METHODS_BASE = {
  _startConnectionSupervisor() {
    var self = this;
    if (self._supervisorTimer) { clearInterval(self._supervisorTimer); self._supervisorTimer = null; }
    self._supervisorTimer = setInterval(function() { self._runSupervisorCycle(); }, self._supervisorIntervalMs);
    console.log('[BLEInterface] Supervisor iniciado');
    if (self.relay) self.relay.start();
    if (self.fenix) self.fenix.init();
    if (self.lan) self.lan.init();
    if (self.net) self.net.init();
    // 3013: aviso cuando Wi-Fi Direct no puede usarse por tener el Wi-Fi apagado (aquí o en el otro teléfono)
    if (self.wifiDirect && !self._wdOffListener && typeof window !== 'undefined') {
      self._wdOffListener = function(e) {
        var big = !!(e && e.detail && e.detail.big);
        if (big) { _showToast((e.detail.peer)
          ? t('wd_wifi_off_peer_big', 'Pídele que encienda el Wi-Fi (no hace falta red); el archivo se manda solo al encenderlo.')
          : t('wd_wifi_off_me_big', 'Enciende tu Wi-Fi (no hace falta red); el archivo se manda solo al encenderlo.'), 'warn'); return; }
        _showToast((e && e.detail && e.detail.peer)
          ? t('wd_wifi_off_peer', 'El otro teléfono tiene el Wi-Fi apagado: se envía por Bluetooth (más lento).')
          : t('wd_wifi_off_me', 'Wi-Fi apagado: se envía por Bluetooth (más lento). Enciende el Wi-Fi —no hace falta red— para enviar rápido.'), 'warn');
      };
      window.addEventListener('nexo:wd:wifiOff', self._wdOffListener);
    }
    if (self.wifiDirect) self.wifiDirect.init().then(function(st) {
      // Los ya conectados aún no sabían que tenemos Wi-Fi Direct: repetir el kx con wd:1
      if (st && st.supported) self._deviceStates.forEach(function(v, k) {
        if (v.state === BLE_STATES.READY_TO_CHAT || v.state === BLE_STATES.NOTIFICATIONS_READY) self._sendKx(k, false, true);
      });
    });
  },

  _stopConnectionSupervisor() {
    if (this._supervisorTimer) { clearInterval(this._supervisorTimer); this._supervisorTimer = null; }
  },

  _hasActiveFileTransfer(deviceId) {
    try {
      if (!this.ackSystem) return false;
      if (typeof this.ackSystem.hasActiveTransfer === 'function') {
        return this.ackSystem.hasActiveTransfer(deviceId);
      }
      // Fallback: mirar si hay outgoing transfers pendientes
      if (typeof this.ackSystem.getOutgoingTransfers === 'function') {
        var outs = this.ackSystem.getOutgoingTransfers(deviceId);
        return outs && outs.length > 0;
      }
    } catch (e) {}
    return false;
  },

  _runSupervisorCycle() {
    var self = this;
    baseTick(self); // fase 2, paso 0: línea de base (solo cuenta)
    try { if (self.ackSystem && typeof self.ackSystem.upgradeAll === 'function') self.ackSystem.upgradeAll('repaso'); } catch (e) {} // 3080
    // Build 2967 (Fase A, entrega offline): tocar (wake FCM) a los contactos con PENDIENTES, ANTES de la compuerta de abajo
    // (que corta si no hay enlaces vivos — justo el caso offline). El propio tick tiene su freno de 30 s.
    self._tickWakePending(); try { self._pushAckKeysIfChanged(); self._linkWantsTick(); } catch (e) {} // 16b: claves de firma del ✓✓ nativo al día (contacto nuevo, clave aceptada)
    // Fase 2 de Bluetooth: aquí estaban el vigilante de pings de la app (paso 2: la prueba de vida es del nativo) y, paso 3, el
    // repaso del tope de enlaces y el cierre de enlaces repetidos: los decide el nativo (LinkDial / LinkCap), con una sola regla.
    // A la app le queda decir a quién QUIERE enlazado (`_linkWantsTick`, arriba).
  },

  // 3020 (diagnóstico más claro): un enlace Bluetooth que se abre y se cierra en bucle con el mismo contacto es un síntoma
  // (S24 12-11: conectar/cerrar «repetido» cada ~60 s). Cuenta cierres por contacto en 10 min: 6 desconexiones o 3 cierres
  // por repetido → diagnóstico automático (como mucho uno cada 30 min por contacto; los límites globales siguen aparte).
  // 28-11: «at» = hora REAL del corte (evAt del nativo): los avisos que el WebView recibe juntos al volver de segundo plano son de
  // horas distintas y no deben sumar como caídas en los últimos 10 min (diagnóstico S24 3172: 6 «desconectado» en 15 ms).
  _noteLinkFlap(nexoId, why, at) {
    var nx = _normId(nexoId); if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    var now = Date.now(), key = nx + '|' + why;
    var t0 = (typeof at === 'number' && at > 0 && at <= now) ? at : now;
    if (now - t0 >= 600000) return;
    this._flapLog = this._flapLog || new Map(); this._flapSaid = this._flapSaid || new Map();
    var arr = (this._flapLog.get(key) || []).filter(function(t) { return now - t < 600000; });
    arr.push(t0); this._flapLog.set(key, arr);
    var need = why === 'repetido' ? 3 : 6;
    if (arr.length >= need && now - (this._flapSaid.get(nx) || 0) > 1800000) {
      this._flapSaid.set(nx, now);
      _safeDispatchEvent('nexo:diag:symptom', { kind: 'enlace_abre_cierra', info: nx + ' ' + arr.length + ' ' + (why === 'repetido' ? 'cierres por enlace repetido' : 'desconexiones') + ' en 10 min' });
    }
  },

  // Build 2967 (Fase A, docs/CONTRATOS_ENTREGA_OFFLINE_FASE_AB.md): un contacto con PENDIENTES a quien no alcanzamos por
  // ningún enlace recibe el «toque» FCM con freno creciente, hasta que despierte o hasta el techo (→ PASSIVE: deja de tocar
  // activo; el ⏳ del mensaje pendiente queda igual, y al abrir su chat se re-dispara como siempre). El calendario y la
  // rendición son funciones PURAS (ble_helpers, testeadas). Alta de contactos: _noteWakePending (desde el flush de pendientes
  // y desde el envío que queda «en espera»). Nunca re-cifra ni toca el nativo.
  _noteWakePending(nexoId) {
    var nx = _normId(nexoId);
    if (!nx || !/^nx[0-9a-z]{8}$/.test(nx)) return; // solo contactos (NEXO ID); un grupo u otro id no tiene a quién tocar
    if (!this._pendingWake) this._pendingWake = new Map();
    if (!this._pendingWake.has(nx)) this._pendingWake.set(nx, _wakeNewEntry(Date.now())); // preserva el existente (incl. PASSIVE)
  },

  _tickWakePending() {
    var self = this;
    if (!self._pendingWake || self._pendingWake.size === 0) return;
    var now = Date.now();
    if (now - (self._lastWakeTick || 0) < 30000) return; // freno: a lo sumo cada 30 s (no por cada tick de 6 s del supervisor)
    self._lastWakeTick = now;
    self._pendingWake.forEach(function(entry, nx) {
      var via = (typeof self.linkOf === 'function') ? self.linkOf(nx) : null;
      if (via === 'wifi') { self._pendingWake.delete(nx); return; } // Wi-Fi comprobado: su app contestó → lo entrega el camino normal
      // 3088 (idea del dueño 14-11: «cada mensaje a un teléfono dormido lleva su despertador hasta que haya confirmación»): con un
      // enlace Bluetooth o internet que PARECE vivo, la app del otro puede estar dormida (el vivo del 14-11: Bluetooth sano, nativo
      // contestando, 40 min sin confirmar y sin nadie que lo despertara). Ya no sale de la lista por verse alcanzable: sale cuando
      // no queda nada suyo sin confirmar desde hace un rato; mientras, se le sigue tocando con el mismo freno creciente.
      var reach = (via === 'bluetooth' || via === 'internet');
      var d = _wakeShouldFire(entry, now, WAKE_GIVEUP_MS);
      if (d === 'wait') return;
      if (d === 'passive') {
        if (!entry.passive) { entry.passive = true; console.log('[WAKE] ' + nx + ' → PASSIVE (rendido tras ' + entry.attempt + ' toques / tope de tiempo); se entrega al verlo o al abrir su chat'); }
        return;
      }
      // d === 'fire': antes de tocar, confirmar que SIGUE habiendo pendientes (si ya se entregaron por otro camino —buzón+ack
      // con el otro en 2.º plano, Jump— no hay a quién despertar y la entrada se va sola). Asíncrono (lee la bóveda) y raro.
      var stillP = reach ? (typeof self._wakeStuckPending === 'function' ? self._wakeStuckPending(nx) : Promise.resolve(false)) : self._wakeStillPending(nx);
      stillP.then(function(still) {
        if (!self._pendingWake || self._pendingWake.get(nx) !== entry) return; // la entrada cambió mientras tanto
        if (!still) { self._pendingWake.delete(nx); console.log('[WAKE] ' + nx + (reach ? ' alcanzable y sin nada atascado: fin del toque' : ' ya no tiene pendientes: fin del toque')); return; } // i18n-ok: registro
        // con enlace aparente, el toque va igual (why): su app no confirma
        var fired = (typeof self._wakeSleepingPeer === 'function') ? self._wakeSleepingPeer(nx, reach ? 'sin confirmar' : undefined) : null;
        if (fired === 'waking') {
          self._pendingWake.set(nx, _wakeAdvance(entry, now, Math.random()));
          console.log('[WAKE] toque a ' + nx + ' (intento ' + (entry.attempt + 1) + (reach ? ', enlace ' + via + ' pero sin confirmar' : ', por pendientes') + ')'); // i18n-ok: registro
        } else if (fired === 'wifi' || fired === 'bluetooth' || fired === 'internet') {
          self._pendingWake.delete(nx); // se volvió alcanzable justo al tocar
        } // else (falsy): no se pudo tocar (sin token/internet) → se reintenta en el próximo tick, sin avanzar el backoff
      });
    });
  },

  // 3088: con un enlace que parece vivo, ¿hay algo suyo (que vaya a LEER) sin confirmar desde hace más de WAKE_STUCK_MS? Mira los
  // mensajes propios del chat en estado pendiente/enviando/enviado (sin ✓✓). Sin bóveda o ante un error: no (no se toca de más).
  _wakeStuckPending(nx) {
    try {
      var w = (typeof window !== 'undefined') ? window : null;
      if (!w || typeof _vaultLoadMessages !== 'function') return Promise.resolve(false);
      var now = Date.now();
      return _vaultLoadMessages(nx).then(function(msgs) {
        return (msgs || []).some(function(m) {
          if (!m || !m._own || m.deleted || _isQuietHidden(m)) return false;
          var st = m.status || '';
          if (st !== 'pending' && st !== 'sending' && st !== 'sent') return false;
          var t = Number(m.timestamp || m.ts || 0);
          return t > 0 && now - t > 20000 && now - t < 7 * 24 * 3600000;
        });
      }, function() { return false; });
    } catch (e) { return Promise.resolve(false); }
  },

  // ¿Sigue habiendo mensajes pendientes para este contacto? Lee la bóveda (igual que el flush); sin bóveda (sim puro) o
  // ante un error se asume que sí (mejor un toque de más que dejar a alguien sin despertar).
  _wakeStillPending(nx) {
    try {
      var w = (typeof window !== 'undefined') ? window : null;
      var p = (w && typeof w.vaultGetPendingMessages === 'function') ? w.vaultGetPendingMessages(nx)
        : (w ? _vaultLoadMessages(nx).then(function(msgs) { return msgs.filter(function(m) { return _isResendable(m, nx); }); }) : null);
      if (!p) return Promise.resolve(true);
      var selfW = this;
      // 3076 (dueño 14-11: «las notificaciones de cuando recibo un diagnóstico me aparecen como notificación»): solo cuenta lo que el
      // otro va a LEER. Un diagnóstico automático, un estado o una foto de perfil pendientes no le despiertan con un toque FCM (el
      // Motorola tocaba al S24 cada pocos minutos «por pendientes» que eran sus diagnósticos); llegan cuando coincidan.
      return Promise.resolve(p).then(function(pending) { return (pending || []).some(function(m) { return !_isQuietHidden(m); }) || (typeof selfW._citaPendingFrom === 'function' && selfW._citaPendingFrom(nx)); }, function() { return true; }); // Fase D: esperar un archivo grande también es «pendiente»
    } catch (e) { return Promise.resolve(true); }
  },

  // 3323 (reciprocidad del puente): el NEXO de este enlace me trajo un paquete de otro (me hizo de puente): queda en la libreta
  _creditBridge(deviceId, origin) {
    var nx = _normId(this._macToNexoId && this._macToNexoId.get(_normMac(deviceId)));
    if (!/^nx[0-9a-z]{8}$/.test(nx) || nx === _normId(origin) || nx === _normId(this.localNexoId)) return;
    try { _gwNoteHelp(nx, 'me hizo de puente por Bluetooth'); } catch (e) {} // i18n-ok: registro para el diagnóstico
  },

  _kickPeer(deviceId, nexoId) {
    var nx = _normId(nexoId);
    if (!nx || !deviceId) return;
    var nd = _normMac(deviceId);
    if (!this._macToNexoId.get(nd)) this._macToNexoId.set(nd, nx);
    if (!this._nexoIdToMac.get(nx) && !_vNx(deviceId)) this._nexoIdToMac.set(nx, nd);
    if (!this._lastKick) this._lastKick = new Map();
    var now = Date.now();
    if (now - (this._lastKick.get(nx) || 0) < 4000) return;
    this._lastKick.set(nx, now);
    var st = this._getDeviceState(deviceId);
    if (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY) {
      this._processPendingMessages(deviceId);
      this._resendPendingMessages(nx);
    }
  },

  _markPeerLost(nexoId) {
    var nx = _normId(nexoId);
    if (!nx) return;
    this._lostPeers.add(nx);
    this._startReconnectScanLoop();
  },

  _startReconnectScanLoop() {
    var self = this;
    if (self._reconnectScanTimer || self.isDummyMode || !self.nativePlugin) return;
    self._reconnectScanAttempts = 0;
    self._reconnectLoopStart = Date.now();
    function schedule(ms) { self._reconnectScanTimer = setTimeout(tick, ms); }
    function tick() {
      self._reconnectScanTimer = null;
      var now = Date.now();
      var presence = now < (self._presenceUntil || 0) && self._hasUnreadyContacts();
      // #87: los contactos en pausa de Bluetooth (no_service repetido) NO disparan re-búsqueda hasta que termine su
      // pausa; así un teléfono con el GATT roto deja de martillar la radio (cientos de «despertares» en el diagnóstico).
      var activeLost = [], nextCooldown = Infinity;
      self._lostPeers.forEach(function(p) {
        var cd = now + (typeof self.btPaused === 'function' ? self.btPaused(p) : 0); // paso 3: la pausa la lleva el nativo; aquí se lee
        if (cd > now) nextCooldown = Math.min(nextCooldown, cd); else activeLost.push(p);
      });
      if (activeLost.length === 0 && !presence) {
        // si alguno está en pausa, volver a mirar justo cuando acabe; si no hay ninguno, parar el bucle
        if (nextCooldown < Infinity) schedule(Math.min(60000, Math.max(1000, nextCooldown - now)));
        else self._reconnectScanAttempts = 0;
        return;
      }
      var elapsed = now - self._reconnectLoopStart;
      var hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      var interval = hidden ? 60000 : (self._reconnectScanAttempts < 8 ? 15000 : 60000);
      var go = function() {
        // v6.1.13: escanear comparte la radio con las conexiones; durante una transferencia de archivo
        // se salta este turno (en el teléfono real la foto/vídeo iba más lenta)
        if (self._transferActive(true)) {
          var nowP = Date.now();
          var holdMax = (typeof window !== 'undefined' && window.NEXO_SCAN_HOLD_MAX_MS) || SCAN_HOLD_MAX_MS;
          // 3099 (S24 3054 14-11 17:48: «48 min sin buscar … transferencia en curso», 46 de ellos con la app en segundo plano): un
          // hueco largo entre vueltas es la app suspendida, no «sin buscar»: se vuelve a contar desde aquí
          if (self._scanHeldLastAt && nowP - self._scanHeldLastAt > Math.max(3 * interval, 120000)) { self._scanHeldSince = 0; self._scanHeldSaid = false; }
          self._scanHeldLastAt = nowP;
          if (!self._scanHeldSince) self._scanHeldSince = nowP;
          var held = nowP - self._scanHeldSince;
          if (held < holdMax) { console.log('[BLEInterface] Re-búsqueda aplazada: transferencia en curso'); return; }
          // 3020: búsqueda frenada más de 3 min seguidos (contactos perdidos sin buscarse) → síntoma, una vez por racha
          if (!self._scanHeldSaid) { self._scanHeldSaid = true; _safeDispatchEvent('nexo:diag:symptom', { kind: 'busqueda_frenada', info: Math.round(held / 60000) + ' min sin buscar a ' + activeLost.length + ' contacto(s): transferencia en curso; se busca igual' }); }
          // 3099: una transferencia que no acaba (el S23 mandaba un trozo por segundo) no deja sin buscar a los demás: una vuelta
          // cada SCAN_HOLD_MAX_MS aunque siga (comparte la radio unos segundos; lo pendiente de los perdidos no espera para siempre)
          console.log('[BLEInterface] Re-búsqueda aplazada ' + Math.round(held / 1000) + ' s por una transferencia: busco igual (una vuelta)');
          self._scanHeldSince = nowP;
        } else { self._scanHeldSince = 0; self._scanHeldSaid = false; self._scanHeldLastAt = 0; }
        if (!self._cameraBlePaused && !self.isScanning) {
          self._reconnectScanAttempts++;
          console.log('[BLEInterface] Re-búsqueda de contactos', activeLost, presence ? '(+presencia)' : '', 'intento', self._reconnectScanAttempts, hidden ? 'oculta' : '');
          self._autoScanForKnownContacts({ filtered: hidden });
        }
      };
      if (elapsed < 1800000 || presence) { go(); schedule(interval); return; }
      self._lostPeersWithPending().then(function(withPending) {
        if (withPending.length === 0) { self._reconnectScanAttempts = 0; return; }
        go(); schedule(300000);
      }).catch(function() { schedule(300000); });
    }
    schedule(2000);
  },

  _stopAutoScan() {
    var self = this;
    if (!self.isScanning || !self._autoScanActive || !self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'stopScan')) return;
    self._autoScanActive = false;
    console.log('[BLEInterface] Escaneo automático detenido: transferencia en curso');
    _safeNativeCall(self.nativePlugin, 'stopScan', {}).then(function() { self.isScanning = false; self.updateScanButton(); }).catch(function() { self.isScanning = false; });
  },

  // 3016 (diagnóstico del dueño 12-11): con radioOnly, una transferencia que va POR INTERNET (net:) no cuenta: no usa la
  // radio Bluetooth y un APK de 25 MB por relés tardaba >30 min con la re-búsqueda de contactos PARADA todo ese rato.
  _transferActive(radioOnly) {
    var ack = this.ackSystem;
    if (!ack) return false;
    var busy = false, now = Date.now();
    var viaNet = function(d) { d = (d || '').toString().toLowerCase(); return d.indexOf('net:') === 0 || /^netnx[0-9a-z]{8}$/.test(d); };
    // v6.2.0: solo si el otro sigue confirmando (si cerró la app a mitad, el flujo sigue vivo hasta su
    // tiempo máximo y sin re-búsqueda no se le volvía a encontrar para continuar)
    // #129 (dueño 31-10, «escaneo lento»): un respaldo FÉNIX (type:'fenix') es tarea de FONDO y nadie lo espera. Sobre un
    // enlace degradado (MTU 23 «ready» pero lentísimo, «Cola de escritura llena») arrastra hasta 15 min y dejaba el escaneo
    // de contactos PARADO todo ese rato. Solo las transferencias que el usuario sí espera (foto/vídeo/archivo) pausan el
    // escaneo; un respaldo Fénix no debe frenar el descubrimiento de contactos.
    if (ack.outgoingStreams) ack.outgoingStreams.forEach(function(st) { if (st && st.type === 'file' && !st.aborted && !(st.meta && st.meta.type === 'fenix') && !(radioOnly && viaNet(st.deviceId)) && now - (st.lastAckAt || 0) < 10000) busy = true; });
    if (!busy && ack.incomingBuffers) ack.incomingBuffers.forEach(function(b) { if (b && !b.isChat && !(b.meta && b.meta.type === 'fenix') && !(radioOnly && viaNet(b.deviceId)) && now - (b.lastActivity || 0) < 5000) busy = true; });
    return busy;
  },

  _hasUnreadyContacts() {
    var self = this;
    return (_getBLEContacts() || []).some(function(c) {
      var nx = _normId(c.nexoId || c.deviceUUID);
      if (!nx) return false;
      var dev = self._resolveDeviceIdForNexoId(nx);
      if (!dev) return true;
      var st = self._getDeviceState(dev).state;
      return st !== BLE_STATES.READY_TO_CHAT && st !== BLE_STATES.NOTIFICATIONS_READY;
    });
  },

  _lostPeersWithPending() {
    var peers = Array.from(this._lostPeers);
    return Promise.all(peers.map(function(nx) {
      return _vaultLoadMessages(nx).then(function(msgs) { return (msgs || []).some(function(m) { return _isResendable(m, nx); }) ? nx : null; }).catch(function() { return null; });
    })).then(function(r) { return r.filter(Boolean); });
  },

  _startPresenceSearch(ms) {
    this._presenceUntil = Date.now() + (ms || 120000);
    if (this._reconnectScanTimer) { clearTimeout(this._reconnectScanTimer); this._reconnectScanTimer = null; }
    this._startReconnectScanLoop();
  },

  _waitForReadyToChat(deviceId, timeoutMs) {
    var self = this;
    return new Promise(function(resolve, reject) {
      if (!deviceId) { reject(new Error('deviceId invalido')); return; }
      var state = self._getDeviceState(deviceId);
      if (state.state === BLE_STATES.READY_TO_CHAT || state.state === BLE_STATES.NOTIFICATIONS_READY) {
        resolve();
        return;
      }
      var timer = setTimeout(function() {
        self._readyResolvers.delete(_normMac(deviceId));
        reject(new Error('Timeout esperando READY_TO_CHAT'));
      }, timeoutMs || 12000);
      self._readyResolvers.set(_normMac(deviceId), { resolve: resolve, timer: timer });
    });
  },

  _resolveReadyToChat(deviceId) {
    if (!deviceId) return;
    var resolver = this._readyResolvers.get(_normMac(deviceId));
    if (resolver) {
      clearTimeout(resolver.timer);
      resolver.resolve();
      this._readyResolvers.delete(_normMac(deviceId));
    }
    this._processPendingMessages(deviceId);
  },

  // 2995 (diagnóstico del dueño 10-11, teléfono Nubia con el Bluetooth APAGADO: «Auto-scan fallo: Bluetooth desactivado» una y otra vez, 6
  // «Re-búsqueda» en 2 min y un «zombi» falso de un enlace Bluetooth que ya no existía, que además se mandaba al desarrollador): con el
  // Bluetooth apagado no se busca ni se comprueba ningún enlace Bluetooth; se vuelve a mirar cada minuto y se avisa una sola vez.
  _btIsOff() { return Date.now() < (this._btOffUntil || 0); },
  _noteBtOff() {
    var self = this;
    if (!self._btOffLogged) {
      self._btOffLogged = true;
      console.log('[BLEInterface] Bluetooth apagado: no se busca ni se comprueban enlaces Bluetooth (se vuelve a mirar cada minuto)');
      try { _showToast(t('bt_off_hint', 'Enciende el Bluetooth para hablar con teléfonos cercanos. Por internet sigues conectado.'), 'warn'); } catch (e) {}
    }
    self._btOffUntil = Date.now() + 60000;
  },
  // 3082 (btoff.js; dueño 14-11: «el Bluetooth es la emergencia»): el aviso nativo de Bluetooth apagado/encendido
  // (onBluetoothStateChanged) no tenía quien lo escuchara: al volver a encenderlo la app seguía creyéndolo apagado hasta 60 s
  // (sin buscar): sin internet y con la app del otro cerrada, un texto tardaba ~60 s en salir por Bluetooth. Ahora, al encenderse,
  // se busca y se reintenta lo pendiente enseguida; al apagarse, se deja de buscar al momento (sin esperar a que falle un escaneo).
  _onBtState(data) {
    var self = this;
    var on = !!(data && (data.enabled === true || data.state === 'on'));
    if (!on) { self._noteBtOff(); self._dropBtLinks(); return; }
    var wasOff = self._btOffLogged || self._btIsOff();
    self._btOffUntil = 0; self._btOffLogged = false;
    if (!wasOff) return;
    console.log('[BLEInterface] Bluetooth encendido otra vez: busco y reintento lo pendiente'); // i18n-ok: registro para el diagnóstico
    self._lastAutoScanAt = 0;
    // el nativo rehace el servidor GATT y el anuncio al encenderse (Kotlin 3072): un momento antes de buscar
    setTimeout(function() {
      try { self._startPresenceSearch(120000); } catch (e) {}
      try { self._flushAllPendingMessages(); } catch (e) {}
    }, 800);
  },

  // 3250 (diagnóstico automático de Roberto 19-11 07:14, 3107, «zombi» con el S24): al apagar el Bluetooth el nativo cierra sus enlaces
  // (Kotlin: «GATT client cerrado», «GATT_SERVER Detenido») SIN avisar de cada desconexión. La app seguía creyendo listo el enlace con el
  // dueño: al volver a encenderlo, 4 textos por él fallaron 6 s cada uno («enlace congestionado», MTU 23) y a los ~50 s el vigilante lo dio
  // por «zombi» (con su diagnóstico automático). Ahora, al apagarse, todos los enlaces Bluetooth se dan por cerrados al momento (lo pendiente
  // va por internet/Wi-Fi y al encenderse se busca y reconecta, 3082).
  _dropBtLinks() {
    var self = this, ids = {};
    try {
      self.connectedDevices.forEach(function(v, k) { ids[k] = 1; });
      self._deviceStates.forEach(function(st, k) { if (st && st.state !== BLE_STATES.DISCONNECTED) ids[k] = 1; });
    } catch (e) {}
    var n = 0;
    Object.keys(ids).forEach(function(id) {
      if (!id || _isPathDev(id)) return;   // solo enlaces Bluetooth (no net:/lan:)
      n++;
      try { self._onNativeDisconnected({ deviceId: id, reason: 'bt_off' }); } catch (e) {}
    });
    if (n) console.log('[BLEInterface] Bluetooth apagado: ' + n + ' enlace(s) Bluetooth cerrados (lo pendiente sigue por internet/Wi-Fi)'); // i18n-ok: registro
  }
};
// Reestructuración 23-11: BLE_CONNECTION_METHODS = estos métodos + los de ble_conn_scan.js (mismos nombres, mismo objeto).
export const BLE_CONNECTION_METHODS = Object.assign({}, _BLE_CONNECTION_METHODS_BASE, BLE_CONN_SCAN);

