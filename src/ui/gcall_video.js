/**
 * NEXO — Puente de llamada v2, etapa 3: la IMAGEN también pasa por el puente (docs/PUENTE_LLAMADA.md punto 6).
 * - Solo por Wi-Fi: el emisor manda 'x' (su imagen con las marcas de etapa 2) y el puente la reenvía como 'y' con la marca de cada
 *   receptor, solo si su tramo al receptor es Wi-Fi (lan:) y su capacidad q ≥ GV_MIN_Q (si no, pasa solo la voz). Por Bluetooth, nunca.
 * - La imagen es WebCodecs (completas y diferencias): no se tiran diferencias sueltas (rompería la cadena); con q baja no se reenvía.
 * - «Mándame una imagen completa» de un origen que oigo por puente: 'k' con [2, origen] al puente, que se lo pide al origen (≤ 1/s).
 * - Marca mala o quitada tras haber llegado marcada → descartada; sin llave → se ve («sin verificar» ya lo dice la fila).
 */
export var GV_MIN_Q = 60; // (la imagen cuesta: con q < 60 —teléfono tibio o batería media— el puente pasa solo la voz)
var ENC = new TextEncoder(), DEC = new TextDecoder();

export var videoMethods = {
  // Emisor: ¿mi imagen va marcada ('x') a los tramos nuevos? (alguien no me oye directo)
  _videoOut(bytes) {
    var self = this, g = this.gc; if (!g) return false;
    if (!this._markNeeded()) return false;
    this._markFrame(bytes, this._markUnheard()).then(function(x) {
      if (!x || self.gc !== g) return;
      g.legs.forEach(function(l) { if (l.state === 'active' && l.peerMark) self._sendTo(l, x, 'x'); });
    }).catch(function() {});
    return true;
  },
  // Puente: la imagen marcada de «from» a quien me pidió su voz, solo por Wi-Fi y con q suficiente
  _relayX(from, px) {
    var self = this, g = this.gc; if (!g || g.held || !g.roster.has(from.nx) || this._myQ() < GV_MIN_Q) return;
    var now = Date.now(), id = ENC.encode(from.nx);
    g.legs.forEach(function(y) {
      if (y === from || y.state !== 'active' || !y.peerMark || !self._bridgeWants(from, y, now)) return;
      var link = self._link(y.nx); if (!link || String(link).indexOf('lan:') !== 0) return;
      self._markFor(px, y.nx).then(function(tag) {
        if (self.gc !== g) return;
        var o = 1 + id.length, out = new Uint8Array(o + 4 + 1 + 4 + px.opus.length);
        out[0] = id.length; out.set(id, 1); new DataView(out.buffer).setUint32(o, px.vseq);
        out[o + 4] = tag ? 1 : 0; if (tag) out.set(tag, o + 5); out.set(px.opus, o + 9);
        self._sendTo(y, out, 'y');
      }).catch(function() {});
    });
  },
  // Receptor: imagen de otro por el puente ('y'), con su marca para mí
  _onRelayedY(via, pt) {
    var self = this, g = this.gc, h = this._relayHead(via, pt, 9); if (!h) return;
    var o = 1 + h.n, vseq = new DataView(pt.buffer, pt.byteOffset + o, 4).getUint32(0);
    var tag = pt[o + 4] === 1 ? pt.subarray(o + 5, o + 9) : null, img = pt.subarray(o + 9);
    g.vidSeen = g.vidSeen || new Set(); var sk = h.origin + ':' + vseq;
    if (g.vidSeen.has(sk)) return;
    this._markCheck(h.origin, vseq, tag, img).then(function(v) {
      if (self.gc !== g || v === 'mala' || g.vidSeen.has(sk)) { if (v === 'mala' && self.gc === g) g.markBad = (g.markBad || 0) + 1; return; }
      g.vidSeen.add(sk); if (g.vidSeen.size > 600) g.vidSeen.delete(g.vidSeen.values().next().value);
      if (g.hub && g.hub.playVideo) g.hub.playVideo(h.origin, new Uint8Array(img));
    }).catch(function() {});
  },
  // Pedir una imagen completa de nx: directo si lo oigo; si no, a mi puente para nx
  _askKeyVia(nx) {
    var g = this.gc, sel = g && g.bsel && g.bsel[nx], b = sel && g.legs.get(sel.b); if (!b || b.state !== 'active') return false;
    var id = ENC.encode(nx), out = new Uint8Array(1 + id.length); out[0] = 2; out.set(id, 1);
    this._sendTo(b, out, 'k'); return true;
  },
  // Puente: «y» me pide una imagen completa de un origen que le paso → se la pido al origen (como mucho una por segundo)
  _keyForward(y, pt) {
    var g = this.gc; if (!g || pt.length < 3) return;
    var origin = DEC.decode(pt.subarray(1)).toLowerCase().trim(), ol = g.legs.get(origin), now = Date.now();
    if (!ol || ol.state !== 'active' || !(g.bserve && g.bserve[origin] && g.bserve[origin].has(y.nx))) return;
    g.keyFwdAt = g.keyFwdAt || {}; if (now - (g.keyFwdAt[origin] || 0) < 1000) return; g.keyFwdAt[origin] = now;
    this._sendTo(ol, new Uint8Array([1]), 'k');
  },
};

export function installVideo(proto) { Object.keys(videoMethods).forEach(function(k) { proto[k] = videoMethods[k]; }); }
