import { baseCut } from './ble_base.js';
import { _hasNativeMethod, _safeNativeCall, _scanWindowFullAt, _normMac, _normId, _isBLEContact, _getBLEContacts, _isGenericName, _saveBLEContacts, _showToast, _niceName } from './ble_helpers.js';
import { t } from './i18n.js';
import { nearNote } from './find_near.js';
// Métodos de BLE_CONNECTION_METHODS: búsqueda de contactos conocidos, ventanas de escaneo, teléfonos encontrados y conexión GATT automática.
// Reestructuración 23-11: movidos TAL CUAL desde ble_connections.js, que los une en BLE_CONNECTION_METHODS.
export const BLE_CONN_SCAN = {

  _autoScanForKnownContacts(opts) {
    var self = this;
    if (self._cameraBlePaused) return;
    if (self._btIsOff()) return;
    if (self.isScanning) return;
    if (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'startScan')) return;
    // Build 2838: compuerta GLOBAL antes del throttle propio — equipo que no puede escanear (error 4), enfriamiento
    // tras un throttle de Android, o ventana de 5/30 s ya llena (contando también los escaneos del usuario y de la
    // reconexión). Si está bloqueado, se salta; el bucle de reconexión/presencia vuelve a intentar.
    if (self._scanUnsupported) return;
    if (Date.now() < (self._scanBlockedUntil || 0)) return;
    // Build 2959: cupo reservado — el FONDO se detiene en _bgScanWindowMax (uno por debajo del tope del usuario), para
    // dejar siempre un hueco de la ventana de Android libre al escaneo del usuario. El usuario sigue usando _scanWindowFull.
    if (self._scanWindowFullBg && self._scanWindowFullBg()) return;
    // Ronda 2814 (#87): throttle. Al menos _autoScanMinMs entre auto-escaneos, para NO pasar el límite de Android
    // (~5/30 s, deja de dar resultados) cuando un enlace flojo se corta y reconecta en bucle. El escaneo del usuario
    // (toggleScan en ble_ui.js) no pasa por aquí, así que buscar a mano sigue inmediato. La reconexión directa por
    // GATT (con la MAC conocida) tampoco depende de esto; solo se aplaza el escaneo redundante, que de todos modos
    // reintenta el bucle de reconexión.
    var nowScan = Date.now();
    if (nowScan - (self._lastAutoScanAt || 0) < (self._autoScanMinMs || 8000)) return;
    self._lastAutoScanAt = nowScan;
    console.log('[BLEInterface] Auto-scan iniciado');
    // v6.12.0: lo que se ve en "dispositivos nuevos" sigue sirviendo hasta que el escaneo lo vuelva a encontrar
    // (antes el "+" de esas filas no hacía nada: el dispositivo ya no estaba en foundDevices)
    self._recentFound = new Map(self.foundDevices);
    self.foundDevices.clear();
    if (self._noteScanStart) self._noteScanStart();
    // Build 2838: SIEMPRE con el filtro NEXO (manufacturer-data). En un concierto el controlador descarta el ruido del
    // estadio (miles de pulseras/beacons/otros teléfonos) ANTES de llegar a la app — palanca nº1 de robustez a escala;
    // antes el auto-escaneo en primer plano iba sin filtro. Solo nos interesan anuncios NEXO de todos modos.
    _safeNativeCall(self.nativePlugin, 'startScan', { filtered: true, who: 'auto' })
      .then(function(r) {
        if (r && r.started === false) { self._scanBlockedUntil = Date.now() + Math.max(500, Math.min(31000, Number(r.retryInMs) || 31000)); return; } // M1c: cupo de todo el proceso (nativo)
        self._scanFailBackoff = 0;
        if (self._btOffLogged) { console.log('[BLEInterface] Bluetooth encendido otra vez'); }
        self._btOffUntil = 0; self._btOffLogged = false;
        self.isScanning = true;
        self._autoScanActive = true;
        var token = self._autoScanToken = (self._autoScanToken || 0) + 1;
        self.updateScanButton();
        setTimeout(function() {
          // Solo si sigue siendo este escaneo automático (no cortar uno posterior del usuario)
          if (self._autoScanToken !== token || !self._autoScanActive) return;
          self._autoScanActive = false;
          if (self.isScanning && _hasNativeMethod(self.nativePlugin, 'stopScan')) {
            _safeNativeCall(self.nativePlugin, 'stopScan', {}).then(function() {
              self.isScanning = false;
              self.updateScanButton();
            }).catch(function() {
              self.isScanning = false;
              self.updateScanButton();
            });
          }
        }, 6000);
      }).catch(function(e) {
        if (/desactivad|disabled|turned off|not enabled|bluetooth.*off/i.test(String((e && e.message) || ''))) { self._noteBtOff(); return; }
        console.warn('[BLEInterface] Auto-scan fallo:', e.message);
      });
  },

  // Build 2838: compuerta global de arranques de escaneo. ¿Está llena la ventana de Android (5/30 s)? Poda y mira.
  // Este es el tope del USUARIO (_scanWindowMax); el fondo usa _scanWindowFullBg (uno por debajo, cupo reservado).
  _scanWindowFull() {
    var now = Date.now();
    var win = this._scanWindowMs || 30000;
    this._scanStartTimes = (this._scanStartTimes || []).filter(function(t) { return now - t < win; });
    return _scanWindowFullAt(this._scanStartTimes.length, this._scanWindowMax || 4);
  },

  // Build 2959: compuerta del FONDO. Usa _bgScanWindowMax (< _scanWindowMax), así el bucle de reconexión deja siempre
  // al menos un arranque libre en la ventana para el escaneo del usuario. Cuenta la MISMA ventana deslizante.
  _scanWindowFullBg() {
    var now = Date.now();
    var win = this._scanWindowMs || 30000;
    this._scanStartTimes = (this._scanStartTimes || []).filter(function(t) { return now - t < win; });
    return _scanWindowFullAt(this._scanStartTimes.length, this._bgScanWindowMax || 3);
  },

  _noteScanStart() {
    this._scanStartTimes = this._scanStartTimes || [];
    this._scanStartTimes.push(Date.now());
  },

  // Cuánto falta (ms) para que se libere un hueco en la ventana de 30 s.
  _scanWindowWaitMs() {
    var now = Date.now();
    var win = this._scanWindowMs || 30000;
    var max = this._scanWindowMax || 4;
    var arr = (this._scanStartTimes || []).filter(function(t) { return now - t < win; }).sort(function(a, b) { return a - b; });
    if (arr.length < max) return 0;
    return Math.max(0, win - (now - arr[arr.length - max]) + 60);
  },

  // Build 2838: máquina de recuperación ante onScanFailed. Android a veces NO avisa del throttle (Nordic Scanner-Compat
  // #18), así que la compuerta es la defensa primaria; esto cubre el camino del error explícito (stack ocupado, sin
  // recursos de hardware en multitud, etc.). Receta por código (guía Punchthrough + AOSP ScanCallback).
  _onScanFailed(data) {
    var self = this;
    var code = (data && typeof data.errorCode === 'number') ? data.errorCode : 0;
    try { self.isScanning = false; self._autoScanActive = false; self.updateScanButton(); } catch (e) {}
    // 1 = ALREADY_STARTED: ya hay un escaneo; no es un fallo. Se trata como «sigue buscando».
    if (code === 1) { self.isScanning = true; try { self.updateScanButton(); } catch (e) {} return; }
    // 4 = FEATURE_UNSUPPORTED: este equipo no puede escanear como se pidió → no reintentar en bucle.
    if (code === 4) { self._scanUnsupported = true; return; }
    var now = Date.now();
    var wantScan = !!(self._scanCal && self._scanCal.active().length) || (self._userScanWanted || 0) > now; // escalón 3: calendario en curso
    // 6 = SCANNING_TOO_FREQUENTLY (a veces aflora como 2 = APPLICATION_REGISTRATION_FAILED): esperar a vaciar la
    // ventana de 30 s y un solo reintento.
    if (code === 6 || code === 2) {
      self._scanBlockedUntil = now + 31000;
      self._scanStartTimes = []; // para Android la ventana está «llena»; dejar que se enfríe
      if (wantScan) self._scheduleScanRetry((self._scanBlockedUntil - now) + 100);
      return;
    }
    // 3 = INTERNAL_ERROR, 5 = OUT_OF_HARDWARE_RESOURCES: backoff exponencial corto y acotado.
    if (code === 3 || code === 5) {
      self._scanFailBackoff = Math.min(self._scanFailBackoff ? self._scanFailBackoff * 2 : 1500, 12000);
      if (wantScan) self._scheduleScanRetry(self._scanFailBackoff);
      return;
    }
    // Otros códigos: un reintento suave.
    if (wantScan) self._scheduleScanRetry(2000);
  },

  _scheduleScanRetry(ms) {
    var self = this;
    if (self._scanDeferTimer) clearTimeout(self._scanDeferTimer);
    self._scanDeferTimer = setTimeout(function() {
      self._scanDeferTimer = null;
      if (self.isScanning) return;
      if (Date.now() < (self._scanBlockedUntil || 0)) { self._scheduleScanRetry((self._scanBlockedUntil - Date.now()) + 100); return; }
      self._lastAutoScanAt = 0; // reintento deliberado de recuperación: no lo frena el throttle de 8 s (la ventana 5/30 s sí lo protege)
      self._autoScanForKnownContacts();
    }, Math.max(200, ms || 2000));
  },

  onDeviceFound(device) {
    var deviceId = device.id || '';
    if (!deviceId) return;
    var nexoId = device.nexoId || '';
    if (!nexoId || nexoId.length !== 10 || nexoId.indexOf('NX') !== 0) {
      return;
    }
    var nd = _normMac(deviceId);
    var nx = _normId(nexoId);
    if (nd && nx) {
      this._nexoIdToMac.set(nx, nd);
      this._macToNexoId.set(nd, nx);
    }
    var isContact = _isBLEContact(nexoId);
    if (isContact) {
      nearNote(nx, device.rssi); // 3345 (modo multitud): su señal, para «Buscar a…» (find_near.js)
      var contacts = _getBLEContacts();
      var idx = contacts.findIndex(function(c) {
        return _normId(c.nexoId || c.deviceUUID) === nx;
      });
      // 3345 (EDC, docs/EDC_LIMITES.md «ver a un contacto en el escaneo guarda toda la libreta»): con la pantalla de buscar el escaneo
      // no para y cada contacto cercano avisa cada segundo. La libreta se guarda y la lista se repinta solo si algo cambia (deja de
      // estar en línea, otra dirección, otro nombre) o cada 15 s (lo «en línea» mira el último minuto)
      var c0 = idx >= 0 ? contacts[idx] : null;
      var fixName = !!(c0 && device.name && !_isGenericName(device.name) && _isGenericName(c0.name));
      var changed = !c0 || !c0.online || c0.deviceId !== deviceId || fixName || Date.now() - (c0.lastSeen || 0) > 15000;
      if (c0 && changed) {
        c0.online = true;
        c0.lastSeen = Date.now();
        c0.deviceId = deviceId;
        if (fixName) c0.name = device.name;
        _saveBLEContacts(contacts);
      }
      if (changed) {
        this.renderContactsList();
        this.renderOnlineStrip();
      }
      // Fase 2 de Bluetooth, paso 3: aquí la app decidía si conectaba con el contacto recién visto (¿ya hay otro enlace bueno?, ¿se
      // acaba de cerrar por repetido?, ¿lo cortó el otro?…). Ya no decide: el nativo sabe que se le quiere (lista de deseos) y que
      // está cerca (`linkSeen`, en ble_native_events `_onScanFound`), y llama él con UNA regla.
      return;
    }
    var existing = this.foundDevices.get(nx);
    if (!existing) {
      device.lastSeen = Date.now();
      device.deviceUUID = nexoId;
      this.foundDevices.set(nx, device);
      // Escaneo de Jump (buscar camino para otros): no avisar de "dispositivo nuevo"
      if (!this._relayScan) { this.newDevicesCount++; this.updateBadge(); }
      this._newBarSoon(!!device.kx); // 3184 (estudio EDC 17-11): agrupado (antes, la lista entera con cada aviso del escaneo); su kx, al momento
    } else {
      existing.id = deviceId;
      existing.name = !_isGenericName(device.name) ? device.name : (existing.name || device.name || '');
      existing.rssi = device.rssi;
      existing.lastSeen = Date.now();
      existing.deviceUUID = nexoId;
      this.foundDevices.set(nx, existing);
      this._newBarSoon(!!device.kx); // 3184
    }
  },

  _addNewDevice(deviceId) {
    var self = this;
    if (!deviceId) {
      var bar = this.elements.newDeviceBar;
      if (bar && bar.dataset) {
        deviceId = bar.dataset.deviceId || '';
      }
    }
    var device = this.foundDevices.get(deviceId) || (this._recentFound && this._recentFound.get(deviceId));
    // Ronda 2764 (informe del dueño: "al pulsar agregar no pasaba nada"): nunca en silencio
    if (!device) {
      console.warn('[ADD] Agregar ' + deviceId + ': ya no está en la lista (se dejó de ver); se vuelve a buscar');
      _showToast(t('add_toast_gone', 'Ya no se ve ese teléfono. Buscando otra vez…'), 'warn');
      this.foundDevices.delete(deviceId); this.renderNewDeviceBar();
      if (!this.isScanning && typeof this.toggleScan === 'function') this.toggleScan();
      return;
    }
    var name = _niceName(device.name, device.deviceUUID);
    var nexoId = device.deviceUUID || '';
    if (!nexoId || nexoId.length !== 10 || nexoId.indexOf('NX') !== 0) {
      console.warn('[ADD] Agregar: sin NEXO ID (' + nexoId + ')');
      _showToast(t('add_toast_noid', 'No se pudo agregar: ese teléfono no dijo su Nexbeat ID. Que abra "Agregar" y vuelve a buscar.'), 'warn');
      return;
    }
    console.log('[ADD] Agregar ' + _normId(nexoId) + ' (' + name + ') por ' + (device.id || deviceId));
    if (!_isBLEContact(nexoId)) {
      // 3207 (dueño 17-11: «el mismo protocolo de aceptar un contacto como en dispositivos lejanos»): ya no se agrega al momento:
      // se le manda una SOLICITUD y queda agregado cuando la acepta (ble_near_req.js)
      this._nearRequest(nexoId, name, device);
    } else {
      var contacts = _getBLEContacts();
      var idx = contacts.findIndex(function(c) {
        return _normId(c.nexoId || c.deviceUUID) === _normId(nexoId);
      });
      if (idx >= 0) {
        contacts[idx].deviceId = device.id || contacts[idx].deviceId;
        contacts[idx].lastSeen = Date.now();
        contacts[idx].online = true;
        _saveBLEContacts(contacts);
      }
    }
    // «Agregar» es intención del usuario: deseo «a mano» (el nativo hace un intento ya, aunque el contacto estuviera en espera)
    this._linkSeenTell(device.id || deviceId, nexoId, device.rssi, false);
    this._wantLink(nexoId, { manual: true, why: 'agregar' });
    // Ronda 2764: si ya estaba conectado, su kx (clave y nombre del teléfono) no se repetía: se le pide
    if (typeof this._sendKx === 'function' && device.id && !/^(lan|net)/i.test(String(device.id))) { var selfK = this; setTimeout(function() { selfK._sendKx(device.id, true, true); }, 800); }
    this.foundDevices.delete(deviceId);
    this.renderNewDeviceBar();
    this.renderContactsList();
    this.renderOnlineStrip();
    this.togglePanel();
  },

  // Fase 2 de Bluetooth, paso 3: aquí estaban la pausa por «sin servicio», el «¿está cerca?» y la conexión automática de la app (con
  // su tope y su reintento). Lo que queda de «conectar» es pedir: `_wantLink` (ble_link_view.js); la pausa y la cercanía se LEEN de
  // la foto del nativo (`btPaused`, `btNear`).

  disconnect(deviceId) {
    var self = this;
    if (self.isDummyMode || !deviceId) return Promise.resolve();
    baseCut(self, deviceId, 'app');
    self._dropLinkMac(deviceId, 'la app'); // paso 3: se suelta; el nativo corta los dos papeles
    if (self._activeChatDeviceId) { self._activeChatDeviceId = null; self._activeChatDeviceIdNative = null; self.updateBadge(); }
    return Promise.resolve();
  },
};
