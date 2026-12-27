/**
 * call_p2p.js — LLAMADAS Y VIDEOLLAMADAS POR INTERNET DIRECTAS entre los dos teléfonos (dueño 13-11: «no me gusta que solo
 * con Tor se habilite el vídeo; debería de ser siempre» → «sí, hazlo así, directo por defecto»).
 *
 * Por internet la llamada iba por los relés (buzones públicos: retraso de segundos, sin vídeo) o por Tor directo (lento, y
 * estaba apagado en el S24). Ahora, en cuanto empieza una llamada con alguien que está por internet, los dos teléfonos
 * buscan un camino DIRECTO (WebRTC, como las llamadas de WhatsApp): un servidor público de ayuda (STUN) solo les dice su
 * dirección de internet; se la intercambian por la señal de la llamada (cifrada como siempre) y abren un canal de datos
 * directo entre ellos. Por ese canal van los MISMOS paquetes de siempre (voz, vídeo, estado), cifrados con la clave de la
 * llamada: el canal no ve nada. Voz y vídeo con calidad de Wi-Fi, sin servidor nuestro.
 * Si la red no deja la conexión directa (algunas redes de empresa/datos móviles), no pasa nada: sigue por los relés (voz e
 * imágenes pequeñas, 3055/3056).
 * Privacidad: con la conexión directa el otro puede ver tu dirección de internet (IP), como en WhatsApp. Quien no lo quiera
 * activa «Usar Tor siempre» en Ajustes (state.tor === true): entonces no hay conexión directa.
 * F-76b (dueño 22-12): si la directa no abrió, el intento siguiente (oferta con ps:1) lleva además un SERVIDOR DE PASO (TURN) con
 * credenciales de 1 h que cada teléfono pide para sí (opts.turn); reenvía paquetes ya cifrados con la clave de la llamada. Se piden una vez
 * por llamada y se devuelven al colgar (end). Sin ellas (tope, sin red, contacto con versión vieja: solo pone las suyas quien llama), como antes.
 *
 * Señal: op 'rtc' de la llamada, { t: 'offer'|'answer', sdp, a } (a = id del intento). Sin tr: sin candidatos sueltos, se espera a
 * reunirlos (≤ GATHER_MS). P2·F2 (trickle ICE negociado): si el otro anunció tr (opts.trickle(nx), viene en su 'ring') la oferta lleva
 * tr:1; si la contesta con tr:1, offer/answer salen al momento y cada candidato va en { t:'cand', a, c:{candidate,sdpMid,sdpMLineIndex}|null }.
 * Los candidatos de otro intento se tiran y se cuentan (stats.candDropped); los que llegan antes de la remoteDescription del MISMO
 * intento se encolan y se aplican después; con «Usar Tor siempre» no sale ni entra ninguno; ≤600 caracteres, «candidate:», ≤40 por intento.
 */
import { mismaRed } from './directa_wifi.js'; // F-210
import { redNota } from '../core/diag/uso_red.js'; // F-191 (b)

var STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
var GATHER_MS = 4000;     // como mucho esto juntando direcciones antes de mandar la oferta/respuesta
var OPEN_MS = 20000;      // si el canal no abre en esto, la red no deja la conexión directa: sigue por los relés
var DISC_MS = 4000;       // 3300: «disconnected» que no vuelve en esto = cortada (sin esperar el «failed» de ~30 s)
var CAND_MAX_LEN = 600;   // P2·F2: un candidato más largo se tira
var CAND_MAX_N = 40;      // P2·F2: candidatos por intento (los que pasen se tiran)
var REINT_MS = 2000, REINT_MAX = 5; // F-76: repetir una señal que no salió (relés en pausa) mientras el intento siga vivo
var PASO_ESPERA_MS = 8000, PASO_NO_MS = 300000; // F-76b: lo que se espera a las credenciales; tras un «no», cuánto se tarda en volver a pedirlas
var MAX_BUFFER = 1000000; // el canal va lleno: se descarta (tiempo real: mejor perder un paquete que acumular retraso)

function _rid() { var s = ''; for (var i = 0; i < 4; i++) s += Math.floor(Math.random() * 65536).toString(36); return s; } // id de intento
// F-76: qué direcciones hay (tipo y v4/v6; nunca la IP): una vez cada una, de los candidatos sueltos y de las líneas del SDP
function _anota(p, lado, txt) {
  var s = p[lado] || (p[lado] = new Map());
  String(txt || '').split(/\r?\n/).forEach(function(l) {
    var m = /^(?:a=)?candidate:\S+ \d+ (\S+) \d+ (\S+) (\d+) typ (\w+)/i.exec(l.trim());
    if (m && s.size < 80) s.set(m[1] + m[2] + m[3] + m[4], m[4] + ' ' + (/\.local$/i.test(m[2]) ? 'oculta' : m[2].indexOf(':') >= 0 ? 'v6' : 'v4') + (/^tcp$/i.test(m[1]) ? ' tcp' : ''));
  });
}
function _cuenta(s) { var n = {}; (s || new Map()).forEach(function(k) { n[k] = (n[k] || 0) + 1; }); return Object.keys(n).sort().map(function(k) { return k + ' ×' + n[k]; }).join(', ') || 'ninguna'; }
// F-191 (b): los paquetes de la llamada directa, desde la última vez que se miró
function _cuentaRed(p, r) {
  var q = (r.packetsSent || 0) + (r.packetsReceived || 0), b = (r.bytesSent || 0) + (r.bytesReceived || 0), t = p._red || (p._red = {}), a = t[r.id] || { q: 0, b: 0 };
  if (q > a.q) redNota('llamada', true, q - a.q, Math.max(0, b - a.b));
  t[r.id] = { q: q, b: b }; // por par: puede haber dos elegidos a la vez
}
function _RTC() { return (typeof window !== 'undefined' && window.RTCPeerConnection) || null; }

export class CallP2P {
  // opts: { signal(nx, o), onMessage(nx, str), onBin(nx, buffer), onOpen(nx), onDown(nx, why, was, paso), privacy(), trickle(nx), turn: { pide(), fin(u) } }
  constructor(opts) { this.opts = opts || {}; this.peers = new Map(); this.antes = new Map(); // antes (F-76): candidatos que llegaron antes que su oferta, por contacto
     this.falla = new Set(); this.espera = new Map(); this.creds = new Map(); // F-76b: contactos cuya directa no abrió · pidiendo credenciales · las de esta llamada
     this.stats = { opened: 0, failed: 0, candSent: 0, candApplied: 0, candDropped: 0 }; }

  // ¿Se puede intentar? (WebView con WebRTC y sin «Usar Tor siempre»)
  enabled() { return !!_RTC() && !(typeof this.opts.privacy === 'function' && this.opts.privacy()); }
  ready(nx) { var p = this.peers.get(nx); return !!(p && p.open && p.dc && p.dc.readyState === 'open'); }
  misma(nx) { var p = this.peers.get(nx); return !!(p && p.misma && this.ready(nx)); } // F-210: ¿va por dentro del mismo Wi-Fi? (comprobado)
  bin(nx) { var p = this.peers.get(nx); return !!(p && p.bin); } // F-141: el otro entiende los paquetes en binario
  trying(nx) { var p = this.peers.get(nx); return this.espera.has(nx) || !!(p && !p.open); }
  // E1 cambio de caminos (CAMBIO_CAMINOS_PLAN §1): ida y vuelta del par de candidatos en uso (ms), o null. Para el rango «p2p».
  rtt(nx) {
    var p = this.peers.get(nx);
    if (!p || !p.open || !p.pc || typeof p.pc.getStats !== 'function') return Promise.resolve(null);
    return p.pc.getStats().then(function(st) {
      var ms = null, va = mismaRed(st);
      if (va !== p.misma) { p.misma = va; console.log('[P2P] La conexión directa con ' + nx + (va ? ' va por dentro del mismo Wi-Fi' : ' sale a internet')); } // i18n-ok: registro
      st.forEach(function(r) { if (r && r.type === 'candidate-pair' && (r.nominated || r.selected) && r.state === 'succeeded' && typeof r.currentRoundTripTime === 'number') { ms = Math.round(r.currentRoundTripTime * 1000); _cuentaRed(p, r); } });
      return ms;
    }).catch(function() { return null; });
  }

  // El que llama abre: canal + oferta
  start(nx) {
    if (!this.enabled() || this.peers.has(nx) || this.espera.has(nx)) return false;
    if (!this.falla.has(nx)) return this._ofrece(nx, null);
    var self = this;
    this._conPaso(nx, function(cr) {
      if (cr) { self._ofrece(nx, cr); return; }
      self.falla.delete(nx);
      if (typeof self.opts.onDown === 'function') self.opts.onDown(nx, 'sin servidor de paso', false, false); // i18n-ok: diagnóstico
    });
    return true;
  }
  _hayPaso(nx) { var e = this.creds.get(nx), t = this.opts.turn; return !!t && !(typeof t.hay === 'function' && !t.hay(nx)) && !(e && e.no > Date.now()); }
  // F-76b: credenciales del servidor de paso para esta llamada: { u, exp, iceServers } o null (nunca falla)
  _cred(nx) {
    if (!this._hayPaso(nx)) return Promise.resolve(null);
    var e = this.creds.get(nx);
    if (e && !e.no && !(e.exp && e.exp - 60000 < Date.now())) return e.p;
    var n = {}, turn = this.opts.turn; this.creds.set(nx, n);
    n.p = Promise.resolve().then(function() { return turn.pide(); }).catch(function() { return null; }).then(function(cr) {
      if (cr) n.exp = cr.exp; else { n.no = Date.now() + PASO_NO_MS; console.log('[P2P] Sin servidor de paso por ahora: sigue como siempre'); } // i18n-ok: diagnóstico
      return cr || null;
    });
    return n.p;
  }
  // Las pide y sigue con fn(cr|null), salvo que mientras tanto se cierre, llegue otra oferta o se active «Usar Tor siempre»
  _conPaso(nx, fn) {
    var self = this, tk = {}; this.espera.set(nx, tk);
    Promise.race([this._cred(nx), new Promise(function(ok) { setTimeout(function() { ok(null); }, PASO_ESPERA_MS); })]).then(function(cr) {
      if (self.espera.get(nx) !== tk) return;
      self.espera.delete(nx);
      if (self.enabled()) fn(cr);
    });
  }
  // Fin de la llamada: se cierra y se devuelven las credenciales (también las que aún vienen de camino)
  end(nx) {
    var e = this.creds.get(nx), turn = this.opts.turn;
    this.creds.delete(nx); this.close(nx);
    if (e && turn) e.p.then(function(cr) { if (cr) turn.fin(cr.u); });
  }
  _ofrece(nx, cr) {
    var self = this, p = this._make(nx, 'offer', cr);
    if (!p) return false;
    // P2·F2: trickle solo si el otro anunció tr en su ring
    p.a = _rid(); p.tr = typeof this.opts.trickle === 'function' && !!this.opts.trickle(nx);
    try { p.dc = p.pc.createDataChannel('nexo', { ordered: false, maxRetransmits: 0 }); } catch (e) { this._fail(nx, p, 'canal: ' + (e && e.message)); return false; }
    this._wire(nx, p, p.dc);
    console.log('[P2P] Busco conexión directa por internet con ' + nx + (cr ? ' (con servidor de paso)' : ''));
    p.pc.createOffer().then(function(o) { return p.pc.setLocalDescription(o); }).then(function() { return p.tr ? null : self._gathered(p); }).then(function() {
      if (self.peers.get(nx) !== p) return;
      self._sendSdp(nx, p, 'offer');
    }).catch(function(e) { self._fail(nx, p, 'oferta: ' + (e && e.message)); });
    return true;
  }

  // Señal 'rtc' del otro
  onSignal(nx, o) {
    var self = this;
    if (o && o.t === 'cand') { this._onCand(nx, o); return; } // (los candidatos no traen sdp)
    if (!o || typeof o.sdp !== 'string' || o.sdp.length > 20000) return;
    if (o.t === 'offer') {
      if (!this.enabled()) { console.log('[P2P] ' + nx + ' propone conexión directa; aquí está «Usar Tor siempre»: sigue por los relés'); return; }
      this.close(nx);
      if (o.ps === 1 && this._hayPaso(nx)) this._conPaso(nx, function(cr) { self._contesta(nx, o, cr); });
      else this._contesta(nx, o, null);
    } else if (o.t === 'answer') {
      var q = this.peers.get(nx);
      if (!q || q.role !== 'offer' || q.answered) return;
      if (typeof o.a === 'string' && o.a !== q.a) return; // respuesta de un intento anterior
      q.answered = true; q.bin = o.b === 1; _anota(q, 'suyas', o.sdp);
      if (o.tr !== 1) { q.tr = false; q.outq = []; } // el otro no habla trickle: se queda lo de siempre (sin candidatos sueltos)
      q.pc.setRemoteDescription({ type: 'answer', sdp: o.sdp }).then(function() { return self._remoteSet(nx, q); }).catch(function(e) { self._fail(nx, q, 'respuesta del otro: ' + (e && e.message)); });
    }
  }

  // Contestar su oferta (cr: con mi servidor de paso)
  _contesta(nx, o, cr) {
    var self = this, p = this._make(nx, 'answer', cr);
    if (!p) return;
    p.bin = o.b === 1; _anota(p, 'suyas', o.sdp);
    var antes = (this.antes.get(nx) || new Map()).get(o.a); this.antes.delete(nx);
    p.tr = o.tr === 1 && typeof o.a === 'string' && o.a.length >= 1 && o.a.length <= 32; p.a = typeof o.a === 'string' && o.a.length <= 32 ? o.a : ''; // solo trickle si el otro lo pide (y trae intento)
    if (antes && p.tr) for (var i = 0; i < antes.length; i++) { this.stats.candDropped--; this._onCand(nx, { a: p.a, c: antes[i] }); }
    p.pc.ondatachannel = function(ev) { if (self.peers.get(nx) !== p) return; p.dc = ev.channel; self._wire(nx, p, p.dc); };
    p.pc.setRemoteDescription({ type: 'offer', sdp: o.sdp }).then(function() { return self._remoteSet(nx, p); }).then(function() { return p.pc.createAnswer(); })
      .then(function(a) { return p.pc.setLocalDescription(a); }).then(function() { return p.tr ? null : self._gathered(p); })
      .then(function() { if (self.peers.get(nx) === p) self._sendSdp(nx, p, 'answer'); })
      .catch(function(e) { self._fail(nx, p, 'respuesta: ' + (e && e.message)); });
  }

  _make(nx, role, cr) {
    var R = _RTC();
    if (!R) return null;
    var pc;
    try { pc = new R({ iceServers: cr ? STUN.concat(cr.iceServers) : STUN }); } catch (e) { console.warn('[P2P] No se pudo preparar la conexión directa: ' + (e && e.message)); return null; }
    var self = this, p = { pc: pc, dc: null, open: false, role: role, paso: !!cr, t0: Date.now() };
    this.peers.set(nx, p);
    pc.onicecandidate = function(ev) { if (self.peers.get(nx) === p && p.tr) self._candOut(nx, p, ev && ev.candidate); };
    p.timer = setTimeout(function() { if (!p.open) self._fail(nx, p, 'no conectó en ' + Math.round(OPEN_MS / 1000) + ' s (la red no deja la conexión directa)'); }, OPEN_MS); // i18n-ok: diagnóstico
    pc.onconnectionstatechange = function() {
      var s = pc.connectionState;
      if (self.peers.get(nx) !== p) return;
      if (s === 'failed' || s === 'closed') { self._fail(nx, p, 'conexión ' + s); return; }
      // 3300 (tanda 2, punto 18; diagnóstico S24 19-11 21:48: ~25 s sin imagen tras un cambio de red del otro): «disconnected» llega en
      // segundos, pero Chromium solo da «failed» a los ~25–30 s, y mientras tanto la voz y el vídeo se iban por un camino muerto. Si no
      // vuelve en DISC_MS se da por cortada: la voz sigue por los relés y la directa se rehace por la red nueva.
      if (s === 'disconnected' && p.open && !p.discT) p.discT = setTimeout(function() { p.discT = null; if (self.peers.get(nx) === p && pc.connectionState === 'disconnected') self._fail(nx, p, 'desconectada ' + Math.round(DISC_MS / 1000) + ' s (la red cambió)'); }, DISC_MS); // i18n-ok: diagnóstico
      if (s === 'connected' && p.discT) { clearTimeout(p.discT); p.discT = null; }
    };
    return p;
  }

  // P2·F2: oferta/respuesta a la señal (con el id del intento y, en trickle, tr:1) y, tras ella, los candidatos que ya había
  _sendSdp(nx, p, t) {
    var o = { t: t, sdp: p.pc.localDescription.sdp };
    if (p.a) o.a = p.a;
    if (p.tr) o.tr = 1;
    o.b = 1; // F-141: entiendo los paquetes en binario (vf_bin.js)
    if (p.paso && t === 'offer') o.ps = 1; // F-76b: que el otro ponga también su servidor de paso
    _anota(p, 'mias', o.sdp);
    this._sig(nx, p, o);
    var q = p.outq || []; p.outq = null; p.sent = true;
    for (var i = 0; i < q.length; i++) this._candSend(nx, p, q[i]);
  }
  // Candidato propio (ev.candidate; null = fin): con «Usar Tor siempre» no sale ninguno; antes de la oferta/respuesta se guarda
  _candOut(nx, p, cand) {
    if (!this.enabled()) return;
    var c = null;
    if (cand) {
      c = { candidate: String(cand.candidate || ''), sdpMid: cand.sdpMid == null ? null : String(cand.sdpMid), sdpMLineIndex: typeof cand.sdpMLineIndex === 'number' ? cand.sdpMLineIndex : null };
      if (!c.candidate || c.candidate.length > CAND_MAX_LEN) return;
    }
    if (!p.sent) { (p.outq = p.outq || []).push(c); return; }
    this._candSend(nx, p, c);
  }
  _candSend(nx, p, c) {
    if (!this.enabled() || this.peers.get(nx) !== p || (c && (p.nOut = (p.nOut || 0) + 1) > CAND_MAX_N)) return;
    this.stats.candSent++; if (c) _anota(p, 'mias', c.candidate);
    this._sig(nx, p, { t: 'cand', a: p.a, c: c });
  }
  // F-76 (dueño 22-12: videollamada sin directa): una oferta, respuesta o candidato que no salió se perdía y el intento entero moría. signal
  // resuelve false si no salió: se repite la MISMA (rep.mid: mismo id, el otro la cuenta una vez) mientras el intento siga sin abrir.
  _sig(nx, p, o) {
    var self = this, rep = {}, n = 0, st = this.stats;
    var vivo = function() { return self.peers.get(nx) === p && !p.open && self.enabled(); };
    var va = function() {
      Promise.resolve(self.opts.signal(nx, o, rep)).then(function(r) {
        if (r !== false || !vivo()) return;
        if (++n > REINT_MAX) { st.sigLost = (st.sigLost || 0) + 1; return; }
        st.sigRetry = (st.sigRetry || 0) + 1;
        setTimeout(function() { if (vivo()) va(); }, (typeof window !== 'undefined' && window.NEXO_P2P_REINT_MS) || REINT_MS);
      }).catch(function() {});
    };
    va();
  }
  // Ya hay remoteDescription de este intento: se aplican los candidatos que llegaron antes
  _remoteSet(nx, p) {
    if (this.peers.get(nx) !== p) return;
    p.remote = true;
    var q = p.inq || []; p.inq = null;
    for (var i = 0; i < q.length; i++) this._candApply(p, q[i]);
  }
  _candApply(p, c) {
    var self = this;
    try { p.pc.addIceCandidate(c).then(function() { self.stats.candApplied++; }, function() {}); } catch (e) {}
  }
  // Candidato del otro: solo de ESTE intento, con trickle y sin Tor; formato y tope; nunca antes de la remoteDescription
  _onCand(nx, o) {
    var p = this.peers.get(nx), c = o.c, suyo = !!p && p.tr && o.a === p.a;
    var ok = this.enabled() && typeof o.a === 'string' && (c === null || (c && typeof c === 'object' && typeof c.candidate === 'string' &&
      c.candidate.length <= CAND_MAX_LEN && c.candidate.indexOf('candidate:') === 0 && (c.sdpMid == null || (typeof c.sdpMid === 'string' && c.sdpMid.length <= 64)) &&
      (c.sdpMLineIndex == null || (typeof c.sdpMLineIndex === 'number' && c.sdpMLineIndex >= 0 && c.sdpMLineIndex < 16))));
    if (ok && !suyo) { // F-76: aún sin su oferta (repetida, o el relé los desordenó): se guardan, de los 3 últimos intentos, y se aplican con ella
      if (c && o.a.length >= 1 && o.a.length <= 32) {
        var m = this.antes.get(nx) || new Map(); this.antes.set(nx, m);
        var q0 = m.get(o.a) || []; m.set(o.a, q0); if (q0.length < CAND_MAX_N) q0.push(c);
        if (m.size > 3) m.delete(m.keys().next().value);
      }
      ok = false;
    }
    if (ok && c && (p.nIn = (p.nIn || 0) + 1) > CAND_MAX_N) ok = false; // (el fin no cuenta)
    if (!ok) { this.stats.candDropped++; return; }
    if (c) _anota(p, 'suyas', c.candidate);
    if (c === null) return; // fin de candidatos del otro: nada que aplicar
    var cand = { candidate: c.candidate, sdpMid: c.sdpMid == null ? null : c.sdpMid, sdpMLineIndex: c.sdpMLineIndex == null ? null : c.sdpMLineIndex };
    if (p.remote) this._candApply(p, cand); else (p.inq = p.inq || []).push(cand);
  }

  // Esperar a tener las direcciones (sin mandarlas sueltas): como mucho GATHER_MS
  _gathered(p) {
    var pc = p.pc;
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise(function(res) {
      var done = false, fin = function() { if (!done) { done = true; res(); } };
      pc.onicegatheringstatechange = function() { if (pc.iceGatheringState === 'complete') fin(); };
      pc.onicecandidate = function(ev) { if (!ev || !ev.candidate) fin(); };
      setTimeout(fin, GATHER_MS);
    });
  }

  _wire(nx, p, dc) {
    var self = this;
    dc.onopen = function() {
      if (self.peers.get(nx) !== p || p.open) return;
      p.open = true; clearTimeout(p.timer); self.stats.opened++;
      console.log('[P2P] Conexión ' + (p.paso ? 'por internet (con servidor de paso)' : 'DIRECTA por internet') + ' con ' + nx + ' en ' + ((Date.now() - p.t0) / 1000).toFixed(1) + ' s: voz y vídeo ' + (p.paso ? 'por ella' : 'directos'));
      self._diag(nx, p); self.rtt(nx); // F-210: por dónde va, ya
      if (typeof self.opts.onOpen === 'function') self.opts.onOpen(nx);
    };
    dc.onclose = function() { if (self.peers.get(nx) === p) self._fail(nx, p, 'se cerró'); };
    try { dc.binaryType = 'arraybuffer'; } catch (e) {}
    dc.onmessage = function(ev) {
      var d = ev.data;
      if (typeof d === 'string') { if (d.length < 400000) self.opts.onMessage(nx, d); return; }
      if (d && d.byteLength > 0 && d.byteLength < 300000 && typeof self.opts.onBin === 'function') self.opts.onBin(nx, d); // F-141
    };
  }

  // str: texto o, si bin(nx), un Uint8Array. Devuelve false si no hay por dónde, 'lleno' si se descartó (tiempo real) y true si salió
  send(nx, str) {
    var p = this.peers.get(nx);
    if (!p || !p.open || !p.dc || p.dc.readyState !== 'open') return false;
    try { if (p.dc.bufferedAmount > MAX_BUFFER) return 'lleno'; p.dc.send(str); return true; } catch (e) { return false; }
  }

  // F-76: para saber por qué no abre (falta de la señal o red que no la deja): direcciones de cada lado y señales perdidas
  _diag(nx, p) {
    var st = this.stats;
    console.log('[P2P] Direcciones con ' + nx + ' (' + (p.role === 'offer' ? (p.answered ? 'contestó la oferta' : 'la oferta sin respuesta') : 'contesté su oferta') + ') mías: ' + _cuenta(p.mias) + ' · suyas: ' + _cuenta(p.suyas) + ' · señales repetidas ' + (st.sigRetry || 0) + ', perdidas ' + (st.sigLost || 0)); // i18n-ok: diagnóstico
  }

  _fail(nx, p, why) {
    if (this.peers.get(nx) !== p) return;
    var was = p.open;
    this.stats.failed++;
    console.warn('[P2P] ' + (was ? 'Se cortó la conexión directa' : 'Sin conexión directa') + ' con ' + nx + ': ' + why + ' → sigue por los relés');
    if (!was) this._diag(nx, p);
    this.close(nx);
    // F-76b: la directa no abrió → el siguiente intento, con servidor de paso; si iba por él y se cortó, otra vez con él
    if (was ? p.paso : !p.paso && this._hayPaso(nx)) this.falla.add(nx);
    if (typeof this.opts.onDown === 'function') this.opts.onDown(nx, why, was, !was && this.falla.has(nx));
  }

  close(nx) {
    this.falla.delete(nx); this.espera.delete(nx); // la próxima vez, primero directa
    var p = this.peers.get(nx);
    if (!p) return;
    this.peers.delete(nx); clearTimeout(p.timer); clearTimeout(p.discT);
    try { if (p.dc) p.dc.close(); } catch (e) {}
    try { p.pc.close(); } catch (e) {}
  }
}

export function createCallP2P(opts) { return new CallP2P(opts); }
