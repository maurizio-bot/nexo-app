// net_oida.js — F-212: con la app detrás, la app y el teléfono escuchaban los relés a la vez. Cuando el teléfono confirma que ya oye (abiertos y con
// todo lo guardado entregado) en ≥ 3 relés, la app espera 30 s y suelta sus conexiones. Ante la duda no suelta: ni con llamada, archivo, puente o
// algo esperando respuesta. Si el teléfono baja de 2 relés, para o no contesta, la app reabre. Al volver a la vista, como siempre (net_vuelta.js).
// El trato con el nativo: evento onNetBgEscucha y pregunta netBgEscucha({ suelta }) → { corre, listos, llamada }. Métodos de NetLink.
import { _plugin } from './net_link_shared.js';
import { medCierra } from './net_medida.js';
export var OIDA_LISTOS = 3, OIDA_SIGUE = 2, OIDA_ESPERA_MS = 30000;
var CONTESTA_MS = 5000;

function _oculta() { return typeof document !== 'undefined' && document.visibilityState === 'hidden'; }
function _n(m) { return (m && m.size) || 0; }

export const netOida = {
  _oidaIni(pl) {
    var self = this;
    if (pl && typeof pl.netBgEscucha === 'function') pl.addListener('onNetBgEscucha', function(x) { self._oidaDice(x); });
  },
  /** Lo que dice el teléfono de su escucha. */
  _oidaDice(x) {
    var bien = !!x && x.corre === true && !x.llamada, n = bien ? Number(x.listos) || 0 : 0;
    if (this._oida) { if (n < OIDA_SIGUE || !_oculta()) this._oidaReabre('el teléfono oye en ' + n + ' relé(s)'); return; } // i18n-ok: registro
    if (n < OIDA_LISTOS || !_oculta()) { this._oidaFin(); return; }
    this._oidaEspera();
  },
  _oidaEspera() {
    var self = this;
    if (!self._oidaT) self._oidaT = setTimeout(function() { self._oidaT = null; self._oidaSuelta(); }, OIDA_ESPERA_MS);
  },
  /** Qué lo impide ('' = nada). */
  _oidaOcupada() {
    var b = this.ble || {}, ack = b.ackSystem, g = this.gw, pend = 0;
    if (g && (_n(g.bridges) || _n(g.socks) || _n(g.sess))) return 'puente';
    if (_n(b._blobIn) || _n(ack && ack._blobOutRunning)) return 'archivo';
    this.relays.forEach(function(r) { if (r.gw || r.lado) pend++; pend += _n(r.waits) + _n(r.fetches); });
    return pend || _n(this._calVuelo) ? 'en vuelo' : '';
  },
  async _oidaPregunta(suelta) {
    var pl = _plugin();
    if (!pl || typeof pl.netBgEscucha !== 'function') return null;
    var t, tope = new Promise(function(ok) { t = setTimeout(function() { ok(null); }, CONTESTA_MS); });
    try { return await Promise.race([pl.netBgEscucha({ suelta: suelta }), tope]); } catch (e) { return null; } finally { clearTimeout(t); }
  },
  async _oidaSuelta() {
    var self = this;
    if (self._oida || !_oculta()) return;
    if (self._oidaOcupada()) { self._oidaEspera(); return; }
    var x = await self._oidaPregunta(true);
    // mientras contestaba pudo volver la app o empezar algo
    if (!_oculta() || self._oida) return;
    if (!x || x.corre !== true || x.llamada || !(x.listos >= OIDA_LISTOS)) { self._oidaPregunta(false); return; } // avisará otra vez cuando oiga en 3
    if (self._oidaOcupada()) { self._oidaPregunta(false); self._oidaEspera(); return; }
    self._oida = { at: Date.now() };
    self.relays.forEach(function(r) {
      var ws = r.ws; if (!ws) return;
      // sin su onclose: no es una caída (ni «sin internet», ni reintento, ni pedir un puente)
      ws.onopen = ws.onmessage = ws.onclose = null; self._ayerOido(r); if (r.open) medCierra(r, 'oida');
      r.open = false; r.ws = null; r.sub = null; r.subP = null; r.subPs = null; r.eoseOnce = false; r.openedAt = 0; r.closedAt = Date.now();
      try { ws.close(); } catch (e) {}
    });
    self._deafStart(Date.now());
    console.log('[NET] Con la app detrás escucha el teléfono (' + x.listos + ' relés): suelto mis conexiones'); // i18n-ok: registro
  },
  /** En cada latido: true = sigue escuchando solo el teléfono y no hay nada más que hacer. */
  async _oidaTick() {
    if (!this._oida) return false;
    if (_oculta() && !this._oidaOcupada()) this._oidaDice(await this._oidaPregunta(true));
    else this._oidaReabre(this._oidaOcupada() || 'app a la vista'); // i18n-ok: registro
    return !!this._oida;
  },
  /** Vuelve a escuchar la app. tick lo da quien llama desde fuera del latido. */
  _oidaReabre(por) {
    if (!this._oida) return;
    console.log('[NET] La app vuelve a escuchar los relés: ' + por + ' (soltados ' + Math.round((Date.now() - this._oida.at) / 1000) + ' s)'); // i18n-ok: registro
    this._oidaFin(); this._oidaPregunta(false);
    this.relays.forEach(function(r) { if (!r.ws && !r._sidelined) { r.retryAt = 0; r.backoff = 2000; } });
    if (this.inTags.size || this.reqTags.size) this.tick();
  },
  _oidaFin() { this._oida = null; clearTimeout(this._oidaT); this._oidaT = null; }
};
