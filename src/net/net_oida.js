// net_oida.js — F-212: con la app detrás, la app y el teléfono escuchaban los relés a la vez. Cuando el teléfono confirma que ya oye (abiertos y con
// todo lo guardado entregado) en los mismos relés que ella oye (3; con datos móviles, 2), la app espera 30 s y suelta sus conexiones. Ante la duda no suelta: ni con llamada, archivo, puente o
// algo esperando respuesta. Si el teléfono baja de 2 relés, para o no contesta, la app reabre. Al volver a la vista, como siempre (net_vuelta.js).
// El trato con el nativo: evento onNetBgEscucha y pregunta netBgEscucha({ suelta }) → { corre, listos, urls, llamada }. Con suelta: true avisa además
// (onNetBgNuevo) de todo lo que guarda: la app lo recoge en el acto y, si hay un archivo que bajar, reabre. Lo que haya que mandar también reabre y
// espera a un relé (_oidaManda, _oidaLista). Métodos de NetLink.
// Lo chico NO reabre: la app cierra y firma su sobre como siempre y lo publica el teléfono por las conexiones que ya tiene (netBgPublica →
// { ok: un relé lo aceptó }); si no puede, se reabre y sale por aquí. Y la ✓✓ que él ya dio (netBgDrain: acuses) la app no la repite.
// F-226: bastaba un relé que él aún no oyera (offchain.pub, que le hace firmar por lotes) para no soltar ninguno. Ahora se sueltan los que él oye
// (con 2 o más) y la app se queda SOLO con los que faltan (_oida.queda), que siguen entrando en vivo; para todo lo demás (mandar, «¿hay internet?»,
// dónde leo) es lo mismo que soltarlos todos. Si él deja de oír uno de los sueltos (_oida.sueltos) y no lo recupera en RETOMA_MS, la app retoma ese.
import { _plugin, _relayHost, TTL_CHUNK } from './net_link_shared.js';
import { medCierra, medOida } from './net_medida.js';
export var OIDA_LISTOS = 3, OIDA_SIGUE = 2, OIDA_ESPERA_MS = 30000;
var CONTESTA_MS = 5000, ABRE_MS = 8000, PEND_MS = 300000, PUBLICA_MS = 10000, CHICO_MAX = 8000, ACUSE_VIVE_MS = 600000, CORTO_S = 10, RETOMA_MS = 5000;

function _oculta() { return typeof document !== 'undefined' && document.visibilityState === 'hidden'; }
function _hoy() { return Math.floor(Date.now() / 86400000); }
/** Los relés que oye la app y él no, con el porqué que da él (NetBgRele.oyeTodo). */
function _faltan(x, net) {
  var urls = x && Array.isArray(x.urls) ? new Set(x.urls) : null, f = (x && x.faltan) || {}, l = []; if (!urls) return l;
  net.relays.forEach(function(r) { if (r.open && !r.gw && !r.fetchOnly && r.sub && !urls.has(r.url)) l.push(_relayHost(r.url) + ' (' + (f[r.url] || '?') + ')'); });
  return l;
}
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
  /** De los relés que oye la app, los que también oye él (si) y los que no (no). null = no toca soltar: él oye en menos de 2, o ninguno de los míos.
   *  Sin la lista de cuáles, los 3 de siempre. */
  _oidaCubre(x) {
    var self = this, n = Number(x.listos) || 0, urls = Array.isArray(x.urls) ? new Set(x.urls) : null, si = [], no = [];
    this.relays.forEach(function(r) { if (r.open && !r.gw && !r.fetchOnly && (r.sub || self._subWanted(r))) (!urls || urls.has(r.url) ? si : no).push(r.url); }); // uno en el que solo publico no se pierde nada
    return si.length && n >= (urls ? OIDA_SIGUE : OIDA_LISTOS) ? { si: si, no: no } : null;
  },
  /** Lo que dice el teléfono de su escucha. */
  _oidaDice(x) {
    this._valeMira(x);
    if (x && x.toca && !this._oida && _oculta()) { clearTimeout(this._oidaT); this._oidaT = null; this._oidaSuelta(); return; } // F-274: el plazo lo lleva él, mis relojes pueden estar parados
    var bien = !!x && x.corre === true && !x.llamada, n = bien ? Number(x.listos) || 0 : 0;
    if (this._oida) { if (n < OIDA_SIGUE || !_oculta()) this._oidaReabre('el teléfono oye en ' + n + ' relé(s)'); else this._oidaAjusta(x); return; } // i18n-ok: registro
    if (n < OIDA_SIGUE || !_oculta()) { this._oidaFin(); this._oidaLarga(); return; }
    this._oidaLarga(x.urls);
    this._oidaEspera();
  },
  /** Con relés sueltos, cambió lo que él oye: el que me quedé y ya oye se suelta en 30 s; uno suelto que dejó de oír, lo retomo. */
  _oidaAjusta(x) {
    if (!Array.isArray(x.urls)) return;
    var self = this, o = this._oida, oye = new Set(x.urls), falta = function(y) { var s = new Set(y.urls); return Array.from(o.sueltos).filter(function(u) { return !s.has(u); }); };
    o.urls = x.urls;
    Array.from(o.queda).forEach(function(u) { var r = self.relays.get(u); if (oye.has(u) && !(r && r.ws)) { o.queda.delete(u); o.sueltos.add(u); } }); // se me cayó y él lo oye: ya está suelto
    if (Array.from(o.queda).some(function(u) { return oye.has(u); })) this._oidaEspera();
    if (o.falta || !falta(x).length) return;
    o.falta = setTimeout(async function() { // se cae y vuelve en segundos: no merece otra conexión ni otra identificación
      var y = await self._oidaPregunta(true); o.falta = null; if (self._oida !== o) return;
      if (!y || y.corre !== true || y.llamada || !(Number(y.listos) >= OIDA_SIGUE) || !Array.isArray(y.urls)) { self._oidaDice(y); return; }
      var us = falta(y); if (!us.length) return;
      console.log('[NET] El teléfono dejó de oír ' + us.map(_relayHost).join(', ') + ': lo escucha la app'); // i18n-ok: registro
      medOida('retoma', us.map(_relayHost)); self._oidoIni(); // F-215: se le pide desde donde él lo dejó
      us.forEach(function(u) { var r = self.relays.get(u); o.sueltos.delete(u); o.queda.add(u); if (r && !r.ws) { if (!r._sidelined) { r.retryAt = 0; r.backoff = 2000; } if (Date.now() >= (r.retryAt || 0)) self._connect(u); } });
      self._bgNuevo();
    }, RETOMA_MS);
  },
  /** Los que me quedé siguen vivos: el caído se reintenta a su hora, y lo de ayer se le pide cuando toca (como en el latido de siempre). */
  _oidaCuida() {
    var self = this, now = Date.now(); if (!this._oida) return;
    this._oida.queda.forEach(function(u) {
      var r = self.relays.get(u); if (!r) return;
      if (!r.ws) { if (now >= (r.retryAt || 0)) self._connect(u); }
      else if (r.open && self._ayerToca(r)) { if (r.challenge) self._auth(u, r, r.challenge); self._subscribe(r, 0, true); }
    });
  },
  /** Se abrió r. true = es el primero de los sueltos que vuelve: hay internet otra vez para mandar. */
  _oidaVuelta(r) { if (!this._oidaVuelve || this._oidaVuelve.queda.has(r.url)) return false; this._oidaVuelveFin(); return true; },
  _oidaVuelveFin() { if (this._oidaVuelve) clearTimeout(this._oidaVuelve.t); this._oidaVuelve = null; },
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
    if (!_oculta()) return;
    var antes = self._oida, ocupa = self._oidaOcupada(); if (ocupa) { if (!antes) { medOida('no', [ocupa]); self._oidaEspera(); } return; }
    var x = await self._oidaPregunta(true), cubre;
    // mientras contestaba pudo volver la app o empezar algo
    if (!_oculta() || self._oida !== antes) return;
    if (!x || x.corre !== true || x.llamada || !(cubre = self._oidaCubre(x))) { if (antes) { self._oidaDice(x); return; } medOida('no', [!x ? 'no contesta' : x.corre !== true ? 'parado' : x.llamada ? 'llamada' : 'oye en ' + (Number(x.listos) || 0)].concat(_faltan(x, self))); self._oidaPregunta(!!self._oidaCorta).then(function(y) { self._oidaDice(y); }); return; } // si oye en 2 o más, otra vez en 30 s
    if (self._oidaOcupada()) { if (!antes) { self._oidaPregunta(!!self._oidaCorta); self._oidaEspera(); } return; }
    var queda = new Set(cubre.no), o = self._oida || { at: Date.now(), dia: _hoy(), sueltos: new Set() }; self._oidaVuelveFin();
    if (antes) antes.queda.forEach(function(u) { var r = self.relays.get(u); if (r && r.open) return; (x.urls && x.urls.indexOf(u) < 0 ? queda : o.sueltos).add(u); }); // aún abriendo
    cubre.si.forEach(function(u) { o.sueltos.add(u); }); o.queda = queda; o.urls = x.urls; self._oida = o; self._oidaCorta = null;
    self.relays.forEach(function(r) {
      var ws = r.ws; if (!ws || queda.has(r.url)) return;
      // sin su onclose: no es una caída (ni «sin internet», ni reintento, ni pedir un puente)
      ws.onopen = ws.onmessage = ws.onclose = null; self._ayerOido(r); if (r.open) medCierra(r, 'oida');
      r.open = false; r.ws = null; r.sub = null; r.subP = null; r.subPs = null; r.eoseOnce = false; r.openedAt = 0; r.closedAt = Date.now();
      try { if (ws.presta) ws.deja(); else ws.close(); } catch (e) {} // F-240: la prestada sigue siendo del teléfono
    });
    if (!antes) self._deafStart(Date.now());
    if (!antes || cubre.si.length) medOida(queda.size ? 'parte' : 'todo', _faltan(x, self));
    self._oidaNuevo(); // lo que él guardó justo antes de soltar yo, que ya no me llegó
    console.log('[NET] Con la app detrás escucha el teléfono (' + x.listos + ' relés): suelto mis conexiones' + (queda.size ? ' menos ' + Array.from(queda).map(_relayHost).join(', ') : '')); // i18n-ok: registro
  },
  /** En cada latido: true = sigue escuchando solo el teléfono y no hay nada más que hacer. */
  async _oidaTick() {
    if (!this._oida) return false;
    if (this._oida.dia !== _hoy()) this._oidaReabre('día nuevo'); // etiquetas nuevas: las calcula la app y se las da al teléfono // i18n-ok: registro
    else if (_oculta() && !this._oidaOcupada()) this._oidaDice(await this._oidaPregunta(true));
    else { var o = this._oidaOcupada(); this._oidaReabre(o || 'app a la vista', !!o && _oculta()); } // i18n-ok: registro
    if (this._oida) this._oidaCuida();
    return !!this._oida;
  },
  /** Vuelve a escuchar la app. oye: el teléfono sigue oyendo (se reabre para mandar o bajar algo): a los relés que él oye se les pide solo desde lo
   *  último que ya entregó, sin los 2 min o más del margen por relojes atrasados. Lo que llegue tarde o con hora vieja lo oye él, y mientras tanto
   *  sigue avisando de lo que guarda. En cuanto deje de oír, o la app vuelva a la vista, se pide con el margen de siempre (_oidaLarga). */
  _oidaReabre(por, oye) {
    if (!this._oida) return;
    console.log('[NET] La app vuelve a escuchar los relés: ' + por + ' (soltados ' + Math.round((Date.now() - this._oida.at) / 1000) + ' s)'); // i18n-ok: registro
    var self = this, us = this._oida.urls; this._oidaCorta = oye && Array.isArray(us) ? new Set(us) : null; this._oidaFin(); this._oidaAbre = Date.now();
    this._oidoIni(); this._drainPending = true; // F-215: antes de pedir, hasta dónde oyó él
    this._oidaPregunta(!!this._oidaCorta).then(function(x) { self._oidaDice(x); }); // si él sigue oyendo, a los 30 s de calma se vuelve a soltar
    this.relays.forEach(function(r) { if (!r.ws && !r._sidelined) { r.retryAt = 0; r.backoff = 2000; } });
    if (this.inTags.size || this.reqTags.size) this.tick();
  },
  /** El margen de una petición a ese relé, en segundos (ver _oidaReabre). */
  _oidaMargen(r) {
    r.corta = !!this._oidaCorta && this._oidaCorta.has(r.url) && _oculta();
    return r.corta ? CORTO_S : this._sinceMarginS();
  },
  /** El teléfono ya no oye (todos) los relés: a los que se les pidió corto, otra vez con el margen de siempre, después de recoger lo suyo. */
  _oidaLarga(urls) {
    var c = this._oidaCorta, self = this, n = 0; if (!c) return;
    var sigue = new Set(Array.isArray(urls) ? urls : []);
    c.forEach(function(u) { if (!sigue.has(u)) c.delete(u); });
    if (!c.size) this._oidaCorta = null;
    this.relays.forEach(function(r) {
      if (!r.corta || c.has(r.url)) return;
      r.corta = false; if (!r.open || !r.ws || !r.sub) return;
      if (!n++) self._oidoIni();
      self._subscribe(r);
    });
    if (n) this._bgNuevo();
  },
  /** Con las conexiones sueltas, el teléfono guardó algo: entra ya. Si trae un archivo que bajar, la app vuelve a escuchar en el acto. */
  _oidaNuevo() {
    var self = this;
    if (self._oida && self._oida.dia !== _hoy()) { self._oidaReabre('día nuevo'); return; } // i18n-ok: registro
    Promise.resolve(self._bgNuevo()).then(function() { var o = self._oida && self._oidaOcupada(); if (o) self._oidaReabre(o, true); }).catch(function() {});
  },
  /** ¿Sueltas, o reabriéndose? Hay internet (él oye), solo falta abrir: ni «sin internet» ni camino perdido. */
  _oidaAun() { return !!this._oida || (!!this._oidaAbre && Date.now() - this._oidaAbre < ABRE_MS && !this.online()); },
  /** Entra algo que mandar: se reabre. pend = lo de una vuelta de pendientes: una cada 5 min (los textos los sube ya el teléfono), y ninguna se olvida. */
  _oidaManda(por, pend) {
    if (!this._oida) return;
    var self = this, falta = pend ? PEND_MS - (Date.now() - (this._oidaPendAt || 0)) : 0;
    if (falta > 0 && falta <= PEND_MS) { if (!this._oidaPendT) this._oidaPendT = setTimeout(function() { self._oidaPendT = null; self._oidaManda(por, true); }, falta + 50); return; }
    if (pend) this._oidaPendAt = Date.now();
    this._oidaReabre(por, true);
  },
  /** ¿Puede salir por la conexión del teléfono? Un texto, un ✓✓, una acción, un aviso de calidad, un saludo: ni trozos, ni
   *  llamadas, ni lo que va por Tor. */
  _oidaChico(content, nx, opts) {
    var pl = this._oida && _oculta() ? _plugin() : null;
    if (!pl || typeof pl.netBgPublica !== 'function' || (opts && opts.calCausa === 'REPARTO') || this._preferTor(opts) || (nx && this._torPreferred(nx))) return false;
    if (opts && opts.hello) return !!nx; // sin saber dónde lee él, el teléfono lo manda a todos los suyos, como la app
    if (typeof content !== 'string' || !content || content.length > CHICO_MAX) return false;
    return this._ttlFor(content) !== TTL_CHUNK && !/^\{"type":"vf"/.test(content) && !this._isCallOffer(content) && content.indexOf('nexo_call') < 0 && content.indexOf('nexo_gcall') < 0;
  },
  /** El sobre, ya cerrado y firmado, por el teléfono. true = un relé lo aceptó; false = hay que mandarlo por las conexiones de la app (ya reabiertas). */
  async _oidaSale(ev, nx) {
    var pl = this._oida && _oculta() ? _plugin() : null, ok = false, t;
    if (pl && typeof pl.netBgPublica === 'function' && !(this._sinRep && this._sinRep.has(ev))) {
      var tope = new Promise(function(f) { t = setTimeout(function() { f(null); }, PUBLICA_MS); });
      try { var x = await Promise.race([pl.netBgPublica({ nx: nx, ev: JSON.stringify(ev) }), tope]); ok = !!x && x.ok === true; } catch (e) {} finally { clearTimeout(t); }
    }
    if (!ok) { await this._oidaLista(); return false; }
    if (this._repToV(nx)) (this._repEvs || (this._repEvs = new Set())).add(ev.id); // SEG-3: el teléfono publica en el par de su etiqueta
    return true;
  },
  /** Las ✓✓ que el teléfono ya dio (firmadas, del mensaje guardado, y un relé las tiene): nx → ids. */
  _oidaAcuses(m) {
    var a = this._telAcuses || (this._telAcuses = new Map()), now = Date.now();
    a.forEach(function(at, k) { if (now - at > ACUSE_VIVE_MS) a.delete(k); });
    if (m && typeof m === 'object') Object.keys(m).forEach(function(nx) { if (Array.isArray(m[nx])) m[nx].forEach(function(id) { a.set(nx + '|' + id, now); }); });
  },
  /** ¿La dio ya él? Vale una vez: si el mensaje vuelve a llegar es que no le llegó, y sale otra. */
  _oidaDio(nx, id) {
    var a = this._telAcuses, k = nx + '|' + id, at = a && a.get(k); if (!at) return false;
    a.delete(k); return Date.now() - at <= ACUSE_VIVE_MS;
  },
  /** Antes de mandar: reabre si hace falta y espera a tener un relé (ABRE_MS como mucho). */
  async _oidaLista(que) {
    if (!this._oidaAun()) return;
    this._oidaManda('hay algo que mandar' + (que ? ' (' + que + ')' : '')); // i18n-ok: registro
    while (this._oidaAun()) await new Promise(function(ok) { setTimeout(ok, 50); });
  },
  _oidaFin() {
    var o = this._oida, self = this; this._oida = null; clearTimeout(this._oidaT); this._oidaT = null; if (!o) return;
    clearTimeout(o.falta); medOida('vuelve', [], Date.now() - o.at);
    if (!o.sueltos.size || !Array.from(o.queda).some(function(u) { var r = self.relays.get(u); return r && r.open; })) return;
    // Con uno propio abierto, «hay internet» vuelve a contar al abrirse el primero de los sueltos, como cuando no quedaba ninguno; ABRE_MS como mucho
    this._oidaVuelve = { queda: o.queda, t: setTimeout(function() {
      self._oidaVuelve = null; if (!self.online()) return;
      self._deafEnd(Date.now()); self._helloAll(!self._greeted);
      if (self.ble && typeof self.ble._netOnline === 'function') self.ble._netOnline();
    }, ABRE_MS) };
  }
};
