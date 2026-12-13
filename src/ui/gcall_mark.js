/**
 * NEXO — Puente de llamada v2, etapa 2: marca por emisor (docs/PUENTE_LLAMADA.md punto 7 y cierre de la revisora; APROBACIONES
 * 13-12 06:17). El puente no tiene la llave de cada par, así que no puede inyectar ni alterar la voz de otro miembro.
 * - Llave de marca del par X↔Y = HMAC-SHA256(ECDH(identidad X, identidad Y), 'NEXO-GCALL-MARK-v1'): la misma en los dos lados, sin
 *   ser contactos. La identidad pública de cada miembro se acepta si (a) es mi contacto, (b) su NEXO ID sale de la clave
 *   (nexoIdMatchesPk; nadie la puede falsear) o (c) la presentó el creador en la invitación (modelo sender keys/MLS).
 * - El emisor manda su voz como 'w' a los tramos nuevos: [vseq u32][n][n × (id del receptor 2 B + marca 4 B)][opus]. Marca =
 *   HMAC(llave X↔Y, gid|X|Y|vseq|opus) truncado a 4 B, solo para los que NO lo oyen directo (los que van por puente).
 * - El puente reenvía como 's': [n][origen][vseq u32][marca 4 B del receptor][opus]. El receptor con llave comprueba: marca que no
 *   cuadra → descartado. Sin llave (no hay identidad aceptada): se oye, pero la fila dice «sin verificar» (nunca silencio).
 */
import { e2eMyPublicKey, e2eIdentityDH } from '../vault/e2e_crypto.js';
import { nexoIdMatchesPk } from './ble_helpers.js';

var ENC = new TextEncoder();
function _nid(x) { return (x || '').toString().toLowerCase().trim(); }

// Lo que toca a la identidad, por defecto con e2e_crypto (la simulación inyecta ble.gcallKeys con lo mismo por teléfono)
export function markApi(ble) {
  if (ble && ble.gcallKeys) return ble.gcallKeys;
  return {
    myPub: function() { return e2eMyPublicKey(); },
    contactPub: function(nx) { return (ble && typeof ble._contactKey === 'function' && ble._contactKey(nx)) || null; },
    dh: function(pub) { return e2eIdentityDH(pub); },
    idOk: function(nx, pub) { return nexoIdMatchesPk(nx, pub); },
  };
}

/** id corto (2 B) de un receptor dentro de la llamada: los dos primeros bytes de SHA-256(nx) (choque = marca que no cuadra → se descarta). */
function _rid(nx) { return crypto.subtle.digest('SHA-256', ENC.encode('gcm|' + nx)).then(function(h) { return new Uint8Array(h).subarray(0, 2); }); }

export var markMethods = {
  _mk() { var g = this.gc; if (!g) return null; g.mk = g.mk || { ids: {}, keys: {}, rid: {} }; return g.mk; },

  // Acepto la identidad pública de nx si es mi contacto, si su NEXO ID sale de ella o si viene del creador (byHost: de su invitación)
  _markId(nx, pub, byHost) {
    var self = this, g = this.gc, mk = this._mk(), api = markApi(this.ble); nx = _nid(nx);
    if (!mk || !nx || typeof pub !== 'string' || pub.length < 40 || pub.length > 200 || mk.ids[nx] || nx === this._nidSelf()) return Promise.resolve(false);
    var cp = api.contactPub(nx);
    if (cp) { if (cp === pub) { mk.ids[nx] = pub; return Promise.resolve(true); } return Promise.resolve(false); } // contacto: solo SU clave
    if (byHost === true) { mk.ids[nx] = pub; return Promise.resolve(true); }
    return Promise.resolve(api.idOk(nx, pub)).then(function(ok) { if (ok && self.gc === g && !mk.ids[nx]) mk.ids[nx] = pub; return !!ok; }, function() { return false; });
  },
  _markIdsIn(map, byHost) { var self = this; if (map && typeof map === 'object' && !Array.isArray(map)) Object.keys(map).slice(0, 16).forEach(function(nx) { self._markId(nx, map[nx], byHost); }); },
  // Las identidades que conozco (para la invitación y para mi estado 'c': así las aprende quien no es contacto)
  _markIdsOut() {
    var mk = this._mk(), api = markApi(this.ble), out = {}, me = this._nidSelf(), g = this.gc;
    var mp = api.myPub(); if (mp) out[me] = mp;
    if (g) g.roster.forEach(function(nx) { var p = (mk && mk.ids[nx]) || api.contactPub(nx); if (p) out[nx] = p; });
    return out;
  },
  // Llave de marca del par con nx (promesa de CryptoKey HMAC, o null sin identidad aceptada)
  _markKey(nx) {
    var mk = this._mk(), api = markApi(this.ble); if (!mk) return Promise.resolve(null);
    if (!mk.ids[nx]) { var cp = api.contactPub(nx); if (cp) mk.ids[nx] = cp; }
    var pub = mk.ids[nx]; if (!pub) return Promise.resolve(null);
    if (!mk.keys[nx]) {
      mk.keys[nx] = Promise.resolve(api.dh(pub)).then(function(dh) {
        if (!dh) return null;
        return crypto.subtle.importKey('raw', dh, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
          .then(function(k) { return crypto.subtle.sign('HMAC', k, ENC.encode('NEXO-GCALL-MARK-v1')); })
          .then(function(sub) { return crypto.subtle.importKey('raw', sub, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); });
      }).catch(function() { return null; });
    }
    return mk.keys[nx];
  },
  _markTag(key, from, to, vseq, opus) {
    var g = this.gc, head = ENC.encode((g ? g.gid : '') + '|' + from + '|' + to + '|' + vseq + '|'), m = new Uint8Array(head.length + opus.length);
    m.set(head, 0); m.set(opus, head.length);
    return crypto.subtle.sign('HMAC', key, m).then(function(s) { return new Uint8Array(s).subarray(0, 4); });
  },
  // Una trama 'r' ([n][origen][seq u32][voz]) como 's' sin marca ([n][origen][seq u32][0][4 B][voz])
  _markPlain(r) {
    var o = 1 + r[0] + 4, out = new Uint8Array(r.length + 5);
    out.set(r.subarray(0, o), 0); out[o] = 0; out.set(r.subarray(o), o + 5); return out;
  },
  _markRid(nx) { var mk = this._mk(); if (!mk.rid[nx]) mk.rid[nx] = _rid(nx); return mk.rid[nx]; },

  // Emisor: la trama 'w' con las marcas para los que me oyen por puente (promesa de bytes, o null si no hace falta)
  _markFrame(opus, unheard) {
    var self = this, g = this.gc, me = this._nidSelf(); if (!g || !unheard.length) return Promise.resolve(null);
    var vseq = g.vseq = ((g.vseq || 0) + 1) >>> 0;
    return Promise.all(unheard.map(function(y) {
      return self._markKey(y).then(function(k) { return k ? Promise.all([self._markRid(y), self._markTag(k, me, y, vseq, opus)]) : null; });
    })).then(function(rs) {
      rs = rs.filter(Boolean).slice(0, 8);
      var out = new Uint8Array(5 + rs.length * 6 + opus.length), dv = new DataView(out.buffer);
      dv.setUint32(0, vseq); out[4] = rs.length;
      rs.forEach(function(r, i) { out.set(r[0], 5 + i * 6); out.set(r[1], 7 + i * 6); });
      out.set(opus, 5 + rs.length * 6);
      return out;
    });
  },
  // Partes de una trama 'w' (null si está mal formada)
  _markParse(w) {
    if (!w || w.length < 6) return null;
    var vseq = new DataView(w.buffer, w.byteOffset, 4).getUint32(0), n = w[4];
    if (n > 8 || w.length < 5 + n * 6 + 1) return null;
    var marks = []; for (var i = 0; i < n; i++) marks.push({ rid: w.subarray(5 + i * 6, 7 + i * 6), tag: w.subarray(7 + i * 6, 11 + i * 6) });
    return { vseq: vseq, marks: marks, opus: w.subarray(5 + n * 6) };
  },
  // Puente: la marca de «y» dentro de una trama 'w' (4 B), o null
  _markFor(parsed, y) {
    return this._markRid(y).then(function(rid) {
      var m = null; parsed.marks.forEach(function(x) { if (x.rid[0] === rid[0] && x.rid[1] === rid[1]) m = x.tag; });
      return m;
    });
  },
  // Receptor: ¿la marca de origin para mí cuadra? → 'ok' | 'mala' | 'sin' (sin llave: «sin verificar»)
  _markCheck(origin, vseq, tag, opus) {
    var self = this, me = this._nidSelf();
    return this._markKey(origin).then(function(k) {
      if (!k) return 'sin';
      if (!tag) return (self.gc && self.gc.markOk && self.gc.markOk[origin]) ? 'mala' : 'sin'; // sin marca: si ya me llegó marcada, la quitó el puente; si no, puede ser una versión sin marcas («sin verificar»)
      return self._markTag(k, origin, me, vseq, opus).then(function(t) { return (t[0] === tag[0] && t[1] === tag[1] && t[2] === tag[2] && t[3] === tag[3]) ? 'ok' : 'mala'; });
    });
  },
  // ¿Alguien de la llamada no me oye directo y tengo tramos que entienden 'w'?
  _markUnheard() { var g = this.gc, me = this._nidSelf(), h = this._hears(), out = []; if (g) g.roster.forEach(function(x) { if (x !== me && h.indexOf(x) < 0) out.push(x); }); return out; },
  _markNeeded() {
    var g = this.gc, any = false; if (!g) return false;
    g.legs.forEach(function(l) { if (l.state === 'active' && l.peerMark) any = true; });
    return any && this._markUnheard().length > 0;
  },
  _markSend(opus) {
    var self = this, g = this.gc;
    this._markFrame(opus, this._markUnheard()).then(function(w) {
      if (!w || self.gc !== g) return;
      g.legs.forEach(function(l) { if (l.state === 'active' && l.peerMark) self._sendTo(l, w, 'w'); });
    }).catch(function() {});
  },
  // Mi estado 'c': entiendo 'w'/'s' (mv) y, si alguien no me oye directo, las identidades que conozco (I)
  _markState(o) { o.mv = 1; if (this._markUnheard().length) o.I = this._markIdsOut(); return o; },
  // Puente: la voz marcada de «from» a quien me la pidió: 's' con SU marca (versión con marcas) o 'r' sin marca (versión anterior)
  _relayW(from, pw) {
    var self = this, g = this.gc; if (!g || g.held || !g.roster.has(from.nx)) return;
    var now = Date.now(), id = ENC.encode(from.nx);
    g.legs.forEach(function(y) {
      if (y === from || y.state !== 'active' || !self._bridgeWants(from, y, now)) return;
      var k = from.nx + '>' + y.nx; g.relaying = g.relaying || {};
      if (!g.relaying[k] || now - g.relaying[k] > self._relayFresh()) console.log('[GCALL] Puente: ' + from.nx + ' y ' + y.nx + ' no se oyen directo: les paso la voz');
      g.relaying[k] = now;
      if (!y.peerMark) {
        var r = new Uint8Array(1 + id.length + 4 + pw.opus.length);
        r[0] = id.length; r.set(id, 1); new DataView(r.buffer).setUint32(1 + id.length, pw.vseq); r.set(pw.opus, 5 + id.length);
        self._sendTo(y, r, 'r'); return;
      }
      self._markFor(pw, y.nx).then(function(tag) {
        if (self.gc !== g) return;
        var out = new Uint8Array(1 + id.length + 4 + 1 + 4 + pw.opus.length), o = 1 + id.length;
        out[0] = id.length; out.set(id, 1); new DataView(out.buffer).setUint32(o, pw.vseq);
        out[o + 4] = tag ? 1 : 0; if (tag) out.set(tag, o + 5); out.set(pw.opus, o + 9);
        self._sendTo(y, out, 's');
      }).catch(function() {});
    });
  },
  // Receptor: voz de otro con marca para mí ('s'). Marca que no cuadra (o quitada teniendo yo llave) → descartada.
  _onRelayedS(via, pt) {
    var self = this, g = this.gc, h = this._relayHead(via, pt, 9); if (!h) return;
    var o = 1 + h.n, vseq = new DataView(pt.buffer, pt.byteOffset + o, 4).getUint32(0);
    var tag = pt[o + 4] === 1 ? pt.subarray(o + 5, o + 9) : null, opus = pt.subarray(o + 9);
    g.relSeen = g.relSeen || new Set(); var sk = h.origin + ':s' + vseq;
    if (g.relSeen.has(sk)) return; // (se anota tras comprobar la marca: una copia falsa no tapa a la buena)
    this._markCheck(h.origin, vseq, tag, opus).then(function(v) {
      if (self.gc !== g) return;
      if (v === 'mala') {
        g.markBad = (g.markBad || 0) + 1;
        if (g.markBad === 1 || g.markBad % 100 === 0) console.log('[GCALL] Voz de ' + h.origin + ' por ' + via.nx + ' con marca que no cuadra: descartada (' + g.markBad + ')');
        return;
      }
      if (g.relSeen.has(sk)) return; g.relSeen.add(sk); if (g.relSeen.size > 2000) g.relSeen.delete(g.relSeen.values().next().value);
      (g.bflow = g.bflow || {})[h.origin + '>' + via.nx] = Date.now();
      if (v === 'ok') (g.markOk = g.markOk || {})[h.origin] = true;
      var ol = self._leg(h.origin), unv = v === 'sin';
      if (!!ol.unverified !== unv) { ol.unverified = unv; self._set(null); }
      self._relayedVoice(via, h.origin, vseq, opus);
    }).catch(function() {});
  },
};

export function installMark(proto) { Object.keys(markMethods).forEach(function(k) { proto[k] = markMethods[k]; }); }
