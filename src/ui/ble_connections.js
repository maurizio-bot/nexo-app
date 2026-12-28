/**
 * NEXO — Conexiones Bluetooth (métodos de BLEInterface sacados de ble_interface.js en la ronda 2752, sin cambios):
 * supervisor de enlaces, pings, reconexión, búsqueda de contactos perdidos, teléfonos encontrados al escanear y
 * esperar a que un enlace esté listo.
 */
import { t } from './i18n.js';
import { BLE_STATES, _getBLEContacts, _showToast, _netNx, _lanNx, _getContactByDeviceId, _getContactByUUID, _hasNativeMethod, _isBLEContact, _isResendable, _normId, _normMac, _safeDispatchEvent, _safeNativeCall, _vNx, _vaultLoadMessages, _wakeShouldFire, _wakeAdvance, _wakeNewEntry, WAKE_GIVEUP_MS, _isQuietHidden, _isPathDev, _pendMaybe } from './ble_helpers.js';
import { noteHelp as _gwNoteHelp } from '../net/gw_helpers.js';
import { BLE_CONN_SCAN } from './ble_conn_scan.js';
import { ScanCal, SCAN_CAL_NONET, SCAN_CAL_NET_RESTART_MS } from './scan_cal.js';
import { btBuscarAlEncender, btOffTexto, locOffTexto, btChatMira, btChatContacto, btChatInstall } from './bt_aviso.js'; import { juntaLinea } from '../core/diag/junta_linea.js';

// 03-12 (robustez.json «escaneo»): en Android 8–11 sin la ubicación encendida el Bluetooth no encuentra a nadie y no se avisaba. Lo avisa
// el permiso (NexoPermissionShim, evento nexo:ble:locationOff); como mucho una vez cada 10 min
var _locOffAt = 0;
if (typeof window !== 'undefined') window.addEventListener('nexo:ble:locationOff', function() {
  if (Date.now() - _locOffAt < 600000) return;
  _locOffAt = Date.now();
  console.log('[BLEInterface] Ubicación del teléfono apagada (Android < 12): el Bluetooth no encuentra teléfonos cercanos; aviso al usuario');
  try { _showToast(locOffTexto(window.bleInterface), 'warn'); } catch (e) {}
});

// 3099: con una transferencia en curso la re-búsqueda de contactos perdidos se aplaza, pero como mucho esto seguido: luego una vuelta
// Escalón 3: margen normal del ✓✓ del otro teléfono antes de dar un envío por fallido y buscarlo por Bluetooth
var SCAN_ACK_WAIT_MS = 20000;
var BT_OFF_MS = 60000;        // con el Bluetooth apagado se vuelve a mirar cada minuto
var LOOK_GAP_MS = 180000;     // dueño 01-12: la mirada al abrir, como mucho una cada 3 min
var LOOK_VUELVE_MS = 30000;   // F-87 (dueño 23-12): al VOLVER a la app, para el aro, como mucho una cada 30 s; por lo demás sigue lo de 3 min
// Escalón 3: «primer mensaje de una plática» = 15 min o más sin hablar con ese contacto
var FIRST_MSG_GAP_MS = 900000;
var PENDING_MAX_AGE_MS = 86400000;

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
    // Escalón 3 (DECISIONES_30-11 §3): lo que arranca o reinicia el calendario de búsqueda Bluetooth
    if (!self._calListeners && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      self._calListeners = true;
      btChatInstall(self); // F-207: el letrero de Bluetooth apagado, también en el chat
      window.addEventListener('nexo:msg:sent', function(e) { try { self._calOnSent(e && e.detail && e.detail.cid); } catch (er) {} });
      window.addEventListener('nexo:ble:openChat', function(e) {
        var d = (e && e.detail) || {}, c = d.contact || {};
        if (d.transport === 'group') return;
        var nx = _normId(d.contactId || c.nexoId || c.deviceUUID);
        if (/^nx[0-9a-z]{8}$/.test(nx)) { try { self._calCheckFail(nx, 'chat'); } catch (er) {} }
      });
      window.addEventListener('nexo:ble:contactAdded', function() { try { self._calNoNet('contacto'); } catch (er) {} }); // F-BTSINRED-a: el primer contacto, ya sin internet
      // F-BTSINRED-a: el navegador también avisa de quedarse sin red (el aviso nativo no da el primer valor)
      ['online', 'offline'].forEach(function(ev) { window.addEventListener(ev, function() { try { self._calNoNet(ev); } catch (er) {} }); });
      window.addEventListener('nexo:net:change', function(e) {
        var tp = e && e.detail && e.detail.type;
        try { self._calRestartPending(tp === 'none' ? 'sin_red' : 'red'); } catch (er) {}
        setTimeout(function() { try { self._calNoNet('red'); } catch (er) {} }, 0); // el aviso sale antes de que net_relays apunte su estado (_noNet)
        // D1: con red otra vez, los contactos sin clave se piden por el buzón (cuando los relés abran; cada uno con su tope de 10 min)
        if (tp !== 'none' && typeof self._netKeyAskAll === 'function') setTimeout(function() { try { self._netKeyAskAll(); } catch (er) {} }, 8000);
      });
    }
    // 3013: aviso cuando Wi-Fi Direct no puede usarse por tener el Wi-Fi apagado (aquí o en el otro teléfono)
    if (self.wifiDirect && !self._wdOffListener && typeof window !== 'undefined') {
      self._wdOffListener = function(e) {
        if (e && e.detail && e.detail.visto) return; // F-140: ya lo dice la tarjeta de su chat (wifi_tarjeta.js)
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
    // B.2.10 (07-12): los caminos nuevos; si este teléfono tiene alguno, los ya conectados se enteran con un kx nuevo
    self._kxATodos = function() { self._deviceStates.forEach(function(v, k) { if (v.state === BLE_STATES.READY_TO_CHAT || v.state === BLE_STATES.NOTIFICATIONS_READY) self._sendKx(k, false, true); }); };
    if (self.caminos) self.caminos.init().then(function(cambio) { if (cambio) self._kxATodos(); });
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
      var sinApp = via === 'wifi' && !!(self.lan && typeof self.lan.sinApp === 'function' && self.lan.sinApp(nx)); // F-169: por Wi-Fi contesta su teléfono, no su app
      if (via === 'wifi' && !sinApp) { self._pendingWake.delete(nx); return; } // Wi-Fi comprobado: su app contestó → lo entrega el camino normal
      // 3088 (idea del dueño 14-11: «cada mensaje a un teléfono dormido lleva su despertador hasta que haya confirmación»): con un
      // enlace Bluetooth o internet que PARECE vivo, la app del otro puede estar dormida (el vivo del 14-11: Bluetooth sano, nativo
      // contestando, 40 min sin confirmar y sin nadie que lo despertara). Ya no sale de la lista por verse alcanzable: sale cuando
      // no queda nada suyo sin confirmar desde hace un rato; mientras, se le sigue tocando con el mismo freno creciente.
      var reach = (via === 'bluetooth' || via === 'internet' || sinApp);
      var d = _wakeShouldFire(entry, now, WAKE_GIVEUP_MS);
      // F-100: el toque anterior no salió: se repite pronto, sin esperar el turno siguiente (hasta 6 h) ni gastar un intento
      var otraVez = d === 'wait' && !!(self.net && typeof self.net.toqueRepetir === 'function' && self.net.toqueRepetir(nx));
      if (d === 'wait' && !otraVez) return;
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
          if (!otraVez) self._pendingWake.set(nx, _wakeAdvance(entry, now, Math.random()));
          console.log('[WAKE] toque a ' + nx + (otraVez ? ' (otra vez: el anterior no salió' : ' (intento ' + (entry.attempt + 1)) + (reach ? ', enlace ' + via + ' pero sin confirmar' : ', por pendientes') + ')'); // i18n-ok: registro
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
    // S4 (seguridad 3341, hermano de N10): con un contacto CON clave, la dirección tiene que haberlo PROBADO (es suya en el mapa: solo
    // _linkProof la apunta); si no, nada de apuntar ni de mandarle lo suyo por ella (se le pide al nativo que lo pruebe).
    if (!_vNx(deviceId) && _normId(this._macToNexoId.get(nd) || '') !== nx && typeof this._contactKey === 'function' && this._contactKey(nx)) { this._linkClaim(deviceId, nx, 'kick'); return; }
    this._pairSet(nd, nx, true, _vNx(deviceId)); // S4: par + tope 300 (ble_send._pairSet)
    if (!this._lastKick) this._lastKick = new Map();
    var now = Date.now();
    if (now - (this._lastKick.get(nx) || 0) < 4000) return;
    this._lastKick.set(nx, now);
    var st = this._getDeviceState(deviceId);
    if (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY) {
      this._processPendingMessages(deviceId);
      this._avisar(nx, 'kick_par');
    }
  },

  // Escalón 3 (DECISIONES_30-11 §3): perder a un contacto ya NO arranca una re-búsqueda por sí solo. Se escanea solo si con él hay
  // una FALLA: un pendiente sin ✓✓ de su teléfono pasado el margen normal (o sin red), una llamada sin enlace (opts.force) o al
  // abrir su chat con algo pendiente. Sin pendientes no se busca: si él se conecta a mí, por ese enlace sale todo.
  _markPeerLost(nexoId, opts) {
    var nx = _normId(nexoId);
    if (!nx) return;
    this._lostPeers.add(nx);
    if (opts && opts.force) { this._calStart(nx, opts.why || 'llamada'); return; }
    this._calCheckFail(nx, (opts && opts.why) || 'falla');
  },

  // ¿Sigue en falla? Mira el pendiente más viejo: si ya pasó el margen del ✓✓ (o no hay red) arranca su calendario; si es
  // reciente, vuelve a mirar cuando venza el margen.
  _calCheckFail(nx, why) {
    var self = this;
    if (self.isDummyMode || !self.nativePlugin) return;
    self._pendingAgeOf(nx).then(function(age) {
      if (age < 0) return; // nada pendiente con él: no se busca
      var wait = self._calAckWaitMs();
      var noNet = !!(self.net && self.net._noNet);
      if (noNet || age >= wait) { self._calStart(nx, why); return; }
      if (!self._calRecheck) self._calRecheck = new Map();
      if (self._calRecheck.has(nx)) return;
      self._calRecheck.set(nx, setTimeout(function() { self._calRecheck.delete(nx); self._calCheckFail(nx, why); }, wait - age + 50));
    }).catch(function() {});
  },

  _calAckWaitMs() { return (typeof window !== 'undefined' && window.NEXO_SCAN_ACK_WAIT_MS) || SCAN_ACK_WAIT_MS; },

  // Edad (ms) del pendiente más viejo con ese contacto, o -1 si no hay ninguno.
  // EDC_LIMITES cambio 3: sin leer el historial de quien el índice de pendientes sabe que no tiene nada (_calRestartPending recorre TODOS
  // los contactos al volver, al cambiar de red y al encender el Bluetooth)
  _pendingAgeOf(nx) {
    return _pendMaybe(nx, true).then(function(tiene) { return tiene ? _vaultLoadMessages(nx) : null; }).then(function(msgs) {
      if (msgs === null) return -1;
      var now = Date.now(), age = -1;
      (msgs || []).forEach(function(m) {
        // sin ✓✓ DEL OTRO: lo reenviable y lo que solo tiene el ✓ del relé ('sent'); lo de más de un día no reabre búsquedas
        if (!_isResendable(m, nx) && !(m && m._own === true && m.status === 'sent' && m.hidden !== true)) return;
        var ts = Number(m.timestamp || 0) || now;
        if (now - ts > PENDING_MAX_AGE_MS) return;
        age = Math.max(age, now - ts);
      });
      return age;
    }).catch(function() { return -1; });
  },

  _calStart(nx, why) {
    if (!nx || this.isDummyMode || !this.nativePlugin) return;
    if (!this._scanCal) this._scanCal = new ScanCal();
    var had = this._scanCal.has(nx);
    this._scanCal.start(nx, Date.now(), why);
    juntaLinea('[BLEInterface] Calendario de búsqueda ' + (had ? 'reiniciado' : 'arrancado') + ' para ', nx, ' (' + why + ')'); // i18n-ok: registro para el diagnóstico
    this._calArm(true);
  },

  // F-BTSINRED-a (dueño 21-12): ¿el teléfono está sin internet? (aviso «sin red» del sistema, navigator.onLine falso o Wi-Fi sin salida)
  _sinInternet() {
    var n = this.net;
    if (n && typeof n.sinInternet === 'function') return !!n.sinInternet(); // F-BTSINRED-b: también el Wi-Fi sin salida
    return !!(n && n._noNet) || (typeof navigator !== 'undefined' && navigator.onLine === false);
  },

  // Contactos sin enlace Bluetooth listo
  _calSinEnlace() {
    var self = this;
    return (_getBLEContacts() || []).map(function(c) { return _normId(c.nexoId || c.deviceUUID); }).filter(function(nx) {
      if (!nx) return false;
      var dev = self._resolveDeviceIdForNexoId(nx), st = dev ? self._getDeviceState(dev).state : null;
      return st !== BLE_STATES.READY_TO_CHAT && st !== BLE_STATES.NOTIFICATIONS_READY;
    });
  },

  // Sin internet: arranca la entrada común del calendario (aunque no haya nada pendiente); con internet: la quita.
  // Una red que parpadea no reinicia la ráfaga de 30 s: si volvió a faltar antes de 5 min, sigue donde iba.
  _calNoNet(why) {
    var self = this;
    btChatMira(self); // F-207
    if (self.isDummyMode || !self.nativePlugin) return;
    if (!self._scanCal) self._scanCal = new ScanCal();
    var cal = self._scanCal, now = Date.now(), has = cal.has(SCAN_CAL_NONET);
    if (!self._sinInternet()) {
      if (has) { self._calNoNetPrev = { e: cal.c.get(SCAN_CAL_NONET), at: now }; self._calStop(SCAN_CAL_NONET, 'volvió internet'); }
      return;
    }
    if (has) return;
    if (!(_getBLEContacts() || []).length) return; // sin contactos no hay a quién buscar
    var k = (typeof window !== 'undefined' && Number(window.NEXO_SCAN_CAL_SCALE)) || 1, prev = self._calNoNetPrev;
    if (prev && prev.e && now - prev.at < SCAN_CAL_NET_RESTART_MS * k) { cal.c.set(SCAN_CAL_NONET, prev.e); console.log('[BLEInterface] Sin internet otra vez: la búsqueda de contactos sigue donde iba (' + why + ')'); } // i18n-ok: registro para el diagnóstico
    else { cal.start(SCAN_CAL_NONET, now, 'sin_red'); console.log('[BLEInterface] Sin internet: búsqueda de contactos por Bluetooth arrancada (' + why + ')'); } // i18n-ok: registro para el diagnóstico
    self._calNoNetPrev = null;
    self._calArm(true);
  },

  _calStop(nx, why) {
    if (!this._scanCal || !this._scanCal.has(nx)) return;
    this._scanCal.stop(nx);
    juntaLinea('[BLEInterface] Calendario de búsqueda parado para ', nx, ' (' + why + ')'); // i18n-ok: registro para el diagnóstico
  },

  // UN solo temporizador para todos los calendarios (lleva el nombre del bucle viejo para que lo encuentren las pruebas).
  _calArm(now) {
    var self = this;
    if (!self._scanCal) return;
    var at = self._scanCal.dueAt(), off = !!self._scanCal.offAt; // F-34: en pausa solo se mira cada minuto si ya se encendió (por si no llegó el aviso)
    if (self._reconnectScanTimer) { clearTimeout(self._reconnectScanTimer); self._reconnectScanTimer = null; }
    if (at === Infinity) return;
    var ms = off ? BT_OFF_MS : now ? 0 : Math.max(0, at - Date.now());
    self._reconnectScanTimer = setTimeout(function() { self._reconnectScanTimer = null; self._calTick(); }, Math.max(200, ms));
  },

  // Compatibilidad: quien pedía «el bucle de re-búsqueda» ahora solo re-arma el calendario.
  _startReconnectScanLoop() { this._calArm(false); },

  // F-34: antes de gastar una vuelta se pregunta al teléfono si el Bluetooth está encendido; apagado, el calendario queda en pausa
  _calTick() {
    var self = this;
    if (!self._scanCal) return;
    if (!_hasNativeMethod(self.nativePlugin, 'isBluetoothEnabled')) { self._scanCal.sigue(Date.now()); self._calVuelta(); return; }
    _safeNativeCall(self.nativePlugin, 'isBluetoothEnabled', {}).catch(function() { return null; }).then(function(st) {
      if (st && st.enabled === false) { self._noteBtOff(); self._calArm(false); return; }
      if (self._scanCal.offAt && st) { self._onBtState({ enabled: true }); return; } // se encendió sin que llegara el aviso: como si llegara
      self._calVuelta();
    });
  },

  _calVuelta() {
    var self = this, now = Date.now();
    var due = self._scanCal.take(now);
    // Para antes si ya se entregó o el enlace con él está listo
    var check = due.map(function(nx) {
      if (nx === SCAN_CAL_NONET) { // F-BTSINRED-a: la entrada común de «sin internet»
        if (!self._sinInternet()) { self._calStop(nx, 'volvió internet'); return Promise.resolve(null); }
        return Promise.resolve(self._calSinEnlace().length ? nx : null); // todos conectados: no hay a quién buscar (la entrada sigue)
      }
      var dev = self._resolveDeviceIdForNexoId(nx);
      var st = dev ? self._getDeviceState(dev).state : null;
      if (st === BLE_STATES.READY_TO_CHAT || st === BLE_STATES.NOTIFICATIONS_READY) { self._calStop(nx, 'enlace listo'); return Promise.resolve(null); }
      var e0 = self._scanCal.c.get(nx);
      if (e0 && e0.why === 'dormido') { self._calStop(nx, 'una vuelta'); return Promise.resolve(nx); } // perdido mientras dormíamos: un solo intento
      return self._pendingAgeOf(nx).then(function(age) {
        var e = self._scanCal.c.get(nx);
        if (age < 0 && !(e && e.why === 'llamada')) { self._calStop(nx, 'entregado'); return null; }
        var cd = typeof self.btPaused === 'function' ? self.btPaused(nx) : 0; // paso 3: pausa nativa (GATT roto): no martillar
        // ESPERAS ETERNAS (diag. S24 04-12, punto 2: la búsqueda del S23 arrancó 34 s después): justo al perder el enlace el nativo deja
        // al contacto unos segundos en pausa y esta vuelta se perdía entera: la siguiente era a los 30 s. Ahora la vuelta se hace al
        // terminar la pausa (escanear no martilla el GATT: las llamadas las sigue espaciando el nativo con su memoria).
        if (cd > 0) self._calAfterPause(nx, cd);
        return cd > 0 ? null : nx;
      });
    });
    Promise.all(check).then(function(r) {
      var want = r.filter(Boolean);
      if (want.length) self._calScanOnce(want);
      self._calArm(false);
    }).catch(function() { self._calArm(false); });
  },

  // La vuelta que tocaba durante una pausa nativa, al terminar la pausa (si el contacto sigue en el calendario, sin enlace y con falla)
  _calAfterPause(nx, ms) {
    var self = this;
    if (!self._calPauseT) self._calPauseT = new Map();
    if (self._calPauseT.has(nx)) return;
    self._calPauseT.set(nx, setTimeout(function() {
      self._calPauseT.delete(nx);
      if (!self._scanCal || !self._scanCal.has(nx)) return;
      var dev = self._resolveDeviceIdForNexoId(nx), st = dev ? self._getDeviceState(dev).state : null;
      if (st === BLE_STATES.READY_TO_CHAT || st === BLE_STATES.NOTIFICATIONS_READY) return;
      if ((typeof self.btPaused === 'function' ? self.btPaused(nx) : 0) > 0) return; // otra pausa: la siguiente vuelta del calendario
      self._calScanOnce([nx]);
    }, Math.min(ms, 60000) + 200));
  },

  // Una vuelta de escaneo (sirve a todos los contactos a los que les tocaba).
  _calScanOnce(list, ya) {
    var self = this;
    // F-210: en llamada espera a colgar, salvo lo escrito durante la llamada, una llamada que busca al otro y si la propia llamada se quedó sin camino
    if (!ya && typeof self._frenoEspera === 'function') list = list.filter(function(nx) {
      var e = self._scanCal && self._scanCal.c.get(nx);
      return (nx === SCAN_CAL_NONET && self._llamadaSinCamino()) || !!(e && e.why === 'llamada') || !self._frenoEspera('calendario', nx);
    });
    if (!list.length) return;
    // v6.1.13 / 3099 → M1c paso B (06-12): con una transferencia en curso ya no se aplaza aquí (5 s cada vez, hasta 3 min seguidos sin
    // buscar): se pide igual diciendo que hay transferencia y el único escáner (ScanPlan) la atiende como mucho a los 60 s del último
    // arranque. Que el mensaje llegue manda: lo pendiente de los demás no espera 3 min.
    if (self._cameraBlePaused) return;
    self._reconnectScanAttempts = (self._reconnectScanAttempts || 0) + 1;
    console.log('[BLEInterface] Búsqueda por calendario de', list, '·', self._scanCal ? self._scanCal.describe() : ''); // i18n-ok: registro para el diagnóstico
    self._autoScanForKnownContacts({ filtered: true, who: 'calendario' });
  },

  // Reinicio por los motivos del dueño: abrir su chat, cambio de red (tope 1/5 min), Bluetooth encendido otra vez.
  _calRestartPending(why) {
    var self = this;
    if (self.isDummyMode || !self.nativePlugin) return;
    var peers = (_getBLEContacts() || []).map(function(c) { return _normId(c.nexoId || c.deviceUUID); }).filter(Boolean);
    Promise.all(peers.map(function(nx) { return self._pendingAgeOf(nx).then(function(a) { return a >= 0 ? nx : null; }); })).then(function(r) {
      var list = r.filter(function(nx) {
        if (!nx) return false;
        var dev = self._resolveDeviceIdForNexoId(nx);
        var st = dev ? self._getDeviceState(dev).state : null;
        return st !== BLE_STATES.READY_TO_CHAT && st !== BLE_STATES.NOTIFICATIONS_READY;
      });
      if (!list.length) return;
      if (!self._scanCal) self._scanCal = new ScanCal();
      if (why === 'red') {
        if (!self._scanCal.netRestart(list, Date.now())) return;
        console.log('[BLEInterface] Cambio de red: calendario de búsqueda reiniciado para', list); // i18n-ok: registro para el diagnóstico
        self._calArm(true);
      } else if (why === 'bt') list.forEach(function(nx) { self._calStart(nx, 'bluetooth_encendido'); });
      else list.forEach(function(nx) { self._calCheckFail(nx, why); });
    }).catch(function() {});
  },

  // Primer mensaje de una plática (≥ 15 min sin hablar con él, o tras un cambio de red): se manda por internet Y se escanea a
  // la vez, para saber si está cerca. Después solo si falla (pendiente sin ✓✓ pasado el margen).
  _calOnSent(nexoId) {
    var self = this, nx = _normId(nexoId);
    if (!/^nx[0-9a-z]{8}$/.test(nx) || nx === _normId(self.localNexoId) || self.isDummyMode || !self.nativePlugin) return; // D-2: una nota para mí no busca a nadie
    var now = Date.now();
    if (!self._calLastTalk) self._calLastTalk = new Map();
    var last = self._calLastTalk.get(nx) || 0;
    self._calLastTalk.set(nx, now);
    var netAt = (self.net && self.net._lastNetChangeAt) || 0;
    var dev = self._resolveDeviceIdForNexoId(nx);
    var st = dev ? self._getDeviceState(dev).state : null;
    if (st === BLE_STATES.READY_TO_CHAT || st === BLE_STATES.NOTIFICATIONS_READY) return; // ya hay enlace: sale por él
    if (now - last >= FIRST_MSG_GAP_MS || netAt > last) { self._calStart(nx, 'primer_mensaje'); return; }
    self._calCheckFail(nx, 'falla');
  },

  // Antes: «presencia» (escanear 2 min al abrir, al agregar, al encender el Bluetooth). Dueño 30-11: abrir no es buscar a nadie.
  // Dueño 01-12 (cambia lo del 30-11): «Nexbeat debe tener contexto para tomar decisiones»: al abrir / volver a la app, UNA mirada
  // corta (un escaneo filtrado de ~6 s, como mucho una cada LOOK_GAP_MS) para saber quién está cerca, SIN conectar a nadie: con eso
  // la lista sabe quién está al lado, Jump y «Llamar» conectan al momento y el cambio de caminos sabe qué hay. PORQUÉ del tope:
  // lo que gastaba era escanear cada 15 s sin parar (S23 30-11: 83 escaneos/h), no mirar una vez al abrir.
  // Además se reanudan los calendarios de los contactos que siguen en falla.
  _startPresenceSearch(ms, vuelve) {
    this._calRestartPending('reanudar');
    this._calNoNet('abrir');
    this._lookAround('abrir', vuelve === true ? LOOK_VUELVE_MS : 0);
  },

  _lookAround(why, cada) {
    var self = this, now = Date.now();
    if (self.isDummyMode || !self.nativePlugin) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && !self._foreground) return; // F-87: solo con la app a la vista (al volver, el nativo lo dice antes que la página)
    var gap = (typeof window !== 'undefined' && window.NEXO_LOOK_GAP_MS) || cada || LOOK_GAP_MS;
    if (now - (self._lookAt || 0) < gap) return;
    self._lookAt = now;
    console.log('[BLEInterface] Mirada (' + why + '): quién está cerca, sin conectar'); // i18n-ok: registro para el diagnóstico
    self._autoScanForKnownContacts({ filtered: true, who: 'presencia' });
  },

  // Empieza una transferencia por Bluetooth: lo automático de la app deja de escanear y el único escáner sabe que hay transferencia
  // (M1c paso B: lo que se pida mientras dure, como mucho un escaneo cada 60 s; «Buscar» del usuario no espera).
  _stopAutoScan() {
    var self = this;
    if (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'stopScan')) return;
    var now = Date.now();
    if (now - (self._xferToldAt || 0) < 10000) return; // ya lo sabe (caduca a los 30 s en el nativo)
    self._xferToldAt = now;
    console.log('[BLEInterface] Transferencia en curso: el escaneo automático se para y el siguiente espera su turno'); // i18n-ok: registro
    _safeNativeCall(self.nativePlugin, 'stopScan', { who: 'calendario,presencia', xfer: true }).catch(function() {});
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
      // EDC_LIMITES cambio 3: cada 30 s; solo se lee el historial de quien puede tener algo pendiente (índice de pendientes)
      return _pendMaybe(nx).then(function(tiene) {
        if (!tiene) return null;
        return _vaultLoadMessages(nx).then(function(msgs) { return (msgs || []).some(function(m) { return _isResendable(m, nx); }) ? nx : null; });
      }).catch(function() { return null; });
    })).then(function(r) { return r.filter(Boolean); });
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
      try { if (!btChatMira(self)) _showToast(btOffTexto(self), 'warn'); } catch (e) {} // F-207: en un chat, el suyo; si no, el corto
    }
    self._btOffUntil = Date.now() + BT_OFF_MS;
    if (self._scanCal) self._scanCal.pausa(Date.now()); // F-34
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
    btChatMira(self); // F-207: encendido: se quita
    try { if (typeof self._dormidoVida === 'function') self._dormidoVida('*', 'bt'); } catch (e) {} // Z dormido d5 (u6): BT encendido = otra prueba ya
    if (!wasOff && !self._btScanWanted) return; // con una búsqueda esperando (bt_aviso.js) se sigue aunque no constara «apagado»
    console.log('[BLEInterface] Bluetooth encendido otra vez: busco y reintento lo pendiente'); // i18n-ok: registro para el diagnóstico
    // el nativo rehace el servidor GATT y el anuncio al encenderse (Kotlin 3072): un momento antes de buscar
    setTimeout(function() {
      // escalón 3: con el Bluetooth apagado lo pendiente ya FALLÓ por Bluetooth: su calendario arranca ya (sin esperar el margen del ✓✓)
      try { if (self._scanCal && self._scanCal.sigue(Date.now())) self._calArm(false); self._calRestartPending('bt'); } catch (e) {} // F-34: y los demás siguen donde iban
      try { self._flushAllPendingMessages(); } catch (e) {}
      try { var nx = btChatContacto(); if (nx) self._calScanOnce([nx], true); } catch (e) {} // F-207: el del chat abierto se busca ya, tenga o no algo pendiente
      // dueño 05-12 (bt_aviso.js): se tocó «Buscar» con el Bluetooth apagado: al encenderse, la búsqueda arranca sola
      // F-34: también con «Agregar» abierto. Se PIDE (_startUserScan), no se alterna: si el calendario ya busca, alternar lo apagaba
      try { if (btBuscarAlEncender(self) || self.elements.panel.classList.contains('active')) self._startUserScan(); } catch (e) {}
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

