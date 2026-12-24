/**
 * NEXO — Puente de llamada v2: marca por emisor (docs/PUENTE_LLAMADA.md punto 7; APROBACIONES 13-12 06:17, CAMBIOS 06:52 y 07:10).
 * El puente no tiene la llave de cada par, así que no puede inyectar, alterar ni repetir la voz de otro miembro.
 * - Llave de marca del par X↔Y = HMAC-SHA256(ECDH(identidad X, identidad Y), 'NEXO-GCALL-MARK-v2'): la misma en los dos lados.
 *   Identidad pública de cada miembro, en este orden (CAMBIOS 07:10 punto 2): (a) mi contacto; (b) su NEXO ID sale de la clave
 *   (nexoIdMatchesPk; nadie la puede falsear): «verificada»; (c) solo si no se puede comprobar, la que presentó quien me invitó
 *   (modelo sender keys/MLS): «sin verificar» (la fila lo dice aunque la marca cuadre), nunca pisa a una verificada y, si llegan dos
 *   distintas sin verificar para el mismo miembro, no se usa ninguna.
 * - Número del origen (como KID+CTR de SFrame, RFC 9605): época al azar por ingreso (32 b) + nº (32 b), DENTRO de lo marcado. Con eso,
 *   en directo y por puente, se descarta lo repetido y lo de una época anterior (reingreso: el nº vuelve a 1 sin chocar).
 * - El emisor manda su voz como 'w' a los tramos que entienden marcas (mv 2), SIEMPRE (también sin nadie por puente: el búfer y el
 *   descarte usan el mismo nº en directo y por puente): [época u32][nº u32][n][n × (id del receptor 2 B + marca 4 B)][opus].
 *   Marca = HMAC(llave X↔Y, gid|X|Y|época|nº|opus) truncado a 4 B, para los que NO me oyen directo según SU 'h' (no mis oídos).
 * - El puente reenvía como 's': [n][origen][época u32][nº u32][1|0][marca 4 B del receptor][opus].
 * - El receptor CON llave del origen (CAMBIOS 07:10 punto 1): marca que no cuadra → descartada; SIN marca → descartada también y la
 *   fila dice «sin marca del origen» (salvo que el propio origen me haya dicho DIRECTO, en su estado 'c', que es versión sin marcas).
 *   SIN llave (ninguna identidad aceptada): se oye y la fila dice «sin verificar» (nunca silencio), pero solo del puente que elegí para ese
 *   origen o su reserva, y sin tocar la época ni el máximo de lo autenticado (APROBACIONES 13-12 10:38/10:43).
 */
import { e2eMyPublicKey, e2eIdentityDH } from '../vault/e2e_crypto.js';
import { nexoIdMatchesPk } from './ble_helpers.js';

var ENC = new TextEncoder();
export var GM_VER = 2;            // versión de las marcas (mi estado 'c' lleva mv: 2; mv 1 = la 3341, formato anterior → como versión vieja)
var GM_FRESH_MS = 7000;
export var GB_LOSS_BAD = 30, GB_LOSS_WIN_MS = 1500, GB_BAD_MARKS = 5; // S1 / E-10: puente que pierde > 30 % en 1,5 s o 5 marcas malas → reserva
export var GM_WIN = 128;          // ventana anti-repetición en tramas (como la de SRTP: 64–128); con tramas de 20–60 ms, 2,5–7,7 s           // su 'h' vale este rato (como GHEAR_FRESH_MS)
function _nid(x) { return (x || '').toString().toLowerCase().trim(); }
// Ventana anti-repetición de SRTP (RFC 3711 §3.3.2) sobre un nº: fuera si ≤ máx − GM_WIN o ya visto. «map[key]» guarda {max, seen}.
// S1 / P-2: la usan la voz/vídeo/estado DIRECTOS por tipo (en vez de la lista de 1000, que olvidaba y dejaba repetir) y el 'r' viejo.
export function gmWin(map, key, s) {
  var st = map[key];
  if (!st) { map[key] = { max: s, seen: new Set([s]) }; return true; }
  if (s <= st.max - GM_WIN || st.seen.has(s)) return false;
  st.seen.add(s);
  if (s > st.max) { st.max = s; st.seen.forEach(function(n) { if (n <= s - GM_WIN) st.seen.delete(n); }); }
  return true;
}
function _rnd32() { var u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] >>> 0; }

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
  _mk() { var g = this.gc; if (!g) return null; g.mk = g.mk || { ids: {}, keys: {}, rid: {} }; g.mk.lvl = g.mk.lvl || {}; g.mk.bad = g.mk.bad || {}; return g.mk; },
  _markEp() { var g = this.gc; if (!g) return 0; if (!g.vep) g.vep = _rnd32() || 1; return g.vep; },

  // Identidad pública de nx: contacto → su ID sale de la llave → quien me invitó (byHost) solo si no se puede comprobar
  _markId(nx, pub, byHost) {
    var self = this, g = this.gc, mk = this._mk(), api = markApi(this.ble); nx = _nid(nx);
    if (!mk || !nx || typeof pub !== 'string' || pub.length < 40 || pub.length > 200 || nx === this._nidSelf()) return Promise.resolve(false);
    if (mk.lvl[nx] === 'v') return Promise.resolve(mk.ids[nx] === pub);
    var cp = api.contactPub(nx);
    if (cp) { this._markSetId(nx, cp, 'v'); return Promise.resolve(cp === pub); } // contacto: solo SU clave
    return Promise.resolve(api.idOk(nx, pub)).then(function(ok) {
      if (self.gc !== g) return false;
      if (mk.lvl[nx] === 'v') return mk.ids[nx] === pub;
      if (ok) { self._markSetId(nx, pub, 'v'); return true; }
      if (byHost !== true || mk.bad[nx]) return false;
      if (mk.ids[nx] && mk.ids[nx] !== pub) { // dos llaves sin verificar para el mismo miembro: ninguna
        mk.bad[nx] = 1; delete mk.ids[nx]; delete mk.lvl[nx]; delete mk.keys[nx];
        console.log('[GCALL] Dos identidades distintas para ' + nx + ' sin poder comprobarlas: no uso ninguna'); return false;
      }
      self._markSetId(nx, pub, 'h'); return true;
    }, function() { return false; });
  },
  _markSetId(nx, pub, lvl) {
    var mk = this._mk(); if (!mk) return;
    if (mk.ids[nx] !== pub) { delete mk.keys[nx]; if (mk.lkeys) delete mk.lkeys[nx]; if (mk.lkr) delete mk.lkr[nx]; if (mk.lkf) delete mk.lkf[nx]; }
    mk.ids[nx] = pub; mk.lvl[nx] = lvl; if (lvl === 'v') delete mk.bad[nx];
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
    if (!mk.ids[nx] && !mk.bad[nx]) { var cp = api.contactPub(nx); if (cp) this._markSetId(nx, cp, 'v'); }
    var pub = mk.ids[nx]; if (!pub) return Promise.resolve(null);
    if (!mk.keys[nx]) {
      mk.keys[nx] = Promise.resolve(api.dh(pub)).then(function(dh) {
        if (!dh) return null;
        return crypto.subtle.importKey('raw', dh, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
          .then(function(k) { return crypto.subtle.sign('HMAC', k, ENC.encode('NEXO-GCALL-MARK-v2')); })
          .then(function(sub) { return crypto.subtle.importKey('raw', sub, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); });
      }).catch(function() { return null; });
    }
    return mk.keys[nx];
  },
  // S1 / E-1 (COLA_3341 §S1): llave POR TRAMO X↔Y = HMAC(ECDH(identidades), 'NEXO-GCALL-LEG-v1'|gid|par ordenado), AES-GCM. Con la llave
  // común cualquier miembro puede cifrar un paquete «de X para Y» (el AAD lo fabrica cualquiera); con esta, solo X e Y. Como los
  // «pairwise keys» de Signal/MLS para lo que no debe poder hacer el resto del grupo. Promesa de CryptoKey o null sin identidad aceptada.
  _legKey(nx) {
    var g = this.gc, mk = this._mk(), api = markApi(this.ble); if (!mk || !g) return Promise.resolve(null);
    if (!mk.ids[nx] && !mk.bad[nx]) { var cp = api.contactPub(nx); if (cp) this._markSetId(nx, cp, 'v'); }
    var pub = mk.ids[nx]; if (!pub) return Promise.resolve(null);
    mk.lkeys = mk.lkeys || {}; mk.lkr = mk.lkr || {}; mk.lkf = mk.lkf || {};
    if (!mk.lkeys[nx]) {
      var info = ENC.encode('NEXO-GCALL-LEG-v1|' + g.gid + '|' + [this._nidSelf(), nx].sort().join('|'));
      var pr = mk.lkeys[nx] = Promise.resolve(api.dh(pub)).then(function(dh) {
        if (!dh) return null;
        return crypto.subtle.importKey('raw', dh, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
          .then(function(k) { return crypto.subtle.sign('HMAC', k, info); })
          .then(function(b) {
            // huella de 4 B (va en 'lk'): el par cifra con la llave del tramo solo si la mía es LA MISMA (una identidad equivocada no lo deja mudo)
            return Promise.all([crypto.subtle.importKey('raw', b, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']),
              crypto.subtle.digest('SHA-256', new Uint8Array([].concat(Array.from(ENC.encode('NEXO-GCALL-LEG-fp|')), Array.from(new Uint8Array(b)))))]);
          }).then(function(r) { var f = ''; new Uint8Array(r[1]).subarray(0, 4).forEach(function(x) { f += (x < 16 ? '0' : '') + x.toString(16); }); return { k: r[0], f: f }; });
      }).then(function(x) { if (x && mk.lkeys[nx] === pr) { mk.lkr[nx] = x.k; mk.lkf[nx] = x.f; } return x ? x.k : null; }, function() { return null; });
    }
    return mk.lkeys[nx];
  },
  // SEG-PQ2: la llave de tramo de arriba sale SOLO de las dos identidades: quien grabe hoy y las tenga mañana (robadas, o rompiendo P-256)
  // oye la llamada. Cada lado aporta además 32 bytes al azar ('ls') en su invite/offer/accept, que viajan solo por el ratchet (ya
  // poscuántico) y se olvidan al colgar. Con los dos, el tramo usa SOLO esta llave: HKDF(los dos secretos). El
  // resto del grupo no los conoce, así que sigue sin poder hacerse pasar por el par, y no depende de la rotación de la común.
  _lsMio(nx) {
    var g = this.gc; if (!g) return ''; g.lsm = g.lsm || {};
    if (!g.lsm[nx]) { var a = crypto.getRandomValues(new Uint8Array(32)), s = ''; a.forEach(function(x) { s += (x < 16 ? '0' : '') + x.toString(16); }); g.lsm[nx] = s; }
    return g.lsm[nx];
  },
  _lsOlvida(nx) { var g = this.gc; ['lsm', 'lsp', 'tr2'].forEach(function(k) { if (g && g[k]) delete g[k][nx]; }); }, // salió: al volver, secretos nuevos
  // Promesa de { k, v2 }: la del tramo con los secretos si ya tengo el suyo (el mío va en mi contestación); si no (versión anterior), la de
  // siempre. No pide conocer su identidad: el secreto llegó por la señal 1 a 1, que solo él pudo mandar y solo yo leer.
  _tramo(nx) {
    var g = this.gc, suyo = g && g.lsp && g.lsp[nx];
    if (!suyo) return this._legKey(nx).then(function(k) { return { k: k, v2: false }; });
    var mio = this._lsMio(nx), me = this._nidSelf(); g.tr2 = g.tr2 || {};
    if (!g.tr2[nx] || g.tr2[nx].de !== suyo) g.tr2[nx] = { de: suyo, p: crypto.subtle.importKey('raw', ENC.encode(me < nx ? mio + suyo : suyo + mio), 'HKDF', false, ['deriveKey']).then(function(b) {
      return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: ENC.encode('NEXO-GCALL-LEG-v2|' + g.gid + '|' + [me, nx].sort().join('|')) }, b, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }).then(function(k) { return { k: k, v2: true }; }) };
    return g.tr2[nx].p;
  },
  // S1b: huella de mi llave del tramo con nx (para la señal), con tope de espera; '' si no hay llave a tiempo
  _legKeyFp(nx, ms) {
    var self = this, mk = this._mk(); if (!mk) return Promise.resolve('');
    return Promise.race([this._legKey(nx), new Promise(function(r) { setTimeout(function() { r(null); }, ms || 300); })])
      .then(function() { return (mk.lkf && mk.lkf[nx]) || ''; }, function() { return ''; });
  },
  // S1b: la huella que el par puso en su señal autenticada (invite/offer/accept)
  _lkSigIn(nx, o) {
    var g = this.gc; if (!g || !o) return;
    // SEG-PQ2: uno distinto = salió y volvió: el tramo empieza de nuevo. Una señal atrasada no pisa a la última
    var lsT = g.lsT = g.lsT || {}, ts = Number(o.ts) || 0, lt = g.legs.get(nx);
    if (typeof o.ls === 'string' && /^[0-9a-f]{64}$/.test(o.ls) && !(ts < lsT[nx])) {
      g.lsp = g.lsp || {}; lsT[nx] = ts; if (g.lsp[nx] && g.lsp[nx] !== o.ls && lt) { lt.rxw = null; lt.rxk = null; } g.lsp[nx] = o.ls;
    }
    if (typeof o.lk !== 'string' || !/^[0-9a-f]{8}$/.test(o.lk)) return;
    g.lkSig = g.lkSig || {}; g.lkSig[nx] = o.lk;
    var l = g.legs.get(nx); if (l) l.lkStrict = undefined; // se vuelve a comparar con la señal nueva
  },
  // S1b: con su huella (de la señal 1-a-1, autenticada por el sobre E2E del que la manda: onSignal exige o.from = remitente) el tramo
  // queda con llave propia desde la primera trama (como lkOk); nada con la común en ningún caso
  _lkSigCheck(leg) {
    var g = this.gc, mk = this._mk(); if (!g || !mk || leg.lkStrict !== undefined) return;
    var sg = g.lkSig && g.lkSig[leg.nx], f = mk.lkf && mk.lkf[leg.nx]; if (!sg || !f) return;
    // huella distinta (revisora 13:17): tampoco se admite lo común; el tramo no recibe nada directo, queda por puente y se apunta
    leg.lkStrict = true;
    if (sg === f) { leg.peerLk = true; console.log('[GCALL] Tramo con ' + leg.nx + ': llave propia fijada por la señal (nada con la común)'); }
    else { leg.lkBad = true; g.lkSigBad = (g.lkSigBad || 0) + 1; console.log('[GCALL] Tramo con ' + leg.nx + ': su huella de llave no es la mía (identidad distinta): sin tramas directas, por puente (' + g.lkSigBad + ')'); }
  },
  // A quién ya tengo la llave del tramo, con su huella (va en mi 'c' como 'lk': el par cifra con ella solo cuando la mía es la suya)
  _legKeyIds() {
    var self = this, g = this.gc, mk = this._mk(), out = {}, n = 0; if (!g || !mk) return out;
    g.roster.forEach(function(nx) { if (nx === self._nidSelf()) return; if (mk.lkr && mk.lkr[nx] && mk.lkf[nx]) { if (n++ < 16) out[nx] = mk.lkf[nx]; } else self._legKey(nx); });
    return out;
  },
  // S1: el par dice en su 'c' a quién tiene la llave del tramo y con qué huella ('lk'); si es la misma que la mía, le cifro con ella
  _lkPeer(leg, o) {
    var self = this, g = this.gc, mk = this._mk(), me = this._nidSelf();
    var want = o.lk && typeof o.lk === 'object' && !Array.isArray(o.lk) && typeof o.lk[me] === 'string' ? o.lk[me] : '';
    this._legKey(leg.nx).then(function(k) {
      if (self.gc !== g) return;
      var has = !!(k && want && mk.lkf && mk.lkf[leg.nx] === want);
      if (has === !!leg.peerLk || (!has && leg.lkOk)) return; // ya autenticado: no vuelve a la común
      leg.peerLk = has;
      if (has) self._sendStateAll(); // que vea ya mi 'lk' (sin esperar 2 s)
    });
  },
  _markTag(key, from, to, ep, vseq, opus) {
    var g = this.gc, head = ENC.encode((g ? g.gid : '') + '|' + from + '|' + to + '|' + ep + '|' + vseq + '|'), m = new Uint8Array(head.length + opus.length);
    m.set(head, 0); m.set(opus, head.length);
    return crypto.subtle.sign('HMAC', key, m).then(function(s) { return new Uint8Array(s).subarray(0, 4); });
  },
  // Una trama 'r' ([n][origen][seq u32][voz], de un origen de versión vieja) como 's' sin marca ([n][origen][0][seq][0][4 B][voz])
  _markPlain(r) {
    var o = 1 + r[0], out = new Uint8Array(r.length + 9);
    out.set(r.subarray(0, o), 0); out.set(r.subarray(o, o + 4), o + 4); out[o + 8] = 0; out.set(r.subarray(o + 4), o + 13); return out;
  },
  _markRid(nx) { var mk = this._mk(); if (!mk.rid[nx]) mk.rid[nx] = _rid(nx); return mk.rid[nx]; },

  // ¿Lo acepto? Por origen: época vigente y nº no visto. Lo de una época anterior (reingreso, repetición) se descarta.
  // Ventana deslizante por el nº más alto (SRTP, RFC 3711 §3.3.2; APROBACIONES 08:42 punto 2): fuera si ≤ máx − GM_WIN, o ya visto.
  // Solo con lo autenticado (marca 'ok' o voz directa): lo 'sin' va por _vAcceptWeak y nunca mueve esta ventana (APROBACIONES 10:38/10:43).
  _vAccept(origin, ep, vseq) {
    var g = this.gc; if (!g) return false;
    g.vs = g.vs || {}; g.vold = g.vold || {};
    var st = g.vs[origin];
    if (!st || st.ep !== ep) {
      var old = g.vold[origin] = g.vold[origin] || new Set();
      if (old.has(ep)) return false;
      if (st) old.add(st.ep);
      st = g.vs[origin] = { ep: ep, max: vseq, seen: new Set([vseq]) };
      return true;
    }
    if (vseq <= st.max - GM_WIN || st.seen.has(vseq)) return false;
    st.seen.add(vseq);
    if (vseq > st.max) { st.max = vseq; st.seen.forEach(function(n) { if (n <= vseq - GM_WIN) st.seen.delete(n); }); }
    return true;
  },
  // Sin marca verificable ('sin': no tengo su llave, o el origen me dijo directo que es versión sin marcas). Ya viene solo del puente que
  // YO elegí para ese origen o su reserva (_vWeakFrom). Nunca toca la ventana de lo autenticado: época nueva o salto del máximo solo con
  // 'ok' o por directo. Sin llave no hay repetición que defender (quien la mande puede inventar voz): solo se quita lo doble con una lista
  // corta por (origen, puente). Así nada de lo que meta un tramo calla al origen por otro camino, ni tras un silencio (DTX) ni al reingresar.
  _vWeakFrom(origin, via) { var g = this.gc, b = g && g.bsel && g.bsel[origin]; return !!(b && via && (b.b === via || b.r === via)); },
  _vAcceptWeak(origin, via, ep, vseq) {
    var g = this.gc; if (!g) return false;
    var st = g.vs && g.vs[origin];
    if (st && st.ep === ep && (vseq <= st.max - GM_WIN || st.seen.has(vseq))) return false; // ya oído autenticado (solo se lee)
    g.vsw = g.vsw || {}; var k = origin + '>' + via, w = g.vsw[k] = g.vsw[k] || new Set(), id = ep + ':' + vseq;
    if (w.has(id)) return false;
    w.add(id); if (w.size > 2 * GM_WIN) w.delete(w.values().next().value);
    return true;
  },
  // Lo que llega sin marca verificable de un tramo que no es mi puente ni su reserva para ese origen: descartado (no cambia nada)
  _markNotSel(origin, via) {
    var g = this.gc; if (!g) return;
    g.markNotSel = (g.markNotSel || 0) + 1;
    if (g.markNotSel === 1 || g.markNotSel % 100 === 0) console.log('[GCALL] Voz sin marca de ' + origin + ' por ' + via + ', que no es mi puente para él: descartada (' + g.markNotSel + ')');
  },
  // ¿Tengo (o puedo tener) la identidad de x? (síncrono: para elegir puente)
  _markHasId(x) { var mk = this._mk(); if (!mk) return false; if (mk.ids[x]) return true; return !mk.bad[x] && !!markApi(this.ble).contactPub(x); },
  // Salió: se olvida su nº (al volver, época nueva) pero su época queda como vieja (lo repetido de antes no entra)
  _vForget(origin) {
    var g = this.gc; if (g && g.vsw) Object.keys(g.vsw).forEach(function(k) { if (k.split('>')[0] === origin) delete g.vsw[k]; });
    if (!g || !g.vs || !g.vs[origin]) return;
    g.vold = g.vold || {}; (g.vold[origin] = g.vold[origin] || new Set()).add(g.vs[origin].ep); delete g.vs[origin];
  },

  // Emisor: la trama 'w' con las marcas para los que no me oyen directo (promesa de bytes)
  _markFrame(opus, unheard) {
    var self = this, g = this.gc, me = this._nidSelf(); if (!g) return Promise.resolve(null);
    var vseq = g.vseq = ((g.vseq || 0) + 1) >>> 0, ep = this._markEp();
    return Promise.all(unheard.map(function(y) {
      return self._markKey(y).then(function(k) { return k ? Promise.all([self._markRid(y), self._markTag(k, me, y, ep, vseq, opus)]) : null; });
    })).then(function(rs) {
      rs = rs.filter(Boolean).slice(0, 8);
      var out = new Uint8Array(9 + rs.length * 6 + opus.length), dv = new DataView(out.buffer);
      dv.setUint32(0, ep); dv.setUint32(4, vseq); out[8] = rs.length;
      rs.forEach(function(r, i) { out.set(r[0], 9 + i * 6); out.set(r[1], 11 + i * 6); });
      out.set(opus, 9 + rs.length * 6);
      return out;
    });
  },
  // Partes de una trama 'w' (null si está mal formada)
  _markParse(w) {
    if (!w || w.length < 10) return null;
    var dv = new DataView(w.buffer, w.byteOffset, 8), ep = dv.getUint32(0), vseq = dv.getUint32(4), n = w[8];
    if (n > 8 || w.length < 9 + n * 6 + 1) return null;
    var marks = []; for (var i = 0; i < n; i++) marks.push({ rid: w.subarray(9 + i * 6, 11 + i * 6), tag: w.subarray(11 + i * 6, 15 + i * 6) });
    return { ep: ep, vseq: vseq, marks: marks, opus: w.subarray(9 + n * 6) };
  },
  // Puente: la marca de «y» dentro de una trama 'w' (4 B), o null
  _markFor(parsed, y) {
    return this._markRid(y).then(function(rid) {
      var m = null; parsed.marks.forEach(function(x) { if (x.rid[0] === rid[0] && x.rid[1] === rid[1]) m = x.tag; });
      return m;
    });
  },
  // Receptor: ¿la marca de origin para mí cuadra? → 'ok' | 'mala' | 'nomark' (con llave y sin marca) | 'sin' (sin llave: «sin verificar»)
  _markCheck(origin, ep, vseq, tag, opus) {
    var self = this, me = this._nidSelf(), g = this.gc;
    return this._markKey(origin).then(function(k) {
      if (!k) return 'sin';
      if (!tag) return (g && g.oldVer && g.oldVer[origin]) ? 'sin' : 'nomark'; // sin marca teniendo llave: solo si EL ORIGEN me dijo que es versión sin marcas
      return self._markTag(k, origin, me, ep, vseq, opus).then(function(t) { return (t[0] === tag[0] && t[1] === tag[1] && t[2] === tag[2] && t[3] === tag[3]) ? 'ok' : 'mala'; });
    });
  },
  // Lo que viene sin marca de alguien de quien tengo llave: descartado y la fila lo dice
  _markNoMark(origin) {
    var g = this.gc; if (!g) return;
    g.markNo = (g.markNo || 0) + 1;
    if (g.markNo === 1 || g.markNo % 100 === 0) console.log('[GCALL] Voz de ' + origin + ' sin su marca teniendo yo su llave: descartada (' + g.markNo + ')');
    var ol = this._leg(origin); if (ol && !ol.nomark) { ol.nomark = true; this._set(null); }
  },
  // Quién NO me oye directo, según SU 'h' (enlace simétrico, como el HELLO de OLSR): sin su 'h' fresco, o su 'h' sin mí
  _markUnheard() {
    var g = this.gc, me = this._nidSelf(), now = Date.now(), out = []; if (!g) return out;
    g.roster.forEach(function(x) {
      if (x === me) return;
      var l = g.legs.get(x);
      if (!(l && l.state === 'active' && l.peerHears && now - (l.peerHearsAt || 0) < GM_FRESH_MS && l.peerHears.has(me))) out.push(x);
    });
    return out;
  },
  _markSend(opus) {
    var self = this, g = this.gc;
    this._markFrame(opus, this._markUnheard()).then(function(w) {
      if (!w || self.gc !== g) return;
      g.legs.forEach(function(l) { if (l.state === 'active' && l.peerMark) self._sendTo(l, w, 'w'); });
    }).catch(function() {});
  },
  // Mi estado 'c': entiendo 'w'/'s' (mv) y, si alguien no me oye directo, las identidades que conozco (I)
  _markState(o) { o.mv = GM_VER; o.lk = this._legKeyIds(); if (this._markUnheard().length) o.I = this._markIdsOut(); return o; },
  // Estado 'c' recibido DIRECTO de un par: su versión de marcas (lo único que autentica «versión sin marcas» es el propio origen)
  // S1 / E-10: con «weak» (llegó con la llave común, sin autenticar el tramo) no baja de versión a quien ya mostró mv 2
  _markPeer(leg, o, weak) {
    var g = this.gc; if (!g) return;
    g.oldVer = g.oldVer || {};
    if (weak && o.mv !== GM_VER && (leg.peerMark || leg.lkOk)) return;
    if (o.mv === GM_VER) { leg.peerMark = true; delete g.oldVer[leg.nx]; this._markIdsIn(o.I, false); }
    // S6 / R-6: un 'c' weak mv≠2 (la llave común la tiene todo el grupo) marca a X «sin marcas» solo PROVISIONAL: al demostrar X su llave
    // de tramo (lkOk, cosa de mv 2) la marca se borra (group_call.js); una versión vieja de verdad nunca tiene lk y se queda marcada
    else { leg.peerMark = false; g.oldVer[leg.nx] = true; if (weak) (g.oldVerW = g.oldVerW || {})[leg.nx] = true; else if (g.oldVerW) delete g.oldVerW[leg.nx]; }
  },
  // Puente: la voz marcada de «from» a quien me la pidió: 's' con SU marca (versión con marcas) o 'r' sin marca (versión anterior)
  _relayW(from, pw) {
    var self = this, g = this.gc; if (!g || g.held || !g.roster.has(from.nx)) return;
    var now = Date.now(), id = ENC.encode(from.nx);
    this._bridgeUp(from.nx, pw.ep, pw.vseq);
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
        var out = new Uint8Array(1 + id.length + 13 + pw.opus.length), o = 1 + id.length, dv = new DataView(out.buffer);
        out[0] = id.length; out.set(id, 1); dv.setUint32(o, pw.ep); dv.setUint32(o + 4, pw.vseq);
        out[o + 8] = tag ? 1 : 0; if (tag) out.set(tag, o + 9); out.set(pw.opus, o + 13);
        self._sendTo(y, out, 's');
      }).catch(function() {});
    });
  },
  // Voz directa de un par en 'w': se reenvía a quien me la pidió y se oye una sola vez (mismo nº que por puente)
  // S1: «weak» = llegó con la llave común (versión sin llave por tramo, o aún sin ella): no mueve la época ni el máximo de lo autenticado
  _onDirectW(leg, pt, weak) {
    var g = this.gc, pw = this._markParse(pt); if (!pw) return;
    this._relayW(leg, pw);
    if (!(weak ? this._vAcceptWeak(leg.nx, leg.nx, pw.ep, pw.vseq) : this._vAccept(leg.nx, pw.ep, pw.vseq))) return;
    if (pw.opus.byteLength > 2 && g.hub && g.hub.play) g.hub.play(leg.nx, new Uint8Array(pw.opus), pw.vseq);
  },
  // Receptor: voz de otro con marca para mí ('s'). Marca que no cuadra, o falta teniendo yo llave → descartada.
  _onRelayedS(via, pt) {
    var self = this, g = this.gc, h = this._relayHead(via, pt, 14); if (!h) return;
    var o = 1 + h.n, dv = new DataView(pt.buffer, pt.byteOffset + o, 8), ep = dv.getUint32(0), vseq = dv.getUint32(4);
    var tag = pt[o + 8] === 1 ? pt.subarray(o + 9, o + 13) : null, opus = pt.subarray(o + 13);
    this._markCheck(h.origin, ep, vseq, tag, opus).then(function(v) {
      if (self.gc !== g) return;
      if (v === 'mala') {
        self._bBadNote(h.origin + '>' + via.nx); // S1 / E-10: GB_BAD_MARKS malas por este puente → la reserva
        g.markBad = (g.markBad || 0) + 1;
        if (g.markBad === 1 || g.markBad % 100 === 0) console.log('[GCALL] Voz de ' + h.origin + ' por ' + via.nx + ' con marca que no cuadra: descartada (' + g.markBad + ')');
        return;
      }
      if (v === 'nomark') { self._markNoMark(h.origin); return; }
      // sin marca verificable ('sin'): solo de quien elegí como puente de ese origen o su reserva (APROBACIONES 10:38); otro miembro
      // podría inventarle voz o, con una época falsa, callarlo
      if (v === 'sin' && !self._vWeakFrom(h.origin, via.nx)) { self._markNotSel(h.origin, via.nx); return; }
      // (tras comprobar la marca: una copia falsa no tapa a la buena; época y nº van dentro de lo marcado). El flujo por «via» está vivo
      // y cuenta para su pérdida aunque la misma trama ya llegara por otro camino (si no, el más lento parece caído)
      (g.bflow = g.bflow || {})[h.origin + '>' + via.nx] = Date.now();
      self._lossNote(h.origin + '>' + via.nx, ep, vseq);
      self._bLossNote(h.origin + '>' + via.nx, ep, vseq);
      if (!(v === 'ok' ? self._vAccept(h.origin, ep, vseq) : self._vAcceptWeak(h.origin, via.nx, ep, vseq))) return;
      if (v === 'ok') (g.markOk = g.markOk || {})[h.origin] = true;
      var ol = self._leg(h.origin), unv = v === 'sin' || !(g.mk && g.mk.lvl && g.mk.lvl[h.origin] === 'v');
      if (!!ol.unverified !== unv || ol.nomark) { ol.unverified = unv; ol.nomark = false; self._set(null); }
      self._relayedVoice(via, h.origin, vseq, opus);
    }).catch(function() {});
  },
  // Pérdida medida por huecos del nº (para el tope dinámico del puente, como la estimación por pérdidas de GCC)
  _lossNote(k, ep, vseq) {
    var g = this.gc; g.lsw = g.lsw || {};
    var w = g.lsw[k]; if (!w || w.ep !== ep || vseq < w.min || vseq - w.min > 5000) w = g.lsw[k] = { ep: ep, min: vseq, max: vseq, n: 0 };
    if (vseq > w.max) w.max = vseq; w.n++;
  },
  // S1 / E-10 (agujero negro): pérdida que mide el RECEPTOR por cada (origen>puente) en la ventana deslizante de GB_LOSS_WIN_MS, por huecos del nº
  // marcado (la voz y el latido lo llevan). Un puente que deja pasar «algo» ya no parece vivo: > GB_LOSS_BAD % o GB_BAD_MARKS marcas
  // malas → _bBad y el receptor pasa a la reserva (como la estimación por pérdidas de GCC, pero para elegir camino)
  _bLossNote(k, ep, vseq) {
    var g = this.gc, now = Date.now(); g.bl = g.bl || {};
    var w = g.bl[k]; if (!w || w.ep !== ep) w = g.bl[k] = { ep: ep, a: [] };
    w.a.push([now, vseq]); while (w.a.length && now - w.a[0][0] > GB_LOSS_WIN_MS) w.a.shift();
    if (w.a.length > 400) w.a.splice(0, w.a.length - 400);
  },
  _bBadNote(k) { var g = this.gc; g.bbad = g.bbad || {}; g.bbad[k] = (g.bbad[k] || 0) + 1; },
  // ventana deslizante: lo recibido en los últimos GB_LOSS_WIN_MS (con ≥ 10 esperadas y ≥ 0,5 s de muestra)
  _bBad(k, now) {
    var g = this.gc; if (!g) return false;
    if (g.bbad && g.bbad[k] >= GB_BAD_MARKS) { delete g.bbad[k]; console.log('[GCALL] ' + k + ': ' + GB_BAD_MARKS + ' marcas malas por ese puente'); return true; }
    var w = g.bl && g.bl[k]; if (!w) return false;
    while (w.a.length && now - w.a[0][0] > GB_LOSS_WIN_MS) w.a.shift();
    if (w.a.length < 2 || now - w.a[0][0] < 500) return false;
    var mn = Infinity, mx = -Infinity, seen = new Set(); w.a.forEach(function(x) { if (x[1] < mn) mn = x[1]; if (x[1] > mx) mx = x[1]; seen.add(x[1]); });
    var exp = mx - mn + 1; if (exp < 10 || exp > 5000) return false;
    var loss = 100 * (1 - seen.size / exp);
    if (loss > GB_LOSS_BAD) { delete g.bl[k]; if (g.bbad) delete g.bbad[k]; console.log('[GCALL] ' + k + ': el puente pierde ' + Math.round(loss) + ' % (medido por mí)'); return true; }
    return false;
  },
  // % perdido por cada puente desde la última vez (y se empieza de nuevo); solo con ≥ 10 tramas esperadas
  _lossOut() {
    var g = this.gc, by = {}, out = {}; if (!g || !g.lsw) return out;
    Object.keys(g.lsw).forEach(function(k) { var w = g.lsw[k], via = k.split('>')[1], exp = w.max - w.min + 1; by[via] = by[via] || [0, 0]; by[via][0] += exp; by[via][1] += Math.min(w.n, exp); });
    Object.keys(by).forEach(function(v) { if (by[v][0] >= 10) out[v] = Math.round(100 * (1 - by[v][1] / by[v][0])); });
    g.lsw = {}; return out;
  },
};

export function installMark(proto) { Object.keys(markMethods).forEach(function(k) { proto[k] = markMethods[k]; }); }
