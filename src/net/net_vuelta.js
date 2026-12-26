// net_vuelta.js — F-197 (dueño 26-12, «salir de la app y volver»). Al volver, la escucha nativa sigue hasta que la app tiene un relé VIVO: abierto,
// con mi suscripción confirmada y con una respuesta dada después de volver (una conexión que murió mientras dormía sigue diciendo «abierta»).
// Entonces la app se lo dice (netBgSuelta) y recoge lo último que oyó. Sin ese aviso, el nativo para solo a su tope (RelevoVuelta.kt). Métodos de NetLink.
import { _plugin } from './net_link_shared.js';
var MIRA_MS = 200, TOPE_MS = 20000, DORMIDO_MS = 5000, POCO_MS = 10000;

export const netVuelta = {
  _vueltaIni(ocultaMs) {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.netBgSuelta !== 'function') return;
    // Sin cambio de visibilidad también se vuelve: arranque con el teléfono ya escuchando, un diálogo encima (init y onAppStateChange)
    if (self._vuelta || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
    var v = self._vuelta = { at: Date.now() };
    // Tras 10 s oculta ya se comprueban todos (_probeRelays). Si fue menos, basta preguntar a dos; si callan, a todos
    if (!(ocultaMs >= POCO_MS)) {
      var dos = Array.from(self.relays.values()).filter(function(r) { return r.open && r.ws && !r.gw; }).slice(0, 2);
      if (dos.length) self._sendProbe(dos, v.at, function(ok) { if (!ok && self._vuelta === v) self._probeRelays('al volver a la app'); });
    }
    var mira = function() {
      if (self._vuelta !== v) return;
      if (!self._releVivo(v.at)) { if (Date.now() - v.at < TOPE_MS) setTimeout(mira, MIRA_MS); else self._vuelta = null; return; }
      self._vuelta = null;
      Promise.resolve(pl.netBgSuelta()).then(function(x) {
        if (x && x.seguia) console.log('[NET] De vuelta en la app: relé vivo a los ' + ((Date.now() - v.at) / 1000).toFixed(1) + ' s; hasta ahí escuchó el teléfono'); // i18n-ok: registro
        if (!x || x.seguia !== false) self._bgNuevo();
      }).catch(function() { self._bgNuevo(); });
    };
    mira();
  },
  _vueltaFin() { this._vuelta = null; }, // se ocultó otra vez: el nativo no llegó a soltar
  _releVivo(desde) {
    return Array.from(this.relays.values()).some(function(r) { return !r.gw && r.open && r.ws && r.sub && r.liveSub === r.sub && Math.max(r.eoseAt || 0, r.probeOkAt || 0) >= desde; });
  },
  // El nativo oyó algo con la app a la vista, o acaba de soltar: entra ya, sin esperar al latido de 15 s
  _bgNuevo() {
    if (this.inTags.size || this.reqTags.size) { this._drainPending = false; return this._drainBg(); }
    this._drainPending = true;
  },
  // Una recogida en curso y, como mucho, otra detrás, que ya ve lo último: una ráfaga no lanza una por mensaje. Si la de ahora no acaba
  // (el puente con el teléfono no contestó), pasado el tope la siguiente no la espera
  _drainBg() {
    var self = this, d = self._drena;
    if (d && Date.now() - d.at < TOPE_MS) return d.luego || (d.luego = d.fin.then(function() { return self._drainBg(); }));
    d = self._drena = { at: Date.now(), luego: null };
    var acaba = function() { if (self._drena === d) self._drena = null; };
    var p = self._drainBg0().finally(function() { self._arrDrained = true; self._arrDrainAt = Date.now(); }); // puerta de llegadas: lo de la parte nativa ya entró
    d.fin = p.then(acaba, acaba);
    return p;
  },
  // Cerrado mientras la app dormía y visto al volver: no es un relé que falla, se reintenta sin la espera
  _cerroDormido(ms) { var d = this._backAt ? Date.now() - this._backAt : -1; return d >= 0 && d < DORMIDO_MS && ms > d; }
};
