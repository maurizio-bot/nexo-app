// F-191: desde CUÁNDO se le vuelve a pedir a un relé. Métodos de NetLink; los usa net_relays.js (_subscribe).
// CAUSA (3212 en rojo al bajar los anuncios de cada 30 s): la marca de cada relé (F-25) es la hora del último sobre RECIBIDO. Con la conexión viva
// pero callada se queda atrás, y cada reconexión volvía a bajar todo lo de alrededor de ese último sobre. Ahora se pide desde lo último que se le
// OYÓ a esa conexión ya al día (r.oido, F-152: por etiqueta y solo de verdad) menos el margen de siempre.
// NADA SE PIERDE: oírlo no prueba que lo repartiera todo (relés que guardan y no reparten; un sobre que llegó al relé con hora vieja). Lo que se salta,
// [de, a), queda apuntado en r.hueco y se le pide después una sola vez para todas las reconexiones de ese rato: a los HUECO_MS, o a los HUECO_IGUAL_MS si
// ya se le había pedido desde el mismo punto (nada nuevo desde entonces). Mientras se debe, su marca guardada NO sube (_seenUp): si la app se cierra
// o el relé se cae antes, se le pide desde donde estaba, como siempre.
import { bytesToHex } from '@noble/hashes/utils.js';
import { KIND, _rnd } from './net_link_shared.js';
export var HUECO_MS = 10 * 60000, HUECO_IGUAL_MS = 60 * 60000;

export const netDesde = {
  // siempre: el `since` de siempre (s). Devuelve el que toca y apunta el hueco
  _desdeOido(r, ps, siempre) {
    var self = this, now = Date.now(), t = Infinity, h = r.hueco;
    if (r.gw || !r.oido || r.repFrom || this._enEspera(r)) return siempre;
    ps.forEach(function(p) { if (!(self.tagAyer && self.tagAyer.has(p))) t = Math.min(t, r.oido.get(p) || 0); }); // las de ayer llevan su filtro (_ayerFiltro)
    if (!(t > 0) || t > now) return siempre; // alguna sin oír, solo de ayer, o el reloj cambió
    var s = Math.floor(t / 1000) - this._sinceMarginS();
    if (s <= siempre) return siempre;
    r.hueco = { de: h ? Math.min(h.de, siempre) : siempre, a: h ? Math.max(h.a, s) : s, at: h ? h.at : now };
    return s;
  },
  // Del latido: pedir lo que se debe
  _huecoTick() {
    var self = this, now = Date.now();
    this.relays.forEach(function(r) {
      var h = r.hueco;
      if (!h || r.gw || !r.open || !r.ws || !r.sub || r.liveSub !== r.sub || r.repFrom || self._enEspera(r) || (h.sub && h.ws === r.ws)) return;
      if (!h.sub && now >= h.at && now - h.at < (r.huecoDe === h.de ? HUECO_IGUAL_MS : HUECO_MS)) return;
      var ps = Array.from(self._ayerValen(r)); // las que el relé atiende de verdad
      if (!ps.length || ps.length < (r.subPs || []).length) return;
      h.ws = r.ws; h.sub = 'nh' + bytesToHex(_rnd(6)); h.hasta = h.a;
      self._send(r, ['REQ', h.sub, { kinds: [KIND], '#p': ps, since: h.de, until: h.a }]);
    });
  },
  _huecoEs(r, sub) { return !!(r.hueco && r.hueco.sub && r.hueco.sub === sub); },
  // fin: contestó entero (EOSE). Si no (CLOSED), se le vuelve a pedir más tarde
  _huecoFin(r, fin) {
    var h = r.hueco;
    if (!fin) { h.sub = null; h.at = Date.now(); return; }
    this._send(r, ['CLOSE', h.sub]);
    if (h.a > h.hasta) { h.sub = null; return; } // creció mientras contestaba
    r.huecoDe = h.de; r.hueco = null;
    if (r.liveSub === r.sub) this._seenEose(r);
  },
  // Sin red en el teléfono con los relés aún «abiertos» (nada mandado que lo descubra): ese rato también soy yo el sordo (a0). Se apunta aparte
  // para que mientras dure nadie siga «en línea», y se descuenta al volver. Con un puente abierto sí se oye
  _sinRed() { if (!this._sinRedAt && !(this.relays && Array.from(this.relays.values()).some(function(r) { return r.gw && r.open; }))) this._sinRedAt = Date.now(); },
  _sinRedFin() {
    if (!this._sinRedAt) return;
    if (!this._deafAt || this._sinRedAt < this._deafAt) this._deafAt = this._sinRedAt;
    this._sinRedAt = 0; this._deafEnd(Date.now());
  }
};
