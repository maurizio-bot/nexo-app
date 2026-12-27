// ble_relay_bateria.js — cuándo este teléfono hace de puente según su batería. Sacado tal cual de ble_relay.js (tope de 1000 líneas), F-210.
import { LOW_BATTERY_PCT, LOW_BATTERY_PCT_SAVER } from './ble_relay_conf.js';
function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
export const BATERIA = {
  _refreshPower() {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.getPowerStatus !== 'function' || Date.now() - self.power.ts < 60000) return;
    self.power.ts = Date.now();
    pl.getPowerStatus().then(function(r) {
      if (!r) return;
      var was = self.canRelay();
      self.power = { level: Number(r.level), charging: !!r.charging, powerSave: !!r.powerSave, ts: Date.now() };
      var now = self.canRelay();
      if (was !== now) {
        console.log('[JUMP] ' + (now ? 'Vuelvo a hacer de puente' : self._relayStopReason() + ': dejo de hacer de puente'));
        self._advertise();
      }
    }).catch(function() {});
  },

  canRelay() {
    var p = this.power;
    if (p.charging) return true;                  // cargando: siempre
    if (!(p.level >= 0)) return true;             // sin dato de batería: no bloquear (compat.)
    // P7 (dueño 01-11): el modo-ahorro YA NO para el puente por sí solo. Solo manda la batería: en ahorro se pide más
    // holgura (30 %); sin ahorro, el umbral normal (15 %). Así al 82 % con ahorro SÍ se hace de puente (antes se cortaba).
    return p.level >= (p.powerSave ? LOW_BATTERY_PCT_SAVER : LOW_BATTERY_PCT);
  },
  // P7: motivo (para el registro) por el que NO se hace de puente ahora — batería baja de verdad, o ahorro con batería media
  _relayStopReason() {
    var p = this.power;
    if (p.level >= 0 && p.level < LOW_BATTERY_PCT) return 'Batería baja (' + p.level + ' %)';
    if (p.powerSave) return 'Ahorro de energía (' + p.level + ' %)';
    return 'No hago de puente';
  },
};
