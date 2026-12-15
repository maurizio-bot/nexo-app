import { RELAY_BG_PROBE_MS } from './net_link_shared.js';
// Métodos de NetLink: VOLVER A PRIMER PLANO (D2). Diagnóstico real APK 3479: tras ~2,5 h en segundo plano los enlaces NET tardaron ~9 min
// en volver (caída de 4 enlaces 03:04:55, ENL+ 03:13:44). Causas medidas en el código: la vuelta dependía SOLO de visibilitychange (en un
// WebView congelado llega tarde), no limpiaba los relés apartados por flap (5→10→20 min), y un relé «abierto» sin haber recibido nada desde
// que se ocultó la app (zombi) esperaba al sondeo. Aquí: UNA función idempotente que llaman visibilitychange (visible) y los eventos
// resume / appStateChange de Capacitor; la limpieza corre una vez por vuelta.
var ENTRY_MS = 600000;          // igual que net_link.js: ≥ 10 min fuera = entrada nueva
var FG_ZOMBI_AWAY_MS = 120000;  // desde esto fuera, un relé sin recibir nada desde que se ocultó se da por zombi (igual que RELAY_IDLE_PROBE_MS); antes, solo el sondeo
var FG_DEDUP_MS = 15000;        // un segundo aviso de vuelta (visibilitychange tras resume, o al revés) dentro de este margen no repite nada
export const netVolver = {
  // Escucha de Capacitor App (resume / appStateChange / pause). Con guardas: sin el plugin (navegador, pruebas) no hace nada.
  _fgListen() {
    var self = this;
    var App = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (!App || typeof App.addListener !== 'function' || self._fgWired) return false;
    self._fgWired = true;
    var reg = function(ev, fn) { try { var p = App.addListener(ev, fn); if (p && typeof p.catch === 'function') p.catch(function() {}); } catch (e) {} };
    var pausa = function() { if (!self._pauseAt) self._pauseAt = Date.now(); };
    reg('resume', function() { self._onForeground('resume'); });
    reg('pause', pausa);
    reg('appStateChange', function(st) { if (st && st.isActive) self._onForeground('appStateChange'); else if (st && st.isActive === false) pausa(); });
    return true;
  },
  // Volvió la app a primer plano (por el evento que sea). why = quién avisó, para el registro.
  _onForeground(why) {
    var self = this, now = Date.now();
    var hids = [self._hiddenAt, self._pauseAt].filter(function(t) { return t > 0; });
    var hid = hids.length ? Math.min.apply(null, hids) : 0;
    if (!hid && self._fgAt && now - self._fgAt < FG_DEDUP_MS) return false; // ya se atendió esta vuelta (c1: una sola vez por vuelta)
    self._fgAt = now;
    var away = hid ? now - hid : 0;
    var sida = 0, zomb = 0, reabro = 0, urls = new Set(typeof self.relayUrls === 'function' ? self.relayUrls() : []);
    // Tras un rato en segundo plano las conexiones pueden haberse caído: reconectar ya (sin esperar la pausa)
    self.relays.forEach(function(r) { r.retryAt = 0; r.backoff = 2000; });
    if (hid && away >= RELAY_BG_PROBE_MS) {
      self.relays.forEach(function(r, u) {
        if (r.gw) return; // los puentes Bluetooth no dependen de la red del teléfono
        if (r._sidelined || r.sideN) sida++;
        // los relés apartados por flap (5→10→20 min) y los fallos de antes de irse no cuentan: se empieza de cero
        r._sidelined = false; r.sideN = 0; r.fails = 0; r.flapTimes = []; r.retryAt = 0; r.backoff = 2000;
        // zombi (c2): abierto pero sin recibir NADA desde que se ocultó la app (tras un fondo largo): se cierra y se reabre ya
        if (away >= FG_ZOMBI_AWAY_MS && r.open && r.ws && (r.rxAt || 0) < hid) { zomb++; reabro++; self._dropDead(u, r, 'al volver a la app'); return; }
        if (!r.ws && !r.open && urls.has(u)) { reabro++; try { self._connect(u); } catch (e) {} }
      });
      // 3011: y las que siguen «abiertas» pueden estar muertas sin saberlo (S24 3010: 12 min fuera → todo ✗): comprobarlas
      self._probeRelays('al volver a la app');
      self._fgOpenT0 = now;
      console.log('[NET] Vuelta a primer plano (' + why + ') tras ' + Math.round(away / 1000) + ' s: zombis ' + zomb + ', apartados liberados ' + sida + ', reabro ' + reabro); // i18n-ok: registro
    }
    if (!hid || away >= ENTRY_MS) self._entry = (self._entry || 0) + 1; // 06-12: entrada nueva (≥ 10 min fuera)
    self._hiddenAt = 0; self._pauseAt = 0;
    self._drainPending = true; // 3033: lo que llegó en segundo plano entra al chat ya, sin esperar a los relés
    self._arrBegin(); // puerta de llegadas (dueño 09-12)
    self._backAt = now; // 30-11: margen al volver (ver «En línea / desconectado»)
    Promise.resolve(self.tick()).then(function() { self._helloAll(true); });
    return true;
  },
  // c4: el primer relé que abre tras la vuelta (lo llama el onopen de _connect)
  _fgFirstOpen() {
    if (!this._fgOpenT0) return;
    var ms = Date.now() - this._fgOpenT0; this._fgOpenT0 = 0;
    console.log('[NET] Primer relé abierto tras la vuelta en ' + ms + ' ms'); // i18n-ok: registro
  },
};
