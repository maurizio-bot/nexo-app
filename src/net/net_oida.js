// net_oida.js — F-212: con la app detrás, la app y el teléfono escuchaban los relés a la vez. Cuando el teléfono confirma que ya oye (abiertos y con
// todo lo guardado entregado) en los mismos relés que ella oye (3; con datos móviles, 2), la app espera 30 s y suelta sus conexiones. Ante la duda no suelta: ni con llamada, archivo, puente o
// algo esperando respuesta. Si el teléfono baja de 2 relés, para o no contesta, la app reabre. Al volver a la vista, como siempre (net_vuelta.js).
// El trato con el nativo: evento onNetBgEscucha y pregunta netBgEscucha({ suelta }) → { corre, listos, urls, llamada }. Con suelta: true avisa además
// (onNetBgNuevo) de todo lo que guarda: la app lo recoge en el acto y, si hay un archivo que bajar, reabre. Lo que haya que mandar también reabre y
// espera a un relé (_oidaManda, _oidaLista). Métodos de NetLink.
import { _plugin } from './net_link_shared.js';
import { medCierra } from './net_medida.js';
export var OIDA_LISTOS = 3, OIDA_SIGUE = 2, OIDA_ESPERA_MS = 30000;
var CONTESTA_MS = 5000, ABRE_MS = 8000, PEND_MS = 300000;

function _oculta() { return typeof document !== 'undefined' && document.visibilityState === 'hidden'; }
function _hoy() { return Math.floor(Date.now() / 86400000); }
function _n(m) { return (m && m.size) || 0; }

/** ¿Hay internet? Con las conexiones sueltas también: escucha el teléfono y al mandar o bajar se reabre (abreNet). Para lo que preguntaba net.online(). */
export function hayNet(net) { return !!net && typeof net.online === 'function' && (net.online() || (typeof net._oidaAun === 'function' && net._oidaAun())); }
/** Antes de subir, bajar o publicar: con las conexiones sueltas, reabre y da la promesa de un relé; null = no hace falta esperar. */
export function abreNet(net) { return net && typeof net._oidaAun === 'function' && net._oidaAun() ? net._oidaLista() : null; }

export const netOida = {
  _oidaIni(pl) {
    var self = this;
    if (pl && typeof pl.netBgEscucha === 'function') pl.addListener('onNetBgEscucha', function(x) { self._oidaDice(x); });
  },
  /** ¿Oye él todo lo que oye la app? Con datos móviles son 2 relés: con 3 fijos no soltaría nunca. Sin la lista de cuáles, los 3 de siempre. */
  _oidaCubre(x) {
    var n = Number(x.listos) || 0, urls = Array.isArray(x.urls) ? new Set(x.urls) : null, mios = [];
    if (!urls) return n >= OIDA_LISTOS;
    this.relays.forEach(function(r) { if (r.open && !r.gw && !r.fetchOnly) mios.push(r.url); });
    return mios.length > 0 && mios.every(function(u) { return urls.has(u); }) && n >= Math.max(OIDA_SIGUE, Math.min(OIDA_LISTOS, mios.length));
  },
  /** Lo que dice el teléfono de su escucha. */
  _oidaDice(x) {
    var bien = !!x && x.corre === true && !x.llamada, n = bien ? Number(x.listos) || 0 : 0;
    if (this._oida) { if (n < OIDA_SIGUE || !_oculta()) this._oidaReabre('el teléfono oye en ' + n + ' relé(s)'); return; } // i18n-ok: registro
    if (n < OIDA_SIGUE || !_oculta()) { this._oidaFin(); return; }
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
    if (!x || x.corre !== true || x.llamada || !self._oidaCubre(x)) { self._oidaPregunta(false).then(function(y) { self._oidaDice(y); }); return; } // si oye en 2 o más, otra vez en 30 s
    if (self._oidaOcupada()) { self._oidaPregunta(false); self._oidaEspera(); return; }
    self._oida = { at: Date.now(), dia: _hoy() };
    self.relays.forEach(function(r) {
      var ws = r.ws; if (!ws) return;
      // sin su onclose: no es una caída (ni «sin internet», ni reintento, ni pedir un puente)
      ws.onopen = ws.onmessage = ws.onclose = null; self._ayerOido(r); if (r.open) medCierra(r, 'oida');
      r.open = false; r.ws = null; r.sub = null; r.subP = null; r.subPs = null; r.eoseOnce = false; r.openedAt = 0; r.closedAt = Date.now();
      try { ws.close(); } catch (e) {}
    });
    self._deafStart(Date.now());
    self._oidaNuevo(); // lo que él guardó justo antes de soltar yo, que ya no me llegó
    console.log('[NET] Con la app detrás escucha el teléfono (' + x.listos + ' relés): suelto mis conexiones'); // i18n-ok: registro
  },
  /** En cada latido: true = sigue escuchando solo el teléfono y no hay nada más que hacer. */
  async _oidaTick() {
    if (!this._oida) return false;
    if (this._oida.dia !== _hoy()) this._oidaReabre('día nuevo'); // etiquetas nuevas: las calcula la app y se las da al teléfono // i18n-ok: registro
    else if (_oculta() && !this._oidaOcupada()) this._oidaDice(await this._oidaPregunta(true));
    else this._oidaReabre(this._oidaOcupada() || 'app a la vista'); // i18n-ok: registro
    return !!this._oida;
  },
  /** Vuelve a escuchar la app. tick lo da quien llama desde fuera del latido. */
  _oidaReabre(por) {
    if (!this._oida) return;
    console.log('[NET] La app vuelve a escuchar los relés: ' + por + ' (soltados ' + Math.round((Date.now() - this._oida.at) / 1000) + ' s)'); // i18n-ok: registro
    var self = this; this._oidaFin(); this._oidaAbre = Date.now();
    this._oidoIni(); this._drainPending = true; // F-215: antes de pedir, hasta dónde oyó él
    this._oidaPregunta(false).then(function(x) { self._oidaDice(x); }); // si él sigue oyendo, a los 30 s de calma se vuelve a soltar
    this.relays.forEach(function(r) { if (!r.ws && !r._sidelined) { r.retryAt = 0; r.backoff = 2000; } });
    if (this.inTags.size || this.reqTags.size) this.tick();
  },
  /** Con las conexiones sueltas, el teléfono guardó algo: entra ya. Si trae un archivo que bajar, la app vuelve a escuchar en el acto. */
  _oidaNuevo() {
    var self = this;
    if (self._oida && self._oida.dia !== _hoy()) { self._oidaReabre('día nuevo'); return; } // i18n-ok: registro
    Promise.resolve(self._bgNuevo()).then(function() { var o = self._oida && self._oidaOcupada(); if (o) self._oidaReabre(o); }).catch(function() {});
  },
  /** ¿Sueltas, o reabriéndose? Hay internet (él oye), solo falta abrir: ni «sin internet» ni camino perdido. */
  _oidaAun() { return !!this._oida || (!!this._oidaAbre && Date.now() - this._oidaAbre < ABRE_MS && !this.online()); },
  /** Entra algo que mandar: se reabre. pend = lo de una vuelta de pendientes: una cada 5 min (los textos los sube ya el teléfono), y ninguna se olvida. */
  _oidaManda(por, pend) {
    if (!this._oida) return;
    var self = this, falta = pend ? PEND_MS - (Date.now() - (this._oidaPendAt || 0)) : 0;
    if (falta > 0 && falta <= PEND_MS) { if (!this._oidaPendT) this._oidaPendT = setTimeout(function() { self._oidaPendT = null; self._oidaManda(por, true); }, falta + 50); return; }
    if (pend) this._oidaPendAt = Date.now();
    this._oidaReabre(por);
  },
  /** Antes de mandar: reabre si hace falta y espera a tener un relé (ABRE_MS como mucho). */
  async _oidaLista() {
    if (!this._oidaAun()) return;
    this._oidaManda('hay algo que mandar'); // i18n-ok: registro
    while (this._oidaAun()) await new Promise(function(ok) { setTimeout(ok, 50); });
  },
  _oidaFin() { this._oida = null; clearTimeout(this._oidaT); this._oidaT = null; }
};
