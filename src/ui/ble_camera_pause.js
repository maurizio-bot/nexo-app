/**
 * NEXO — Pausa del Bluetooth mientras la cámara está abierta (métodos de BLEInterface sacados de ble_interface.js en
 * la ronda 2752, sin cambios).
 */
import { BLE_STATES, _hasNativeMethod, _normMac, _safeNativeCall } from './ble_helpers.js';
import { baseCut } from './ble_base.js';


export const BLE_CAMERA_METHODS = {
  pauseBLEForCamera() {
    var self = this;
    if (self._cameraBlePaused) return;
    console.log('[BLEInterface] pauseBLEForCamera');
    self._cameraBlePaused = true;
    self._camPauseAt = Date.now(); // diag 3302: calidad_live no cuenta como cambio de camino la ida y vuelta de la pausa
    self._cameraBlePausedDevices = [];
    try { self._linkWantsSoon(0); } catch (eW) {} // paso 3: con la cámara abierta no se quiere a nadie por Bluetooth
    self._cameraBleWasAdvertising = self.isAdvertising;

    // Detener scan
    if (self.isScanning && self.nativePlugin && _hasNativeMethod(self.nativePlugin, 'stopScan')) {
      _safeNativeCall(self.nativePlugin, 'stopScan', {}).catch(function() {});
      self.isScanning = false;
      self.updateScanButton();
    }

    // Guardar dispositivos conectados y desconectarlos
    self.connectedDevices.forEach(function(device, deviceId) {
      self._cameraBlePausedDevices.push({
        deviceId: deviceId,
        deviceUUID: device.deviceUUID || self._macToNexoId.get(_normMac(deviceId)),
        name: device.name
      });
      // paso 3: se suelta (el nativo corta los dos papeles; no es un fallo) y, con la cámara abierta, la lista de deseos queda vacía
      baseCut(self, deviceId, 'camara');
      self._dropLinkMac(deviceId, 'camara');
      self.connectedDevices.delete(deviceId);
      self._setDeviceState(deviceId, BLE_STATES.DISCONNECTED);
    });

    // Parar advertising
    if (self.isAdvertising && self.nativePlugin && _hasNativeMethod(self.nativePlugin, 'stopAdvertising')) {
      _safeNativeCall(self.nativePlugin, 'stopAdvertising', {}).catch(function() {});
      self.isAdvertising = false;
      self.updateVisibilityButton();
    }
  },

  resumeBLEAfterCamera() {
    var self = this;
    if (!self._cameraBlePaused) return Promise.resolve();
    console.log('[BLEInterface] resumeBLEAfterCamera — reconectando', self._cameraBlePausedDevices.length, 'dispositivos');

    self._cameraBlePaused = false;
    self._camResumeAt = Date.now();
    try { self._linkWantsSoon(0); } catch (eW) {}

    // Notificar a todos los waiters
    var waiters = self._cameraBleResumeWaiters.slice();
    self._cameraBleResumeWaiters = [];
    waiters.forEach(function(w) { try { w.resolve(); } catch (e) {} });

    // Restaurar advertising
    if (self._cameraBleWasAdvertising && self.nativePlugin && _hasNativeMethod(self.nativePlugin, 'startAdvertising')) {
      _safeNativeCall(self.nativePlugin, 'startAdvertising', {}).then(function() {
        self.isAdvertising = true;
        self.updateVisibilityButton();
      }).catch(function() {});
    }

    // Reconexión ACTIVA de los dispositivos que se desconectaron
    var devices = self._cameraBlePausedDevices.slice();
    // diag 3302: la desconexión del enlace soltado puede llegar del nativo DESPUÉS de reanudar (0,7 s medido): se reconoce ~3 s
    self._camSoltadas = new Map();
    devices.forEach(function(d) { var m = _normMac(d.deviceId); if (m) self._camSoltadas.set(m, Date.now() + 3000); });
    self._cameraBlePausedDevices = [];

    var reconnectPromises = devices.map(function(d) {
      return new Promise(function(resolve) {
        setTimeout(function() {
          // paso 3: se vuelve a querer a quien estaba enlazado, «a mano» (un intento ya, sin esperar el rato de «lo soltamos nosotros»)
          if (d.deviceUUID) self._wantLink(d.deviceUUID, { manual: true, why: 'camara' });
          resolve();
        }, 300 + Math.random() * 400);
      });
    });

    return Promise.all(reconnectPromises).then(function() {
      // escalón 3: tras la cámara, los calendarios de búsqueda en falla siguen (sin escaneo «de seguridad» suelto)
      setTimeout(function() { try { self._calArm(false); } catch (e) {} }, 800);
    });
  },

  _waitIfCameraPaused() {
    var self = this;
    return new Promise(function(resolve, reject) {
      if (!self._cameraBlePaused) {
        resolve();
        return;
      }
      console.log('[BLEInterface] Esperando a que se reanude BLE tras cámara…');
      var timer = setTimeout(function() {
        // Timeout de seguridad: forzar resume
        console.warn('[BLEInterface] Timeout esperando resume de cámara — forzando');
        self._cameraBlePaused = false;
        var waiters = self._cameraBleResumeWaiters.slice();
        self._cameraBleResumeWaiters = [];
        waiters.forEach(function(w) { try { w.resolve(); } catch (e) {} });
        resolve();
      }, 8000);
      self._cameraBleResumeWaiters.push({
        resolve: function() { clearTimeout(timer); resolve(); },
        reject: function(err) { clearTimeout(timer); reject(err); }
      });
    });
  }
};
