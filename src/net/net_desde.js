// F-191: desde CUÁNDO se le vuelve a pedir a un relé. Métodos de NetLink; los usa net_relays.js (_subscribe).
// CAUSA (3212 en rojo al bajar los anuncios de cada 30 s): la marca de cada relé (F-25) es la hora del último sobre RECIBIDO. Con la conexión viva
// pero callada se queda atrás, y cada reconexión volvía a bajar todo lo de alrededor de ese último sobre. Ahora se pide desde lo último que se le
// OYÓ a esa conexión ya al día (r.oido, F-152: por etiqueta y solo de verdad) menos el margen de siempre.
// NADA SE PIERDE: oírlo no prueba que lo repartiera todo (relés que guardan y no reparten; un sobre que llegó al relé con hora vieja). Lo que se salta,
// [de, a), queda apuntado en r.hueco con las etiquetas a las que les falta (ps) y se pide después, una vez para todas las reconexiones de ese rato: a
// los HUECO_MS, o a los HUECO_IGUAL_MS si ya se pidió desde el mismo punto (nada nuevo desde entonces). Mientras se debe, su marca guardada NO sube
// (_seenUp la apunta en h.marca): si la app se cierra o el relé se cae, se pide desde donde estaba. Si el relé no lo sirve (2 fallos), la suscripción
// siguiente se hace entera desde h.de, como siempre, y su EOSE lo salda; si la conexión no se corta, se hace sola a los HUECO_IGUAL_MS (cada vez más).
import { bytesToHex } from '@noble/hashes/utils.js';
import { KIND, _rnd } from './net_link_shared.js';
export var HUECO_MS = 2 * 60000, HUECO_IGUAL_MS = 15 * 60000;
var HUECO_CALLA_MS = 60000, SIN_RED_MAX_MS = 10 * 60000, CALLADO_MS = 112000;

export const netDesde = {
  // siempre: el `since` de siempre (s). Devuelve el que toca y apunta el hueco
  _desdeOido(r, ps, siempre) {
    var self = this, now = Date.now(), t = Infinity, h = r.hueco, espera = this._enEspera(r);
    // las de ayer YA OÍDAS llevan su filtro (_ayerFiltro); una nunca oída, no
    var mias = ps.filter(function(p) { return !(self.tagAyer && self.tagAyer.has(p) && r.oido && r.oido.has(p)); });
    if (!r.gw && r.oido) mias.forEach(function(p) { t = Math.min(t, r.oido.get(p) || 0); });
    var s = t > 0 && t <= now ? Math.floor(t / 1000) - this._sinceMarginS() : 0; // 0: alguna sin oír, solo de ayer, o el reloj cambió
    if (r.gw || r.repFrom || espera || s <= siempre || (h && h.fallos >= 2)) {
      if (!h) return siempre;
      if (!espera) h.todo = r.sub; // entera: su EOSE salda lo que se debe
      return Math.min(siempre, h.de);
    }
    if (!h) h = r.hueco = { de: siempre, a: s, at: now, ps: new Set(), marca: 0, fallos: 0 };
    h.de = Math.min(h.de, siempre); h.a = Math.max(h.a, s); mias.forEach(function(p) { h.ps.add(p); });
    return s;
  },
  // Las etiquetas a las que les falta el hueco y que siguen siendo mías
  _huecoPs(h) { var self = this; return Array.from(h.ps).filter(function(p) { return self._tagMia(p); }); },
  _tagMia(p) { return [this.inTags, this.reqTags, this.reqViejas, this.grpTags, this._reqMias].some(function(m) { return !!m && m.has(p); }); },
  // Del latido: pedir lo que se debe
  _huecoTick() {
    var self = this, now = Date.now();
    this.relays.forEach(function(r) {
      var h = r.hueco;
      if (!h || r.gw || !r.open || !r.ws || !r.sub || r.liveSub !== r.sub || r.repFrom || self._enEspera(r)) return;
      if (h.sub && h.ws !== r.ws) return self._huecoFin(r, false); // se cortó a medias: con su espera, no en cada conexión
      if (h.sub) { if (now - h.pedido > HUECO_CALLA_MS) { self._send(r, ['CLOSE', h.sub]); self._huecoFin(r, false); } return; }
      var fallo = h.fallos >= 2, van = now - h.at;
      if (van >= 0 && van < (fallo ? HUECO_IGUAL_MS * Math.pow(2, Math.min(4, h.fallos - 2)) : r.huecoDe === h.de ? HUECO_IGUAL_MS : HUECO_MS)) return;
      if (fallo) { h.fallos++; h.at = now; self._subscribe(r); return; }
      var ps = self._huecoPs(h);
      if (!ps.length) return self._huecoSalda(r);
      if (r.authWs === r.ws && r.authCh) { // pide identificarse: sin todas aceptadas diría «no hay más» sin serlo
        var ok = new Set(r.authOk || []); if (ps.some(function(p) { return !ok.has(p); })) return self._huecoFin(r, false);
      }
      h.ws = r.ws; h.sub = 'nh' + bytesToHex(_rnd(6)); h.pedido = now; h.pide = { de: h.de, a: h.a, ps: new Set(ps) };
      self._send(r, ['REQ', h.sub, { kinds: [KIND], '#p': ps, since: h.de, until: h.a }]);
    });
  },
  _huecoEs(r, sub) { return !!(r.hueco && r.hueco.sub && r.hueco.sub === sub); },
  // fin: contestó entero (EOSE). Si no (CLOSED, corte, callado o no se puede pedir), se le vuelve a pedir más tarde
  _huecoFin(r, fin) {
    var h = r.hueco, q = h.pide, sub = h.sub;
    h.sub = null;
    if (!fin) { h.fallos++; h.at = Date.now(); return; }
    this._send(r, ['CLOSE', sub]);
    if (h.a > q.a || h.de < q.de || this._huecoPs(h).some(function(p) { return !q.ps.has(p); })) return; // creció mientras contestaba
    this._huecoSalda(r);
  },
  // Su marca sube solo hasta lo que ESTE relé ya había dado (h.marca), no hasta lo último visto por otros
  _huecoSalda(r) { var h = r.hueco; r.huecoDe = h.de; r.hueco = null; if (h.marca) this._seenUp(r, h.marca); },
  // EOSE de la suscripción: si se pidió entera desde h.de y el relé atendió todas las etiquetas, no se debe nada
  _huecoEose(r) {
    var h = r.hueco; if (!h || !h.todo || h.todo !== r.sub) return;
    var ps = r.subPs || [], cubre = h.fallos >= 2 || this._huecoPs(h).every(function(p) { return ps.indexOf(p) >= 0; }); // tras 2 fallos, lo que toque a este relé
    if (cubre && this._ayerValen(r).size === ps.length) this._huecoSalda(r);
  },
  // Sin el anuncio de rutas de cada 30 s, «en línea» depende de un solo aviso (cada ~100 s): si se pierde uno, se le pregunta UNA vez antes de darlo por ido
  _preguntaCallado(nx, p, sil, up) {
    if (!up || !p.up || sil < CALLADO_MS || p.preguntado === p.lastRx || !this.online() || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
    p.preguntado = p.lastRx; this._hello(nx, true);
  },
  // Sin red en el teléfono con los relés aún «abiertos» (nada mandado que lo descubra): ese rato también soy yo el sordo (a0). Se apunta aparte
  // para que mientras dure nadie siga «en línea», y se descuenta al volver. Con un puente abierto sí se oye
  _sinRed() { if (!this._sinRedAt && !(this.relays && Array.from(this.relays.values()).some(function(r) { return r.gw && r.open; }))) this._sinRedAt = Date.now(); },
  _sinRedFin() {
    if (!this._sinRedAt) return;
    if (Date.now() - this._sinRedAt > SIN_RED_MAX_MS) { this._sinRedAt = 0; return; } // tanto rato: nadie sigue «en línea» hasta oírlo
    if (!this._deafAt || this._sinRedAt < this._deafAt) this._deafAt = this._sinRedAt;
    this._sinRedAt = 0; this._deafEnd(Date.now());
  }
};
