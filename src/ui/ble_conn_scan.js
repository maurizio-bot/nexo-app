import { baseCut } from './ble_base.js';
import { _hasNativeMethod, _safeNativeCall, _normMac, _normId, _isBLEContact, _getBLEContacts, _isGenericName, _saveBLEContacts, _showToast, _niceName } from './ble_helpers.js';
import { t } from './i18n.js';
import { nearNote } from './find_near.js';
import { btOffAviso, btChatMira } from './bt_aviso.js'; import { isBlocked } from './bloqueo.js';
import { agEtapa, agTiene, agCorto } from './agregar_diag.js'; // chico 9: diagnóstico de «Agregar»
// Métodos de BLE_CONNECTION_METHODS: búsqueda de contactos conocidos, ventanas de escaneo, teléfonos encontrados y conexión GATT automática.
// Reestructuración 23-11: movidos TAL CUAL desde ble_connections.js, que los une en BLE_CONNECTION_METHODS.

// ¿El nativo rechazó porque el Bluetooth está apagado?
function _esBtApagado(e) { return /desactivad|disabled|turned off|not enabled|bluetooth.*off/i.test(String((e && e.message) || '')); }

export const BLE_CONN_SCAN = {

  // M1c paso B (06-12; CALIDAD_CAMINOS M1c, plan 28-11 paso 4): la app ya NO decide los escaneos. Aquí solo se PIDE al único escáner del
  // proceso (nativo: ScanRunner + ScanPlan), diciendo quién pide: 'calendario' (una vuelta del calendario de un contacto en falla),
  // 'presencia' (la mirada al volver a la app) o 'puente' (Jump busca camino), y si hay una transferencia. El nativo decide si entra en
  // el escaneo en marcha (no se reinicia: se alarga), si espera el cupo de Android de TODO el proceso (4 por 30 s; el 5.º es del
  // usuario) o el ritmo con transferencia (uno cada 60 s como mucho, sin parar del todo) y, si toca esperar, lo arranca él solo a su hora.
  // Fuera de aquí: la compuerta de 5/30 s de la app (solo contaba los suyos), el freno de 8 s, el reintento tras onScanFailed y el aplazado
  // por transferencia (que podía dejar 3 min sin buscar). PORQUÉ: dos que deciden por separado chocaban con el límite de Android sin verlo.
  _autoScanForKnownContacts(opts) {
    var self = this;
    if (self._cameraBlePaused) return;
    if (self._btIsOff()) return;
    if (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'startScan')) return;
    var who = (opts && opts.who) || 'calendario';
    var xfer = !!(self._transferActive && self._transferActive(true));
    // lo de «dispositivos nuevos» se vacía solo si no hay ya un escaneo en marcha (el del usuario, p. ej.: no borrarle lo que encontró)
    if (!self.isScanning) {
      // v6.12.0: lo que se ve en "dispositivos nuevos" sigue sirviendo hasta que el escaneo lo vuelva a encontrar
      self._recentFound = new Map(self.foundDevices);
      self.foundDevices.clear();
    }
    console.log('[BLEInterface] Auto-scan pedido (' + who + ')'); // i18n-ok: registro para el diagnóstico
    // Build 2838: SIEMPRE con el filtro NEXO (manufacturer-data): en un concierto el controlador descarta el ruido antes de llegar a la app
    return _safeNativeCall(self.nativePlugin, 'startScan', { filtered: true, who: who, xfer: xfer })
      .then(function(r) {
        if (self._btOffLogged) { console.log('[BLEInterface] Bluetooth encendido otra vez'); }
        self._btOffUntil = 0; self._btOffLogged = false; btChatMira(self);
        if (self._scanCal && self._scanCal.sigue(Date.now())) self._calArm(false); // F-34
        if (r && r.started === false) {
          if (r.motivo === 'transferencia') console.log('[BLEInterface] Búsqueda aplazada: transferencia en curso; el nativo la arranca en ' + Math.round((Number(r.retryInMs) || 0) / 1000) + ' s'); // i18n-ok: registro
          else console.log('[BLEInterface] Búsqueda en espera (' + (r.motivo || 'turno') + '): el nativo la arranca en ' + Math.round((Number(r.retryInMs) || 0) / 1000) + ' s'); // i18n-ok: registro
          return r;
        }
        self._vueltasBusca = (self._vueltasBusca || 0) + 1; // cuántas arrancaron de verdad (passOido: quién se dejó de oír)
        self._scanOn(true);
        return r;
      }).catch(function(e) {
        if (_esBtApagado(e)) { self._noteBtOff(); return; }
        console.warn('[BLEInterface] Auto-scan fallo:', e && e.message);
      });
  },

  // F-34 (diagnóstico de un S24): el nativo rechazó la búsqueda del usuario («Agregar», «Buscar», «Reintentar»). Con el Bluetooth
  // apagado no es un error: sale el aviso de siempre (bt_aviso.js) y al encenderse busca sola. Cualquier otro fallo sigue su camino
  // (se relanza): tiene que llegar al diagnóstico.
  _userScanFallo(e) {
    if (!_esBtApagado(e)) throw e;
    this._userScanWanted = 0;
    this._scanOn(false);
    this._noteBtOff();
    btOffAviso(this);
  },

  // El escaneo del proceso arrancó o paró (nativo: onScanState / onScanStopped; o la respuesta de startScan): el botón y «buscando».
  _scanOn(on) {
    var self = this;
    if (!!self.isScanning === !!on) return;
    self.isScanning = !!on;
    if (!on) self._autoScanActive = false;
    try { self.updateScanButton(); } catch (e) {}
  },

  // Build 2838 / M1c paso B: onScanFailed. La recuperación (cuándo reintentar según el código) la lleva el nativo (ScanPlan: 31 s tras
  // 6/2, 1,5→12 s tras 3/5, nunca tras 4 hasta encender el Bluetooth); aquí solo se refleja en la pantalla.
  _onScanFailed(data) {
    var code = (data && typeof data.errorCode === 'number') ? data.errorCode : 0;
    if (code === 1) return; // ALREADY_STARTED: ya hay un escaneo; sigue buscando
    this._scanOn(false);
    if (code === 4) this._scanUnsupported = true; // FEATURE_UNSUPPORTED: para el aviso del botón «Buscar»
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
    // S4 (seguridad 3341, P-6): el anuncio solo es «visto cerca»; con clave del contacto, el mapa lo escribe solo la prueba (_linkProof)
    if (nd && nx && !this._macToNexoId.get(nd) && !this._nexoIdToMac.get(nx) && !this._contactKey(nx)) {
      this._pairSet(nd, nx); // S4: par + tope 300 (ble_send._pairSet)
    }
    var isContact = _isBLEContact(nexoId);
    try { if (isContact && typeof this._dormidoVida === 'function') this._dormidoVida(nx, 'adv'); } catch (e) {} // Z dormido d5: reaparece
    if (isContact) {
      nearNote(nx, device.media < 0 ? device.media : device.rssi, 0, device.coded === true); // 3345 (modo multitud): su señal, para «Buscar a…» (find_near.js)
      var contacts = _getBLEContacts();
      var idx = contacts.findIndex(function(c) {
        return _normId(c.nexoId || c.deviceUUID) === nx;
      });
      // 3345 (EDC, docs/EDC_LIMITES.md «ver a un contacto en el escaneo guarda toda la libreta»): con la pantalla de buscar el escaneo
      // no para y cada contacto cercano avisa cada segundo. La libreta se guarda solo si algo cambia (deja de estar en línea, otra
      // dirección, otro nombre) o cada 15 s; la lista se repinta solo si cambia su nombre (F-3b: el camino lo pinta aro_camino.js)
      var c0 = idx >= 0 ? contacts[idx] : null;
      var fixName = !!(c0 && device.name && !_isGenericName(device.name) && _isGenericName(c0.name));
      // S4 (P-6): «en línea» y la dirección en la libreta solo si esta dirección ya es SUYA (probada o la de siempre); un anuncio con su
      // NEXO ID desde otra dirección solo cuenta como «visto cerca» (nearNote, arriba), sin envenenar la libreta
      var mine = _normId(this._macToNexoId.get(nd) || '') === nx;
      var changed = mine && (!c0 || !c0.online || c0.deviceId !== deviceId || fixName || Date.now() - (c0.lastSeen || 0) > 15000);
      if (c0 && changed) {
        c0.online = true;
        c0.lastSeen = Date.now();
        c0.deviceId = deviceId;
        if (fixName) c0.name = device.name;
        _saveBLEContacts(contacts);
      }
      if (changed && (fixName || !c0)) this.renderContactsList();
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
      agEtapa(nx, 'visto', 'rssi=' + device.rssi + (device.kx ? ' kx' : '')); // chico 9
      if (agTiene(deviceId, 'identificando')) agEtapa(deviceId, 'identificado', 'nx=' + agCorto(nx)); // revisora 19:12 (1)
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
    if (typeof this._cercaPendiente === 'function') this._cercaPendiente(nexoId, device); // F-79: le debo una solicitud que por internet no le llega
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
    console.log('[ADD] Agregar ' + _normId(nexoId) + ' por ' + (device.id || deviceId)); // S6 (E-6): sin el nombre de quien aún no es contacto // i18n-ok: registro
    if (!_isBLEContact(nexoId)) {
      // 3207 (dueño 17-11: «el mismo protocolo de aceptar un contacto como en dispositivos lejanos»): ya no se agrega al momento:
      // se le manda una SOLICITUD y queda agregado cuando la acepta (ble_near_req.js)
      this._nearRequest(nexoId, name, device);
      if (isBlocked(nexoId)) return; // F-104: no salió nada: ni enlace ni llave, y «Agregar» se queda como está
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
    this._nearEnlaza(device.id || deviceId, nexoId, device.rssi); // cuenta_vieja.js: deseo «a mano» y su kx
    this.foundDevices.delete(deviceId);
    this.renderNewDeviceBar();
    this.renderContactsList();
    // 14-12: CERRAR «Agregar», no alternarlo: también se agrega con él cerrado (primeros pasos, permiso de Bluetooth 50 ms después) y
    // togglePanel() lo abría sin que nadie lo pidiera, encima de lo que estuviera a la vista
    if (this.elements.panel && this.elements.panel.classList.contains('active')) this.togglePanel();
  },

  // Fase 2 de Bluetooth, paso 3: aquí estaban la pausa por «sin servicio», el «¿está cerca?» y la conexión automática de la app (con
  // su tope y su reintento). Lo que queda de «conectar» es pedir: `_wantLink` (ble_link_view.js); la pausa y la cercanía se LEEN de
  // la foto del nativo (`btPaused`, `btNear`).

  disconnect(deviceId) {
    var self = this;
    if (self.isDummyMode || !deviceId) return Promise.resolve();
    baseCut(self, deviceId);
    self._dropLinkMac(deviceId, 'la app'); // paso 3: se suelta; el nativo corta los dos papeles
    if (self._activeChatDeviceId) { self._activeChatDeviceId = null; self._activeChatDeviceIdNative = null; self.updateBadge(); }
    return Promise.resolve();
  },
};
