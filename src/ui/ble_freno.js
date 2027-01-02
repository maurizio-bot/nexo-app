/**
 * ble_freno.js — F-210 (dueño 27-12): UN freno, «hay una llamada viva» (por cualquier camino; también la segunda y la de grupo). Mientras dura,
 * lo de fondo que puede esperar espera a COLGAR: buscar camino para mensajes viejos y para otros, conexiones de paso, el calendario Bluetooth, el
 * barrido Wi-Fi de una a una, repetir por el puente a quien tiene la app dormida, la copia Fénix y guardar el registro entero (cada 2 min).
 * PORQUÉ: en 22 min de videollamada por Wi-Fi un teléfono buscó camino 36 veces y no encontró ninguno. El freno de Bluetooth
 * (_callUsesBle, ble_callroute.js) es otro: aparta la radio solo si la llamada va POR Bluetooth.
 *
 * No puede quedarse puesto: no es una marca que alguien quite, se MIRA en la llamada misma cada vez, y una que lleva 3 min sin sonar ni recibir
 * nada ya no cuenta. Lo que esperó sale con _afterCallRadio y, si ese aviso se pierde, lo saca un reloj de 15 s.
 *
 * Nunca espera: lo escrito durante la llamada (también por Bluetooth o por un puente), lo que llega, ✓✓, avisos, otra llamada, ni buscar
 * camino hacia aquel con quien hablo.
 */
import { _normId } from './ble_helpers.js';
import { idTs } from '../core/late_ts.js';
import { diagGuarda } from './diag_guarda.js';

export var VIVA_MS = 180000, MIRA_MS = 15000, APP_OIDA_MS = 90000;
var URGE_TOPE_MS = 5 * 60000, NUEVO_ANTES_MS = 30000; // escrito justo antes de llamar: también es nuevo
// Lo que solo manda la APP (el nativo no): saludo, rutas, calidad, escribiendo, búsquedas, comprobación del Wi-Fi, señal de llamada
var DE_APP_RE = /"type":"(kx|rt|cq|pv|rq|rp|lw)"/;

function _viva1(c, now) {
  if (!c) return false;
  if (c.state !== 'active') return now - (c.createdAt || 0) < VIVA_MS;
  return !!(c.held || c.userHold || c.peerHeld) || now - Math.max(c.lastRx || 0, c.startedAt || 0) < VIVA_MS;
}
function _vivaG(g, now) {
  if (!g) return false;
  if (g.held) return true;
  var at = Math.max(g.createdAt || 0, g.startedAt || 0);
  if (g.legs) g.legs.forEach(function(l) { at = Math.max(at, l.lastRx || 0, l.relayAt || 0); });
  return now - at < VIVA_MS;
}

export const BLE_FRENO_METHODS = {
  _llamadasVivas() {
    var now = Date.now(), l = [], c1 = this.calls && this.calls.call, c2 = this.calls2 && this.calls2.call, g = this.gcall && this.gcall.gc;
    if (_viva1(c1, now)) l.push({ de: this.calls, c: c1 });
    if (_viva1(c2, now)) l.push({ de: this.calls2, c: c2 });
    if (_vivaG(g, now)) l.push({ de: this.gcall, g: g });
    return l;
  },
  _llamadaViva() { return this._llamadasVivas().length > 0; },
  /** ¿Estoy en esa llamada con él? (lo suyo nunca espera: puede ser la búsqueda de camino de la propia llamada) */
  _enLlamadaCon(nexoId) {
    var nx = _normId(nexoId);
    return !!nx && this._llamadasVivas().some(function(v) { return v.c ? _normId(v.c.nx) === nx : !!((v.g.roster && v.g.roster.has(nx)) || (v.g.legs && v.g.legs.has(nx))); });
  },
  /** ¿Alguna llamada se quedó sin camino (o lo está recuperando)? Entonces la red Wi-Fi y el Bluetooth se buscan como siempre */
  _llamadaSinCamino() {
    return this._llamadasVivas().some(function(v) {
      var sin = function(nx, x) { try { return !!x.reconnecting || !(typeof v.de._link === 'function' && v.de._link(_normId(nx))); } catch (e) { return true; } }, si = false;
      if (v.c) return !v.c.held && sin(v.c.nx, v.c);
      if (v.g.legs) v.g.legs.forEach(function(l, nx) { if (l.state === 'active' && sin(nx, l)) si = true; });
      return si;
    });
  },
  /** Un mensaje mío escrito en esta llamada (la hora va en su id): él y la búsqueda de camino hacia ese contacto no esperan */
  _frenoEsNuevo(msgId) {
    var t = idTs(msgId), v = t ? this._llamadasVivas() : [];
    return v.length > 0 && t >= Math.min.apply(null, v.map(function(x) { return (x.c || x.g).createdAt || 0; })) - NUEVO_ANTES_MS;
  },
  // texto: F-267, una acción oculta (también dentro de un sobre de grupo) no es un mensaje: la búsqueda espera a colgar
  _frenoNuevo(nexoId, msgId, texto) {
    if (!this._frenoEsNuevo(msgId) || (typeof texto === 'string' && /"type\\*":\\*"nexo_act/.test(texto))) return;
    var s = this._frenoNuevos || (this._frenoNuevos = new Map()), nx = _normId(nexoId), rel = this.relay, ya = s.has(nx);
    s.set(nx, Math.max(s.get(nx) || 0, idTs(msgId)));
    if (ya) return;
    if (rel && rel._discoverAt) rel._discoverAt.delete(nx); // la primera búsqueda para lo nuevo sale ya: no hereda la espera (45 s a 10 min) de las de lo viejo
  },

  /** ¿Hay algo escrito en esta llamada para él, aún sin camino? Se le busca cada ~30 s: quien puede ayudar solo mira cada 30 s, y si llegó justo después
   *  de mirar, la pregunta siguiente no puede ser a los 90 s (llamadapuente.js). Solo 5 min desde que se escribió lo último: en una llamada larga con
   *  alguien lejos gastaría de más; después, la espera de siempre */
  _frenoUrge(nexoId) { var t = this._frenoNuevos && this._frenoNuevos.get(_normId(nexoId)); return !!t && Date.now() - t < URGE_TOPE_MS && this._llamadaViva(); },

  /** ¿Eso espera a colgar? Pregunta sin apuntar nada. ajeno: es para otro (lo nuevo mío hacia ese contacto no lo exime) */
  _frenoPara(nexoId, ajeno) {
    if (!this._llamadaViva()) return false;
    var nx = _normId(nexoId);
    if (!nx) return true;
    return !this._enLlamadaCon(nx) && (!!ajeno || !(this._frenoNuevos && this._frenoNuevos.has(nx)));
  },
  /** Lo mismo, y si espera queda apuntado para salir al colgar. que: 'buscar' | 'ajeno' | 'calendario' | 'rescate' | 'puente' | 'wifi' | 'fenix' */
  _frenoEspera(que, nexoId, extra, ajeno) {
    if (!this._frenoPara(nexoId, ajeno || que === 'ajeno')) return false;
    var self = this, e = this._frenado || (this._frenado = {}), nx = _normId(nexoId);
    if (!e[que]) { e[que] = new Map(); console.log('[FRENO] En llamada: ' + que + ' espera a colgar'); } // i18n-ok: registro para el diagnóstico
    e[que].set(extra ? extra.id : nx, extra || nx);
    if (!this._frenoT) this._frenoT = setInterval(function() { if (!self._llamadaViva()) self._frenoSuelta(); }, MIRA_MS);
    return true;
  },
  /** Se colgó (o la llamada dejó de estar viva sin avisar): sale lo que esperó */
  _frenoSuelta() {
    if (this._llamadaViva()) return;
    var self = this, e = this._frenado, rel = this.relay;
    clearInterval(this._frenoT); this._frenoT = null; this._frenado = null; this._frenoNuevos = null;
    try { diagGuarda(); } catch (er) {}
    if (!e) return;
    console.log('[FRENO] Llamada terminada: sale lo que esperaba (' + Object.keys(e).map(function(k) { return k + ' ' + e[k].size; }).join(', ') + ')'); // i18n-ok: registro para el diagnóstico
    var haz = function(que, f) { if (e[que]) try { f(e[que]); } catch (er) { console.warn('[FRENO] ' + que + ': ' + (er && er.message)); } };
    haz('buscar', function(m) { m.forEach(function(x, nx) {
      Promise.resolve(typeof self._pendingAgeOf === 'function' ? self._pendingAgeOf(nx) : 0).then(function(edad) {
        if (!rel) return;
        rel._discoverAt.delete(nx); // sin la espera de antes de la llamada
        if (edad >= 0 || (self._brPorBuscar && self._brPorBuscar().indexOf(nx) >= 0)) rel.discover(nx); // si no, entretanto se entregó (o lo saca ble_relay._periodic)
      }).catch(function() {});
    }); });
    haz('calendario', function(m) { self._calScanOnce(Array.from(m.keys())); });
    haz('rescate', function(m) { m.forEach(function(x) { self._bridgeCheck(x.id, x.nx, x.via, x.n); }); });
    if (e.ajeno || e.puente) haz(e.ajeno ? 'ajeno' : 'puente', function() { if (e.ajeno) e.ajeno.forEach(function(x, nx) { rel._discoverAt.delete(nx); }); rel._flushQueue(); });
    haz('wifi', function() { self.lan.start(); });
    haz('fenix', function() { self.fenix.tick(); });
  },

  // ---- ¿la app del otro está dormida? ----
  /** Llegó algo de un enlace: si solo lo manda la APP del otro, está despierta y sale lo que la esperaba */
  _appOida(deviceId, raw) {
    if (!deviceId || !DE_APP_RE.test(raw.length > 80 ? raw.slice(0, 80) : raw)) return;
    var d = String(deviceId), nx = /^(lan|net):/i.test(d) ? _normId(d.slice(4)) : _normId((this._macToNexoId && this._macToNexoId.get(d.toLowerCase().replace(/[:-]/g, ''))) || '');
    if (!nx) return;
    var m = this._appOidas || (this._appOidas = new Map());
    m.delete(nx); m.set(nx, Date.now()); if (m.size > 300) m.delete(m.keys().next().value);
    this._appDespierta(nx);
  },
  _appOidaDesde(nexoId, t) { return ((this._appOidas && this._appOidas.get(_normId(nexoId))) || 0) > t; },
  /** Solo si CONSTA (su teléfono contesta por ella, o avisó que se iba) y no se la oye hace poco; ante la duda, despierta */
  _appDuerme(nexoId) {
    var nx = _normId(nexoId), p = null;
    if (!nx || this._enLlamadaCon(nx) || this._appOidaDesde(nx, Date.now() - APP_OIDA_MS)) return false;
    try { var bt = typeof this.btAwake === 'function' ? this.btAwake(nx) : null; if (bt !== null) return bt === false; } catch (e) {}
    try { if (this.lan && typeof this.lan.sinApp === 'function' && this.lan.sinApp(nx)) return true; } catch (e) {}
    try { p = this.net && this.net.peers && this.net.peers.get(nx); } catch (e) {}
    return !!(p && p.presT && p.presV === false && !(this.lan && typeof this.lan.canReach === 'function' && this.lan.canReach(nx)));
  },
  _appDespierta(nexoId) {
    var self = this, nx = _normId(nexoId), e = this._frenado, l = [];
    try { if (this.calidad && typeof this.calidad.despierta === 'function') this.calidad.despierta(nx); } catch (er) {}
    if (!e) return;
    if (e.rescate) e.rescate.forEach(function(x, id) { if (x.nx === nx) { l.push(x); e.rescate.delete(id); } });
    l.forEach(function(x) { self._bridgeCheck(x.id, x.nx, x.via, x.n); });
    if (e.puente && e.puente.delete(nx) && this.relay) this.relay._flushQueue();
  },
};
