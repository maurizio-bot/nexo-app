/**
 * group_call.js v1.0 (build 2839+, pedido del dueño: «llamadas y videollamadas en grupo»). FASE 1 = AUDIO (malla).
 *
 * Sin servidor: cada participante mantiene un TRAMO (leg) con cada OTRO participante. Manda su voz a cada uno y mezcla
 * localmente lo que recibe (la mezcla es casi gratis: en Web Audio cada tramo decodificado suma al mismo destino). Grupo
 * chico (≤ GMAX_AUDIO) porque la malla crece como N²; salas grandes exigirían un servidor (rompe el modelo P2P).
 *
 * Reusa el transporte 1-a-1: por tramo, solo enlace DIRECTO (Wi-Fi/Bluetooth, como calls.js; nada de Jump/internet: el
 * retraso no sirve para hablar) y los paquetes de voz van como control `{type:'vf', c:<id del tramo>, s, d}` (los enruta
 * ble_messages.js a onFrame). No toca calls.js (las llamadas 1-a-1 siguen igual).
 *
 * Señalización de grupo (cifrada E2E como cualquier mensaje; silenciosa salvo la invitación):
 *   { type:'nexo_gcall', op, gid, from, to, roster:[nx…], k(clave de grupo, en offer/invite), co(codecs), v, ts }
 *   op: 'invite' (te invito al grupo), 'offer'/'accept' (abrir el tramo de un par), 'leave' (me voy), 'end' (fin).
 * Clave de grupo ÚNICA (la crea quien inicia, viaja cifrada en invite/offer); el AAD de cada paquete incluye el emisor,
 * así una voz de B→A no se puede replicar como si fuera de C. Por par, el NEXO ID MENOR manda el 'offer' (el otro acepta),
 * para no duplicar el tramo (misma idea que el «cruce» de calls.js).
 *
 * Esta capa es agnóstica de los medios: `mediaHub` (se inyecta; call_group_media.js en la build de medios) captura el
 * micrófono UNA vez y entrega un decodificador/mezclador por tramo. Aquí va la señalización, los tramos y el enrutado.
 */

import { t } from './i18n.js';
import { ocultoMudo, ocultosListos } from './chats_ocultos.js'; // D-11
import { installBridge, GB_TICK_MS } from './gcall_bridge.js';
import { installMark, gmWin } from './gcall_mark.js'; // etapa 2: marca por emisor (el puente no puede falsificar voz) // puente de llamada v2 (docs/PUENTE_LLAMADA.md)
import { createCallP2P } from './call_p2p.js'; // F12: conexión directa por internet (WebRTC) por tramo
import { miraTamano } from './call_chico.js'; // F-141: decirle a cada uno si lo veo en miniatura
import { vfPack, vfUnpack, gastoSuma, gastoCamino, gastoTexto } from './vf_bin.js'; // F-141: paquetes en binario por la directa y cuenta de lo gastado
import { imagenGuarda, imagenLlega, imagenOtraVez, imagenDeCero } from './gcall_imagen.js'; // F-235
import { crearVozBt } from './voz_bt.js'; // la voz por un Bluetooth que no da para tanto
import { callPowerStart, callPowerTick, callPowerEnd } from './call_power.js'; // COLA 7: batería y temperatura también en la llamada de grupo

var GMAX_AUDIO = 5;          // tope de participantes en audio (malla N²; ≤5 es cómodo)
var GRING_MS = 45000;        // invitación sin contestar
var GWEAK_MS = 4000;         // #130 (dueño 31-10): un tramo sin voz > esto → «Reconectando…» (como la 1-a-1), sin cerrarlo
var GSILENCE_MS = 15000;     // un tramo sin recibir nada en 15 s → se cierra (los demás siguen); como el corte 1-a-1
var GUPGRADE_MS = 20000;     // #221: la invitación de «Agregar» llega como mucho 20 s después de colgar la 1-a-1 (si no, suena)
var GMISS_MS = 30000;        // #dueño 31-10: una invitación entrante sin contestar en 30 s → perdida («llamada perdida de grupo»)
var REKEY_GRACE_MS = 4000, REKEY_PEND_MS = 60000, REKEY_RETRY_MS = 3000, REKEY_TRIES = 15, REKEY_RESP_MS = 5000; // S6 R-6 (c): margen de la llave común anterior; quien no confirma sigue con ella ≤ 60 s
var GINVITE_MAX_AGE = 60000; // #dueño 31-10: una invitación más vieja que esto (re-entrega del buzón tras colgar/reabrir) se ignora: no re-suena
var GDEAD_MS = 180000;
var GP2P_RATE_MAX = 400;     // F12 (APR c2): paquetes 'vf' por segundo y por (tramo, camino); el exceso se descarta SIN descifrar (voz ~50/s + vídeo ~60/s + estado: cabe holgado)
var GP2P_STABLE_MS = 30000; // F12: una directa que duró menos que esto no borra su cuenta de fallos
var GP2P_RETRY_MS = [15000, 30000, 60000], GP2P_QUICK_MS = 5000; // F12: espera para volver a probar la conexión directa de un tramo (≤ 1 intento por minuto al final)
var GPARK_MS = 5000;         // 3216 (unir llamadas): el «abrir tramo» que llega antes que mi invitación espera esto (luego, «me voy»)
// Dueño 13-11, compartir pantalla parte 2 (llamada de GRUPO): como la 1-a-1 (lado largo 960, ≤ 5 imágenes por segundo). El
// estado («comparto la pantalla») va a cada tramo como paquete cifrado 'c' al empezar/terminar y cada 5 s mientras dure (así
// lo sabe también el que entra tarde); las versiones anteriores lo ignoran.
var GSCREEN_LONG = 960, GSCREEN_FPS = 5, GSTATE_EVERY_MS = 5000, GSTATE_TAIL_MS = 10000;
// Cola 13-12 (llamada de 3: «B y C no se oyen»): el tramo B↔C puede no abrirse nunca (no son contactos: la señal entre ellos falla
// callada) o perder su enlace directo. Cada uno dice a sus tramos, en el estado 'c' cada GHEAR_EVERY_MS, a quién OYE directo ('h');
// si A oye a B y a C pero C no oye a B, A le reenvía a C la voz de B tal cual (sin decodificar, cifrada con la llave de la llamada,
// tipo 'r' con el origen y su número) y al revés: A hace de PUENTE solo, como call_bridge.js, y los tres lo ven en pantalla. El que
// oye directo al origen descarta lo reenviado (sin eco ni doble); lo reenviado no se vuelve a reenviar. Versiones viejas: ni 'h' ni 'r'.
var GHEAR_EVERY_MS = 2000, GHEAR_FRESH_MS = 7000;
// 3155: la videollamada de grupo también pasa a la miniatura del sistema (PiP) al irse de la app (como la 1-a-1)
function _pipGC(on) { var p = _plugGC(); if (p && typeof p.setPipActive === 'function') { try { p.setPipActive({ on: !!on }); } catch (e) {} } }
function _plugGC() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _gmax() { return (typeof window !== 'undefined' && window.NEXO_GCALL_MAX) || GMAX_AUDIO; } // (la simulación prueba hasta 9)
export function gcallMax() { return _gmax(); } // 3216: «Unir» (call_merge.js) mira el tope antes de tocar ninguna llamada
function _emit(name, detail) { try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} }
function _hex(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }

// P2·S2 #2 (CONF c2): ¿es un sobre de llamada de grupo (JSON con type nexo_gcall), válido o no? Las entradas descartan el que no sea
// señal (op/gid desconocido, versión nueva, sin cifrar, dentro de un grupo): nunca se guarda, se muestra ni se responde
export function isGroupCallEnvelope(content) {
  if (typeof content !== 'string' || content.indexOf('"nexo_gcall"') < 0) return false;
  try { var o = JSON.parse(content); return !!o && typeof o === 'object' && o.type === 'nexo_gcall'; } catch (e) { return false; }
}

export function parseGroupCallSignal(content) {
  if (typeof content !== 'string' || content.indexOf('"nexo_gcall"') < 0) return null;
  try {
    var o = JSON.parse(content);
    if (!o || o.type !== 'nexo_gcall' || typeof o.gid !== 'string' || !/^[a-z0-9]{6,40}$/.test(o.gid)) return null;
    // S6 r3: rekey/rekeyok también son señal (antes se descartaban aquí y la llave nueva nunca llegaba). (3152: «en espera» de #222 —hold/unhold— no pasaba de aquí: llegaba como un mensaje más del chat y el otro nunca lo sabía)
    // P2·S2 #2: 'rtc' (voz por relé/internet, :499 → :737) también: antes caía al chat con SDP e IPs
    if (!/^(invite|offer|accept|leave|end|hold|unhold|rekey|rekeyok|rtc)$/.test(o.op || '')) return null;
    return o;
  } catch (e) { return null; }
}

export class GroupCall {
  constructor(ble, mediaHubFactory) {
    this.ble = ble;
    this.mediaHubFactory = mediaHubFactory; // (opts) => hub de medios (micrófono compartido + mezcla); se inyecta
    this.gc = null;                         // { gid, dir, state, key, cryptoKey, video, legs:Map<nx,leg>, roster:Set, startedAt }
    this._dead = new Map();
    this._invTs = new Map(); // #224: hora (del que invita) de la última invitación que sonó, por llamada
  }

  _markDead(gid) { var now = Date.now(), d = this._dead; d.set(gid, now); d.forEach(function(t, k) { if (now - t > GDEAD_MS) d.delete(k); }); }
  _nidSelf() { var b = this.ble; return _nid(b && (b.localNexoId || (b.getLocalNexoId && b.getLocalNexoId()))); }
  state() {
    var g = this.gc; if (!g) return null;
    var now = Date.now(), fresh = this._relayFresh();
    // noroute = «Sin ruta con X» (v2) · unv = lo oigo por puente sin poder verificar su marca (etapa 2) · oldvia = solo hay puentes viejos
    // (nombra al puente que debe actualizar, 08:42) · nomark = tengo su llave y llega sin su marca: no se oye (CAMBIOS 07:10)
    var legs = []; g.legs.forEach(function(l, nx) { legs.push({ nx: nx, state: (l.noRoute && l.state !== 'active' && l.state !== 'gone' && g.roster.has(nx)) ? 'noroute' : l.state, talking: !!l.talking, reconnecting: !!l.reconnecting, peerScreen: !!l.peerScreen, peerHeld: !!l.peerHeld, peerFront: l.peerFront !== false, peerCam: l.peerCam !== false, unv: !!l.unverified, nomark: !!l.nomark, oldvia: l.oldVia || '',
      via: (l.state !== 'active' && l.relayAt && now - l.relayAt < fresh) ? (l.via || '') : '' }); }); // cola 13-12: lo oigo a través de «via»
    var bridging = []; if (g.relaying) Object.keys(g.relaying).forEach(function(k) { var kk = k.split('>'); if (now - g.relaying[k] < fresh && g.roster.has(kk[0]) && g.roster.has(kk[1])) bridging.push(kk); });
    return { gid: g.gid, dir: g.dir, state: g.state, video: !!g.video, cameraOn: !!g.cameraOn, muted: !!g.muted, screen: !!g.screen, held: !!g.held, host: g.host || '', legs: legs, members: Array.from(g.roster), chatId: g.chatId || '', cg: g.cg || g.chatId || '',
      adopt: g.adopt ? g.adopt.nx : '', since: (g.adopt && g.adopt.since) || g.startedAt || 0, front: !(g.hub && g.hub.facing) || g.hub.facing() === 'user', // #224
      bridging: bridging, // cola 13-12: [origen, destino] que se oyen a través de mí
      up: !!g.up }; // 3216: entré desde una llamada 1-a-1 EN CURSO con el que invita (los que llegan después «se unen» a ella)
  }
  _set(o) { if (!this.gc) return; if (o) Object.assign(this.gc, o); _emit('nexo:gcall', this.state()); }
  _weak() { return (typeof window !== 'undefined' && window.NEXO_GCALL_WEAK_MS) || GWEAK_MS; }
  _relayFresh() { return Math.max(this._weak() * 2, 3000); }
  // Cola 13-12: a quién oigo DIRECTO ahora (tramo activo con algo recibido hace poco)
  _hears() {
    var g = this.gc, now = Date.now(), weak = this._weak(), out = [];
    // (un tramo recién activo aún sin nada recibido cuenta como oído un rato: si no, el puente arrancaría de más al empezar)
    if (g) g.legs.forEach(function(l, nx) { if (l.state !== 'active') return; if (!l.lastRx) l._actAt = l._actAt || now; if (l.lastRx ? now - l.lastRx < weak : now - l._actAt < weak) out.push(nx); });
    return out;
  }
  // Cola 13-12: la voz de un tramo (de «from») a los que me dijeron que NO lo oyen directo. Tal cual (ya codificada), tipo 'r'.
  _relay(from, pt, seq) {
    var self = this, g = self.gc; if (!g || g.held || !g.roster.has(from.nx)) return;
    var now = Date.now(), out = null;
    g.legs.forEach(function(y) {
      if (y === from || y.state !== 'active' || !self._bridgeWants(from, y, now)) return; // v2: solo a quien me lo pidió (o, versión vieja, no lo oye)
      if (!out) {
        var id = new TextEncoder().encode(from.nx), body = new Uint8Array(pt);
        out = new Uint8Array(1 + id.length + 4 + body.length);
        out[0] = id.length; out.set(id, 1); new DataView(out.buffer).setUint32(1 + id.length, (seq >>> 0)); out.set(body, 5 + id.length);
      }
      if (y.peerMark) self._sendTo(y, self._markPlain(out), 's'); else self._sendTo(y, out, 'r'); // etapa 2: a los nuevos, 's' sin marca (origen de versión vieja)
      var k = from.nx + '>' + y.nx; g.relaying = g.relaying || {};
      if (!g.relaying[k] || now - g.relaying[k] > self._relayFresh()) console.log('[GCALL] Puente: ' + from.nx + ' y ' + y.nx + ' no se oyen directo: les paso la voz');
      g.relaying[k] = now;
    });
  }
  // Cola 13-12: voz reenviada por «via» (un tramo mío) de alguien de la llamada que no oigo directo
  _onRelayed(via, pt) {
    var self = this, g = this.gc, h = this._relayHead(via, pt, 4); if (!h) return;
    if (via.peerMark) return; // etapa 2: un puente nuevo solo manda 's'
    // CAMBIOS 07:10 punto 1: 'r' no trae marca; si tengo la llave del origen, solo vale si EL ORIGEN me dijo (directo) que es versión sin marcas
    this._markKey(h.origin).then(function(k) {
      if (self.gc !== g) return;
      if (k && !(g.oldVer && g.oldVer[h.origin])) { // lo trae un puente viejo (sin marcas): la culpa es del PUENTE, no del origen
        var oo = self._leg(h.origin); if (oo.oldVia !== via.nx) { oo.oldVia = via.nx; self._set(null); } return;
      }
      if (!self._vWeakFrom(h.origin, via.nx)) { self._markNotSel(h.origin, via.nx); return; } // sin marca: solo mi puente o su reserva (10:38)
      var seq = new DataView(pt.buffer, pt.byteOffset + 1 + h.n, 4).getUint32(0);
      (g.bflow = g.bflow || {})[h.origin + '>' + via.nx] = Date.now(); // v2: el flujo de origin por via sigue vivo (voz o latido)
      g.relWin = g.relWin || {}; if (!gmWin(g.relWin, h.origin + '>' + via.nx, seq)) return; // S1 / P-2: ventana SRTP por (origen, puente)
      var ol = self._leg(h.origin); if (!ol.unverified) { ol.unverified = true; self._set(null); }
      self._relayedVoice(via, h.origin, seq, pt.subarray(5 + h.n));
    }).catch(function() {});
  }
  // Cabecera de lo reenviado: [n][origen]…; null si no es de alguien de la llamada o si lo oigo directo (sin eco ni doble)
  _relayHead(via, pt, rest) {
    var g = this.gc, me = this._nidSelf(); if (!g || pt.length < 2 + rest) return null;
    var n = pt[0]; if (pt.length < 1 + n + rest) return null;
    var origin = _nid(new TextDecoder().decode(pt.subarray(1, 1 + n)));
    if (!origin || origin === me || origin === via.nx || !g.roster.has(origin)) return null;
    var ol = g.legs.get(origin);
    if (ol && ol.state === 'active' && ol.lastRx && Date.now() - ol.lastRx < this._weak()) return null;
    return { n: n, origin: origin };
  }
  _relayedVoice(via, origin, seq, voice) {
    var g = this.gc; if (!g) return;
    var ol = this._leg(origin), now = Date.now();
    var was = ol.state, wasVia = ol.via;
    ol.relayAt = now; ol.via = via.nx;
    if (ol.state !== 'active') ol.state = 'relay';
    if (was !== ol.state || wasVia !== ol.via) { console.log('[GCALL] Oigo a ' + origin + ' a través de ' + via.nx); this._set(null); }
    if (voice.byteLength > 2 && g.hub && g.hub.play) g.hub.play(origin, new Uint8Array(voice), seq);
  }

  _importKey(hex) { return crypto.subtle.importKey('raw', _fromHexGC(hex), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }

  // ¿Hay enlace directo con un par? (reusa la lógica 1-a-1 de calls si está, si no un fallback mínimo)
  // F12: el orden de la voz de grupo es Wi-Fi > conexión directa por internet (WebRTC por tramo) > Bluetooth; por los relés nunca.
  _link(nx, preferBle) {
    var base = this._linkBase(nx, preferBle);
    var p = this._p2p, c1 = this.ble && this.ble.calls, porAw = !!(c1 && c1._porAware && c1._porAware(nx)); // F-38: el enlace Aware va detrás de la directa
    if (base && /^lan:/i.test(String(base)) && !porAw) return base;
    if (p && typeof p.ready === 'function' && p.ready(nx)) return 'p2p:' + nx;
    return base;
  }
  _linkBase(nx, preferBle) {
    var c = this.ble && this.ble.calls;
    if (c && typeof c._link === 'function') return c._link(nx, preferBle);
    var ble = this.ble;
    var bt = ble && typeof ble._bleReadyFor === 'function' ? ble._bleReadyFor(nx) : null;
    var q = ble && ble.lan && typeof ble.lan.quality === 'function' ? ble.lan.quality(nx) : null;
    if (q && q.up && ble.lan.canReach(nx) && !(preferBle && bt)) return 'lan:' + nx;
    return bt;
  }

  // Un tramo nuevo (par nx) dentro de la llamada de grupo. El id del tramo es DETERMINISTA por par (los dos lados
  // calculan el mismo: gid~<nx menor>-<nx mayor>) → el paquete `vf` que manda uno lo reconoce el otro (sin intercambiar
  // ids). La dirección la distingue el AAD (lleva el emisor), no el id.
  _leg(nx) {
    var g = this.gc; if (!g) return null;
    var l = g.legs.get(nx);
    if (!l) { var pair = [this._nidSelf(), nx].sort().join('-'); l = { nx: nx, state: 'new', id: g.gid + '~' + pair, sendSeq: 0, lastRx: 0, seen: null }; g.legs.set(nx, l); }
    return l;
  }

  // Iniciar una llamada de grupo con una lista de contactos (members: [nexoId]). video reservado para la Fase 2.
  // chatId (opcional): el id del chat de grupo desde el que se llama, para volver a él si la llamada se corta (#130 dueño).
  // #221 (dueño 15-11): opts.upgrade = { nx, id } cuando sale de «Agregar» en una llamada 1-a-1: a ese contacto la invitación le lleva
  // el id de la llamada que teníamos (up) y entra solo, sin volver a contestar (solo si de verdad estaba en esa llamada conmigo).
  // 3216 (dueño 17-11, «Unir»): opts.upgrade también puede ser una LISTA (las dos llamadas que se unen: cada uno lleva el id de la suya)
  // y cada entrada puede decir v (0/1: si SU llamada era de vídeo; su cámara sigue como estaba) y ul (solo si esa llamada sigue viva).
  start(members, video, chatId, opts) {
    var self = this, me = self._nidSelf(), up = opts && opts.upgrade;
    var ups = !up ? [] : Array.isArray(up) ? up : [up];
    if (self.gc) return Promise.reject(new Error(t('grp_call_busy', 'Ya hay una llamada en curso')));
    // #222 (dueño 15-11): máximo dos llamadas a la vez (contando las 1-a-1)
    if (self.ble && typeof self.ble._callCount === 'function' && self.ble._callCount() >= 2) return Promise.reject(new Error(t('call_max_two', 'Ya tienes dos llamadas a la vez. Cuelga una para llamar a alguien más')));
    var list = (members || []).map(_nid).filter(function(x) { return x && x !== me; });
    list = list.filter(function(x, i) { return list.indexOf(x) === i; }); // sin repetidos
    if (!list.length) return Promise.reject(new Error(t('grp_call_need_one', 'Hace falta al menos un contacto')));
    if (list.length + 1 > _gmax()) return Promise.reject(new Error(t('grp_max_a', 'Máximo ') + _gmax() + t('grp_max_call', ' en una llamada de grupo')));
    var gid = 'gc' + Date.now().toString(36) + _hex(4), key = _hex(32);
    var roster = new Set([me].concat(list));
    self.gc = { gid: gid, dir: 'out', state: 'calling', key: key, video: !!video, legs: new Map(), roster: roster, startedAt: 0, createdAt: Date.now(), chatId: _nid(chatId) || '' };
    list.forEach(function(nx) { self._leg(nx).state = 'inviting'; self._inviteTimeout(nx); });
    var ad = opts && opts.adopt; // #224: la videollamada 1-a-1 que pasa a grupo sin cortar (su captura y la imagen del otro)
    if (ad && ad.media && list.indexOf(_nid(ad.nx)) >= 0) self._adopt(ad);
    _emit('nexo:gcall', self.state());
    self._ringTimer = setTimeout(function() {
      // nadie entró en 45 s → se cancela
      if (self.gc && self.gc.gid === gid && self.gc.state === 'calling') self._finish('unanswered');
    }, window.NEXO_GCALL_RING_MS || GRING_MS);
    return self._importKey(key).then(function(k) {
      if (!self.gc || self.gc.gid !== gid) return;
      self.gc.cryptoKey = k;
      // invitar a cada miembro con el roster y la clave de grupo
      list.forEach(function(nx) {
        var ex = { roster: Array.from(roster), k: key, co: self._codecs(), v: video ? 1 : 0, ids: self._markIdsOut() };
        ups.forEach(function(u) { if (u && _nid(u.nx) === nx && typeof u.id === 'string') self._upEx(ex, u); }); // #221 / 3216
        self._signal(nx, 'invite', ex);
      });
    });
  }

  _upEx(ex, u) { ex.up = u.id; if (u.v === 0 || u.v === 1) ex.v = u.v; if (u.ul) ex.ul = 1; }

  // #224 (dueño 16-11: «cuando hago una videollamada con otro contacto y luego agrego un contacto a la videollamada, no debería quitarse
  // toda la parte de video»): la de grupo hereda lo vivo de la videollamada 1-a-1 (calls.handoff): la cámara sigue abierta, la imagen
  // del otro sigue en su sitio, y su tramo es el primero en la pantalla (arriba). Los medios se montan ya (sin esperar a que entre nadie).
  _adopt(ad) {
    var g = this.gc; if (!g || !ad || !ad.media) return;
    g.adopt = { nx: _nid(ad.nx), media: ad.media, since: ad.startedAt || 0 };
    g.cameraOn = !ad.cameraOff; g.muted = !!ad.muted;
    var l = this._leg(g.adopt.nx); if (l && typeof ad.peerFront === 'boolean') l.peerFront = ad.peerFront;
    this._makeHub();
    if (!(g.hub && g.hub.adopted)) { try { ad.media.stop(); } catch (e) {} g.adopt = null; } // (medios sin herencia: los de siempre)
    _pipGC(true); // 3155: sigue siendo videollamada
  }
  _makeHub() {
    var self = this, g = self.gc; if (!g || g.hub || !self.mediaHubFactory) return;
    try {
      // #138 (dueño 31-10): TODA llamada de grupo es CAPAZ de vídeo. Si es VIDEOLLAMADA, la cámara arranca encendida
      // (cameraStart, el mismo camino probado de la 1-a-1); si es llamada de voz, la cámara empieza apagada y se enciende
      // con el botón (sin re-llamar). El vídeo se difunde por `onVideoPacket`.
      g.hub = self.mediaHubFactory({
        codecs: 'opus,ulaw', video: true, cameraStart: !!g.video, adopt: g.adopt ? { media: g.adopt.media, nx: g.adopt.nx } : null,
        onPacket: function(bytes) { self._broadcast(bytes); },
        onVideoPacket: function(bytes) { self._broadcastVideo(bytes); },
        onNeedKey: function(nx) { self._askKey(nx); }, // #224: la imagen de un tramo se paró: que mande una completa
      });
    } catch (e) { console.warn('[GCALL] sin audio: ' + (e && e.message)); }
  }
  _askKey(nx) { var g = this.gc, l = g && g.legs.get(_nid(nx)); if (l && l.state === 'active') this._sendTo(l, new Uint8Array([1]), 'k'); }
  // Un tramo se abre: imagen completa ya (si no, hasta 5 s sin imagen) y mi estado (cámara, cuál, pantalla)
  _legUp() { var g = this.gc; if (!g) return; if (g.hub && g.hub.requestKey) { try { g.hub.requestKey(); } catch (e) {} } this._achica(); this._sendStateAll(); }
  remoteLive(nx) { var g = this.gc; return !!(g && g.hub && g.hub.remoteLive && g.hub.remoteLive(_nid(nx))); }

  // #224: «Cancelar» en la baldosa de quien todavía suena: deja de sonarle y la llamada sigue con los demás. Si contesta igual (se
  // cruzó con la cancelación), se le dice que se fue.
  cancelInvite(nexoId) {
    var self = this, g = self.gc, nx = _nid(nexoId), l = g && g.legs.get(nx);
    if (!l || l.state !== 'inviting') return false;
    self._signal(nx, 'leave', {});
    l.state = 'cancelled'; g.roster.delete(nx);
    (g.salio = g.salio || {})[nx] = g.keyEp || 0; self._rekeyIfMine(); // S6 r3: a quien se canceló ya le llegó la llave con la invitación (k): sale como cualquiera → llave nueva (el menor id vivo rota); la reinvitación sale con la nueva
    (g.cancelled = g.cancelled || new Set()).add(nx);
    console.log('[GCALL] Invitación a ' + nx + ' cancelada');
    self._set(null);
    if (g.roster.size <= 1 || !self._alive(true)) self._finish('empty');
    return true;
  }
  // ¿Cuántos tramos siguen (o pueden seguir)? (con invitados: también los que aún suenan). 3152 (diagnóstico S23 16-11: la de
  // grupo de «Agregar» quedó viva sin nadie —el que invitó colgó y el tercero nunca contestó— y volvió sola, con la cámara, al colgar
  // la siguiente llamada): si el que invitó ya se fue, los que todavía no entraron no me retienen en la llamada.
  _alive(withInvited) {
    var g = this.gc, n = 0; if (!g) return 0;
    var hostGone = g.dir === 'in' && !!g.host && !g.roster.has(g.host);
    g.legs.forEach(function(l) { if (l.state === 'active' || l.state === 'relay' || (!hostGone && (l.state === 'offering' || l.state === 'waiting')) || (withInvited && l.state === 'inviting')) n++; });
    return n;
  }
  // #224: me voy sin haber entrado (rechazo, no contesté, el que invitó colgó): se lo digo a TODOS, no solo al que invitó (los que
  // ya estaban dentro me tenían como «llamando» y se quedaban esperándome)
  _leaveAll() { var self = this, g = self.gc, me = self._nidSelf(); if (g) g.roster.forEach(function(nx) { if (nx !== me) self._signal(nx, 'leave', {}); }); }

  _codecs() { var c = this.ble && this.ble.calls; return (c && typeof c._codecs === 'function') ? 'opus,ulaw' : 'opus,ulaw'; }

  // Contestar una invitación entrante (dir 'in', state 'ringing')
  accept() {
    var self = this, g = self.gc;
    if (!g || g.dir !== 'in' || g.state !== 'ringing') return;
    clearTimeout(self._ringTimer);
    self._set({ state: 'active' });
    self._begin();
    // abrir tramo con cada OTRO miembro del roster: por par, el NEXO ID menor manda 'offer'
    var me = self._nidSelf();
    g.roster.forEach(function(nx) {
      if (nx === me) return;
      var l = self._leg(nx);
      if (nx === g.host) { self._signal(nx, 'accept', {}); l.state = 'active'; l.opened = true; self._legUp(); } // al que invitó: aceptar
      else if (g.earlyOffers && g.earlyOffers.has(nx)) { self._signal(nx, 'accept', {}); l.state = 'active'; l.opened = true; self._legUp(); } // 3106: me lo abrió mientras sonaba
      // #130 (dueño 31-10): si entro TARDE (me agregaron a una llamada ya en curso, late:1), abro el tramo con TODOS (los que
      // ya estaban no van a iniciar hacia mí); si no, la regla normal: el NEXO ID menor manda 'offer' y el otro espera.
      else if (g.late || me < nx) { self._signal(nx, 'offer', { k: g.key }); l.state = 'offering'; self._inviteTimeout(nx); }
      else { l.state = 'waiting'; self._inviteTimeout(nx); } // el otro iniciará (#224: si no entra en 45 s, «No contestó», como en el que invita)
    });
  }

  reject() { var g = this.gc; if (g && g.dir === 'in' && g.state === 'ringing') { this._leaveAll(); this._finish('rejected'); } }

  // #dueño 31-10: silenciar/activar MI micrófono en la llamada de grupo (el botón, como en la 1-a-1). No afecta a lo que
  // se oye de los demás; solo deja de mandar mi voz. El hub de medios comparte una sola captura, así que silencia todo.
  mute(on) {
    var g = this.gc; if (!g) return;
    g.muted = !!on;
    if (g.hub && g.hub.mute) { try { g.hub.mute(!!on || !!g.held); } catch (e) {} }
    this._set(null);
  }

  // #222 (dueño 15-11): la llamada de grupo EN ESPERA mientras hablo en otra (al contestar la otra, sola; reanudar con el botón).
  // Mi micrófono manda silencio (los tramos siguen vivos), no oigo ni veo a nadie, mi imagen no sale y los demás ven «en espera».
  hold(on) {
    var self = this, g = self.gc; if (!g || g.state !== 'active' || !!g.held === !!on) return;
    if (!on && self.ble && typeof self.ble._holdOthers === 'function') self.ble._holdOthers(self);
    g.held = !!on;
    if (g.hub && g.hub.mute) { try { g.hub.mute(!!on || !!g.muted); } catch (e) {} }
    g.legs.forEach(function(l, nx) { if (l.state === 'active') self._signal(nx, on ? 'hold' : 'unhold', {}); });
    console.log('[GCALL] ' + (on ? 'En espera (otra llamada)' : 'Reanudada'));
    self._set(null);
  }

  // #138 (dueño 31-10): encender/apagar MI cámara en la llamada de grupo SIN re-llamar (la interfaz ya es de vídeo). El hub
  // comparte una sola captura; al encenderla, mi imagen se difunde a los tramos (por Wi-Fi) y los demás la ven.
  camera(on) {
    var g = this.gc; if (!g) return;
    g.cameraOn = !!on;
    if (on) _pipGC(true); // 3155
    if (g.hub && g.hub.camera) { try { g.hub.camera(!!on); } catch (e) {} }
    this._set(null);
  }

  // Dueño 13-11: COMPARTIR PANTALLA en la llamada de GRUPO (parte 2). Igual que la 1-a-1: el nativo pide el permiso de
  // Android y manda ~5 imágenes por segundo (onScreenFrame); la captura compartida (hub) las codifica EN LUGAR de la cámara y
  // la malla las reparte a cada tramo por su camino de vídeo (Wi-Fi). Los demás saben que es una pantalla (estado 'c').
  shareScreen(on) {
    var self = this, g = this.gc, pl = _plugGC();
    if (!g || g.state !== 'active' || !g.hub) return Promise.resolve(false);
    if (!on) { self._screenStop('detenido'); return Promise.resolve(false); }
    if (g.screen) return Promise.resolve(true);
    if (!pl || typeof pl.screenShareStart !== 'function') return Promise.reject(Object.assign(new Error('Este teléfono no puede compartir la pantalla'), { code: 'SCREEN_NA' }));
    self._screenHooks(pl);
    return pl.screenShareStart({ maxLong: GSCREEN_LONG, fps: GSCREEN_FPS }).then(function(r) {
      if (!r || !r.granted) return false;
      if (self.gc !== g || g.state !== 'active') { try { pl.screenShareStop(); } catch (e) {} return false; }
      g.screen = true;
      if (g.hub && g.hub.screen) { try { g.hub.screen(true); } catch (e) {} }
      var n = 0; g.legs.forEach(function(l) { if (l.state === 'active') n++; });
      console.log('[GCALL] Compartiendo la pantalla con el grupo (' + n + ' tramo(s))');
      self._set(null); self._sendStateAll();
      return true;
    });
  }
  _screenHooks(pl) {
    var self = this;
    if (self._scrHooked || !pl || typeof pl.addListener !== 'function') return;
    self._scrHooked = true;
    pl.addListener('onScreenFrame', function(ev) { var g = self.gc; if (g && g.screen && g.hub && g.hub.screenFrame && ev && typeof ev.d === 'string') g.hub.screenFrame(ev.d, Number(ev.w) || 0, Number(ev.h) || 0); });
    pl.addListener('onScreenShareStopped', function() { var g = self.gc; if (g && g.screen) self._screenStop('parada por el sistema', true); });
  }
  _screenStop(why, byNative) {
    var g = this.gc; if (!g || !g.screen) return;
    g.screen = false; g._scrOffUntil = Date.now() + GSTATE_TAIL_MS;
    var pl = _plugGC();
    if (!byNative && pl && typeof pl.screenShareStop === 'function') { try { pl.screenShareStop(); } catch (e) {} }
    if (g.hub && g.hub.screen) { try { g.hub.screen(false); } catch (e) {} }
    console.log('[GCALL] Dejo de compartir la pantalla (' + why + ')');
    this._set(null); this._sendStateAll();
  }
  // Estado propio a cada tramo activo (cifrado, kind 'c'): ¿comparto la pantalla?, ¿cámara encendida?
  _sendStateAll() {
    var self = this, g = this.gc; if (!g || g.state !== 'active' || !g.cryptoKey) return;
    g._stAt = Date.now();
    var now = g._stAt, left = []; if (g.leftAt) Object.keys(g.leftAt).forEach(function(x) { if (now - g.leftAt[x] < GHEAR_FRESH_MS * 2 && !g.roster.has(x)) left.push(x); });
    var st = this._markState(this._bridgeState({ scr: !!g.screen, cam: !!g.cameraOn, front: !(g.hub && g.hub.facing) || g.hub.facing() === 'user', h: this._hears(), l: left })); // #224: front · cola 13-12: h, l
    g.legs.forEach(function(l) { if (l.state === 'active') self._sendTo(l, new TextEncoder().encode(JSON.stringify(Object.assign({}, st, { ch: !!l.chica }))), 'c'); }); // ch (F-141): lo veo en miniatura
  }
  // F-141: mira con qué tamaño pinto a cada uno; y si todos los que me ven me tienen en miniatura, mando la imagen pequeña
  _miraChica(l) {
    var self = this, g = this.gc;
    if (l.mira) return;
    l.mira = miraTamano(function() { return self.gc !== g || g.legs.get(l.nx) !== l ? undefined : self.remoteVideoEl(l.nx); }, function(ch) { l.chica = ch; self._sendStateAll(); setTimeout(function() { if (self.gc === g) self._sendStateAll(); }, 400); });
  }
  _achica() {
    var g = this.gc, n = 0, ch = 0;
    if (!g || !g.hub || typeof g.hub.achica !== 'function') return;
    var self = this; // solo cuentan los que reciben mi imagen (no quien está solo por Bluetooth)
    g.legs.forEach(function(l) { if (l.state === 'active' && self._sendOk(self._link(l.nx), 'v')) { n++; if (l.peerChica) ch++; } });
    g.hub.achica(n > 0 && ch === n);
  }

  // Cámara de delante / de detrás (igual que la 1-a-1); devuelve una promesa con la orientación final.
  flip() {
    var self = this, g = this.gc; if (!g || !g.hub || !g.hub.flip) return Promise.resolve();
    var done = function(f) { if (self.gc === g) { self._sendStateAll(); self._set(null); } return f; }; // #224: los demás, con o sin espejo
    try { return Promise.resolve(g.hub.flip()).then(done, function() {}); } catch (e) { return Promise.resolve(); }
  }

  // #138: elementos de vídeo para la rejilla (los coloca groupcall_ui.js): mi vista propia y la imagen de cada tramo.
  localVideoEl() { var g = this.gc; return (g && g.hub && g.hub.localVideo) ? g.hub.localVideo() : null; }
  remoteVideoEl(nx) { var g = this.gc; return (g && g.hub && g.hub.remoteCanvas) ? g.hub.remoteCanvas(_nid(nx)) : null; }

  // #130 (dueño 31-10): AGREGAR un contacto a una llamada de grupo EN CURSO. Lo puede hacer cualquier participante. Al nuevo
  // se le invita con el roster y la clave de grupo actuales y la marca late:1 (para que, al entrar, abra su tramo con TODOS
  // los que ya estaban; ellos no van a iniciar hacia él). Los que ya estaban abren su tramo con el nuevo al llegarles su
  // oferta (onSignal 'offer' ya lo hace cuando la llamada está activa).
  // 3216 («Unir»): opts = { up, v } cuando el que entra es el de mi OTRA llamada (sonando o en curso): entra solo, como en #221.
  addMember(nexoId, opts) {
    var self = this, g = self.gc, nx = _nid(nexoId), me = self._nidSelf();
    if (!g || g.state !== 'active') return Promise.reject(new Error(t('grp_call_none', 'No hay una llamada de grupo en curso')));
    if (!nx || nx === me) return Promise.reject(new Error(t('grp_call_need_one', 'Hace falta al menos un contacto')));
    if (g.roster.has(nx)) return Promise.reject(new Error(t('grp_already_in', 'Ya está en la llamada')));
    if (g.roster.size + 1 > _gmax()) return Promise.reject(new Error(t('grp_max_a', 'Máximo ') + _gmax() + t('grp_max_call', ' en una llamada de grupo')));
    g.roster.add(nx);
    if (g.cancelled) g.cancelled.delete(nx); // #224: se le había cancelado y se le vuelve a agregar
    self._leg(nx).state = 'inviting';
    self._inviteTimeout(nx);
    self._set(null);
    var ex = { roster: Array.from(g.roster), k: g.key, co: self._codecs(), v: g.video ? 1 : 0, late: 1, ids: self._markIdsOut() };
    if (opts && typeof opts.up === 'string') self._upEx(ex, { id: opts.up, v: opts.v, ul: 1 });
    return self._signal(nx, 'invite', ex);
  }

  // Colgar / salir de la llamada de grupo
  hangup() {
    var self = this, g = self.gc; if (!g) return;
    g.roster.forEach(function(nx) { if (nx !== self._nidSelf()) self._signal(nx, 'leave', {}); });
    self._finish('ended');
  }

  _begin() {
    var self = this, g = self.gc; if (!g || g.startedAt) return;
    g.startedAt = Date.now();
    try { callPowerStart(g, 'de grupo'); } catch (eP) {} // COLA 7: batería y temperatura como en la 1 a 1
    if (self.ble && typeof self.ble._holdOthers === 'function') { try { self.ble._holdOthers(self); } catch (e) {} } // #222: la otra, en espera
    // Micrófono compartido: una captura, un codificador → el paquete codificado va a TODOS los tramos
    if (!g.adopt) g.cameraOn = !!g.video; // (#224: la heredada sigue como estaba)
    if (g.video || g.cameraOn) _pipGC(true); // 3155
    self._makeHub();
    if (g.hub && g.hub.start && !g.hub.adopted) { try { Promise.resolve(g.hub.start()).catch(function(e) { console.warn('[GCALL] micrófono: ' + (e && e.message)); }); } catch (e) { console.warn('[GCALL] sin audio: ' + (e && e.message)); } }
    self._watch = setInterval(function() { self._tick(); }, 1000);
    self._btick = setInterval(function() { self._bridgeTick(); }, GB_TICK_MS); // v2: latido en silencio y plan de puentes
  }

  // Vigilante por segundo: cierra tramos mudos (sin tumbar la llamada) y termina si no queda nadie
  _tick() {
    var self = this, g = self.gc; if (!g || g.state !== 'active') return;
    var now = Date.now(), me = self._nidSelf();
    var weak = window.NEXO_GCALL_WEAK_MS || GWEAK_MS, silence = window.NEXO_GCALL_SILENCE_MS || GSILENCE_MS;
    g.legs.forEach(function(l, nx) {
      if (l.state === 'active') {
        var gap = l.lastRx ? now - l.lastRx : 0;
        // #130 (dueño 31-10): un tramo activo que deja de recibir voz muestra «Reconectando…» (como la 1-a-1); a los 15 s
        // sin nada se cierra ESE tramo (los demás siguen). Se deja de contar como vivo.
        if (l.lastRx && gap > silence) { l.state = 'lost'; l.reconnecting = false; }
        else l.reconnecting = !!(l.lastRx && gap > weak);
      } else if (l.state === 'relay') {
        if (!(l.relayAt && now - l.relayAt < silence)) { l.state = 'lost'; console.log('[GCALL] El puente con ' + nx + ' calló'); }
        l.reconnecting = !!(l.relayAt && now - l.relayAt > weak);
      } else if (l.reconnecting) l.reconnecting = false;
    });
    g.legs.forEach(function(l) { if (l.state === 'active') self._miraChica(l); try { self._p2pTick(g, l, now); } catch (e) {} }); // F12
    self._achica();
    if (!self._alive(false) && now - g.startedAt > silence) { self._finish('empty'); return; }
    // compartir pantalla: el estado se repite cada 5 s mientras comparto (y un rato después de parar), para el que entró tarde
    // cola 13-12: cada GHEAR_EVERY_MS también (lleva a quién oigo directo, para el puente)
    if (now - (g._stAt || 0) >= ((g.screen || now < (g._scrOffUntil || 0)) ? Math.min(GSTATE_EVERY_MS, GHEAR_EVERY_MS) : GHEAR_EVERY_MS)) self._sendStateAll();
    try { callPowerTick(g); } catch (eP) {} // COLA 7
    self._set(null);
  }

  // Mandar el paquete de voz (ya codificado) a cada tramo con enlace directo
  _broadcast(bytes) {
    var self = this, g = self.gc; if (!g || g.state !== 'active' || !g.cryptoKey) return;
    bytes = (g.vozBt || (g.vozBt = crearVozBt())).mete(bytes, Date.now()); if (!bytes) return; // antes de las marcas: el mismo paquete para todos, al paso del Bluetooth más lento
    g._txAt = Date.now(); // v2: el latido sale solo si callo
    // CAMBIOS 07:10 punto 3: a los tramos que entienden marcas, SIEMPRE 'w' (época + nº del origen; marcas para quien no me oye
    // directo, también el latido: un puente no puede fingir que el flujo sigue vivo). A las versiones viejas, la voz tal cual.
    var marked = false;
    g.legs.forEach(function(l) {
      if (l.state !== 'active') return;
      if (l.peerMark) { marked = true; return; }
      self._sendTo(l, bytes);
    });
    if (marked) this._markSend(bytes);
  }

  // #138: difundir MI imagen (vídeo ya codificado) a cada tramo activo (como _broadcast pero marcado kind 'v')
  _broadcastVideo(bytes) {
    var self = this, g = self.gc; if (!g || g.state !== 'active' || !g.cryptoKey) return;
    if (g.held) return; // #222: en espera, mi imagen no sale
    g.legs.forEach(function(l) { if (l.state === 'active') self._sendTo(l, bytes, 'v'); });
  }

  // F12: la conexión directa por internet de un tramo. Instancia PROPIA de la llamada de grupo (la 1-a-1 tiene la suya: cerrar una nunca
  // toca la otra). Las señales (offer/answer) viajan SOLO por el mensaje E2E 1-a-1 que ya usa el tramo y solo si el tramo se abrió con él (APR c1).
  _p2pGet() {
    var self = this;
    if (!self._p2p) self._p2p = (self.p2pFactory || createCallP2P)({
      signal: function(nx, o, rep) { var g = self.gc, l = g && g.legs.get(_nid(nx)); if (l && l.opened && l.state !== 'gone') return self._signal(nx, 'rtc', o, rep); }, // F-76: false = no salió (se repite)
      trickle: function() { return false; }, // sin candidatos sueltos: ellos van dentro de la oferta/respuesta
      onMessage: function(nx, str) { var pk = null; try { pk = JSON.parse(str); } catch (e) {} if (pk && pk.type === 'vf') self.onFrame(pk, 'p2p:' + nx); },
      onBin: function(nx, buf) { var x = vfUnpack(buf); if (x) self.onFrame(x.p, 'p2p:' + nx, x.raw); },
      onOpen: function(nx) { var g = self.gc, l = g && g.legs.get(_nid(nx)); if (l) l.p2pOpenAt = Date.now(); }, // el contador de fallos se reinicia solo si estuvo abierta ≥ GP2P_STABLE_MS (CAMBIOS 5: sin bucle abre-cae cada 5 s)
      onDown: function(nx, why, was) { var g = self.gc, l = g && g.legs.get(_nid(nx)); if (!l) return; if (l.p2pOpenAt && Date.now() - l.p2pOpenAt >= GP2P_STABLE_MS) l.p2pTry = 0; l.p2pOpenAt = 0; l.p2pTry = (l.p2pTry || 0) + 1; l.p2pRetryAt = Date.now() + (was && l.p2pTry <= 2 ? GP2P_QUICK_MS : GP2P_RETRY_MS[Math.min(l.p2pTry - 1, GP2P_RETRY_MS.length - 1)]); },
      // «Usar Tor siempre» = no quiero que vean mi IP: sin conexión directa
      privacy: function() { var n = self.ble && self.ble.net; return !!(n && typeof n.torManual === 'function' && n.torManual()); }
    });
    return self._p2p;
  }
  _p2pClose(nx) { try { if (this._p2p) this._p2p.close(_nid(nx)); } catch (e) {} }
  // Abre la conexión directa de un tramo que NO tiene Wi-Fi ni Bluetooth con el par pero sí internet (el de NEXO ID menor ofrece: sin choque).
  _p2pTick(g, l, now) {
    var ble = this.ble, me = this._nidSelf();
    if (!l.opened || l.state === 'gone' || l.state === 'new' || !me || me >= l.nx) return;
    var p = this._p2pGet();
    if (!p.enabled() || p.ready(l.nx) || p.trying(l.nx) || now < (l.p2pRetryAt || 0)) return;
    var base = this._linkBase(l.nx);
    if (base && !/^net:/i.test(String(base))) return; // ya hay enlace directo (Wi-Fi o Bluetooth): no se abre otra cosa ni se enseña la IP
    var net = ble && ble.net && typeof ble.net.canReach === 'function' && (typeof ble._netLlego === 'function' ? ble._netLlego(l.nx) : ble.net.canReach(l.nx));
    if (!net) return;
    l.p2pTries = (l.p2pTries || 0) + 1; p.start(l.nx);
  }
  // F12 (APR c2): tope de paquetes por segundo por (tramo, camino); el exceso se descarta antes de descifrar
  _rateOk(g, leg, via) {
    var v = String(via || ''), k = /^p2p:/i.test(v) ? 'p2p' : /^lan:/i.test(v) ? 'lan' : 'ble', now = Date.now(), s = Math.floor(now / 1000);
    leg.rate = leg.rate || {}; var r = leg.rate[k] || (leg.rate[k] = { s: s, n: 0 });
    if (r.s !== s) { r.s = s; r.n = 0; }
    if (++r.n <= GP2P_RATE_MAX) return true;
    g.rateDrop = (g.rateDrop || 0) + 1;
    if (g.rateDrop === 1 || g.rateDrop % 1000 === 0) console.log('[GCALL] Tramo con ' + leg.nx + ' por ' + k + ': más de ' + GP2P_RATE_MAX + ' paquetes/s; el exceso se descarta (' + g.rateDrop + ')'); // i18n-ok: registro
    return false;
  }

  // Guardas del envío (también para el plan B si la directa cae justo al enviar): voz solo por enlace directo (nunca net:); vídeo ('v', #138) solo por Wi-Fi (lan:) o p2p:
  _sendOk(link, kind) { var s = String(link || ''); if (!s || s.indexOf('net:') === 0) return false; return !(kind === 'v' && s.indexOf('lan:') !== 0 && s.indexOf('p2p:') !== 0); }
  _sendTo(l, bytes, kind) {
    var self = this, g = self.gc, me = self._nidSelf();
    var link = self._link(l.nx);
    // #dueño 31-10: la VOZ va SOLO por enlace DIRECTO (Bluetooth o misma Wi-Fi). Por los relés de internet (net:) el retraso
    // es de segundos: no sirve para hablar y solo inunda el relé. Sin enlace directo, el tramo espera a que vuelva (no hay voz).
    if (!self._sendOk(link, kind)) return;
    // nº de secuencia propio por tipo: la voz y el vídeo no comparten contador (ni la marca anti-repetición del receptor)
    var seq = kind === 'v' ? (l.sendVSeq = (l.sendVSeq || 0) + 1) : kind === 'c' || kind === 'k' ? (l.sendCSeq = (l.sendCSeq || 0) + 1) : l.sendSeq++;
    var iv = crypto.getRandomValues(new Uint8Array(12));
    // AAD: gid|emisor|<tipo>nº → una voz/imagen de un par no se puede hacer pasar por otro (voz = tipo vacío, compat. 2852)
    var ad = new TextEncoder().encode(g.gid + '|' + me + '|' + (kind || '') + seq);
    // S1 / E-1: con la llave del TRAMO en cuanto el par dice ('lk' en su 'c') que la tiene, o ya me llegó algo suyo con ella (pegajoso);
    // la común solo con versiones sin llave por tramo
    var kp = self._tramo(l.nx).then(function(x) { self._lkSigCheck(l); return (x.v2 || l.peerLk || l.lkOk || l.lkStrict) ? x.k : null; });
    var usedLk = false;
    kp.then(function(lk) { usedLk = !!lk; return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: ad }, lk || g.cryptoKey, bytes); }).then(function(ct) {
      var out = new Uint8Array(12 + ct.byteLength); out.set(iv, 0); out.set(new Uint8Array(ct), 12); if (kind === 'v' && usedLk) imagenGuarda(l, seq, out);
      var enTexto = function() { var pk = { type: 'vf', c: l.id, s: seq, d: _b64GC(out) }; if (kind) pk.k = kind; return JSON.stringify(pk); };
      var cuenta = function(x) { g.gasto = gastoSuma(g.gasto, gastoCamino(link), kind, x.length, false); }; // F-141
      if (/^p2p:/i.test(String(link))) { // F12: directa por internet; por ella SOLO con llave del tramo (CAMBIOS 1-2); si no hay o cayó justo ahora: Wi-Fi/Bluetooth con las MISMAS guardas
        var x = usedLk && self._p2p ? (self._p2p.bin(l.nx) && vfPack(l.id, seq, kind, out)) || enTexto() : null;
        var va = x && self._p2p.send(l.nx, x);
        if (va) { if (va !== 'lleno') cuenta(x); return; }
        link = self._linkBase(l.nx); if (!self._sendOk(link, kind)) return;
      }
      var tx = enTexto(); cuenta(tx);
      return self.ble._sendMessageNative(link, tx, null).then(function(r) { if (r && g.vozBt && !/^(lan|net|p2p):/.test(String(link))) g.vozBt.atraso(r.atraso, Date.now()); });
    }).catch(function() {});
  }

  // Paquete de voz recibido para un tramo (lo enruta ble_messages: busca el tramo por el id del paquete)
  // bin: iv + cifrado, si vino en binario (F-141)
  onFrame(p, via, bin) {
    var self = this, g = self.gc;
    if (!g || g.state !== 'active' || (!bin && typeof p.d !== 'string')) return false;
    var leg = null; g.legs.forEach(function(l) { if (l.id === p.c) leg = l; });
    if (!leg || !g.cryptoKey) return false;
    var k = p.k || '';
    if (k && k !== 'v' && k !== 'c' && k !== 'k' && k !== 'r' && k !== 'w' && k !== 's') return true; // en grupo: voz, vídeo ('v'), estado ('c') y «manda una imagen completa» ('k', #224)
    if (leg.state === 'gone') { g.goneDrop = (g.goneDrop || 0) + 1; return true; } // F12 (CONF k2): quien salió del roster ya no manda nada; se descarta SIN descifrar
    // S1b (condición de la revisora 13:05): un tramo que nunca se abrió con la señal 1-a-1 (offer/accept: no son contactos, o solo los
    // invitó el creador y se oyen por puente) no tiene tramas directas legítimas: nada directo entra por él, ni con la común ni con otra
    if (!leg.opened) { g.notOpened = (g.notOpened || 0) + 1; if (g.notOpened === 1 || g.notOpened % 100 === 0) console.log('[GCALL] Trama directa del tramo con ' + leg.nx + ', que nunca se abrió: descartada (' + g.notOpened + ')'); return true; }
    if (!this._viaOk(leg, via)) { this._viaBad(leg, via); return true; } // S1 / E-1: lo del tramo X–Y solo por el enlace de X
    if (!this._rateOk(g, leg, via)) return true; // F12 (APR c2, CAMBIOS 4): tope por (tramo, camino REAL) tras validar la vía y antes de descifrar
    var raw = bin; if (!raw) try { raw = _unb64GC(p.d); } catch (e) { return true; }
    g.gasto = gastoSuma(g.gasto, gastoCamino(via), k, bin ? bin.length + 7 + leg.id.length : p.d.length + leg.id.length + 40, true); // F-141
    if (raw.length < 29) return true;
    // AAD con el emisor = el par de ese tramo y el tipo (voz = vacío; vídeo = 'v')
    var ad = new TextEncoder().encode(g.gid + '|' + leg.nx + '|' + k + p.s);
    var isP2p = /^p2p:/i.test(String(via || '')); // CAMBIOS 2: por la directa de internet SIEMPRE llave de tramo (nunca la común ni «débil»)
    var iv = raw.subarray(0, 12), ct = raw.subarray(12), seq = Number(p.s);
    if (!(seq >= 0 && seq <= 0xffffffff)) return true;
    var dec = function(key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv, additionalData: ad }, key, ct); };
    // S1 / E-1: primero la llave del tramo (autenticado: solo X o Y). La común solo si el par nunca mostró la suya («débil»: sin verificar,
    // no mueve época ni máximo; versión sin llave por tramo o los primeros segundos)
    this._tramo(leg.nx).then(function(x) {
      var lk = x.k; if (x.v2) return dec(lk).then(function(pt) { return [pt, false]; }); // SEG-PQ2: ni la común ni la de antes
      self._lkSigCheck(leg); // S1b: si su señal trajo la huella de NUESTRA llave, desde la primera trama nada con la común
      var tryCommon = function() { if (leg.lkOk || leg.lkStrict) return Promise.reject(new Error('común tras llave del tramo')); return dec(g.cryptoKey).catch(function(e) { var pk = self._prevKeyFor(leg.nx); if (pk) return dec(pk); throw e; }).then(function(pt) { return [pt, true]; }); };
      var noCommon = function() { return Promise.reject(new Error('p2p-lk')); };
      return lk ? dec(lk).then(function(pt) { return [pt, false]; }, isP2p ? noCommon : tryCommon) : (isP2p ? noCommon() : tryCommon());
    }).then(function(res) {
      if (self.gc !== g) return;
      var pt = res[0], weak = res[1];
      // S1 / P-2: ventana SRTP por tipo (voz, vídeo, estado) y aparte la de lo débil (lo de la común no calla lo autenticado)
      var cls = k === 'v' ? 'v' : (k === 'c' || k === 'k') ? 'c' : 'a';
      if (weak) { leg.rxk = leg.rxk || {}; if (!gmWin(leg.rxk, cls, seq)) return; }
      else { leg.rxw = leg.rxw || {}; if (!gmWin(leg.rxw, cls, seq)) return; if (!leg.lkOk) { leg.lkOk = true; if (g.oldVerW && g.oldVerW[leg.nx]) { delete g.oldVerW[leg.nx]; if (g.oldVer) delete g.oldVer[leg.nx]; } /* S6 R-6: la marca débil cae */ console.log('[GCALL] Tramo con ' + leg.nx + ' con su llave propia'); } }
      leg.lastRx = Date.now();
      if (g.held && k !== 'c') return; // #222: en espera: ni voz ni imagen (el tramo sigue vivo)
      if (k === 'k') { if (!imagenOtraVez(self, g, leg, new Uint8Array(pt), _b64GC) && g.hub && g.hub.requestKey) g.hub.requestKey(); return; } // #224
      if (k === 'r') { self._onRelayed(leg, new Uint8Array(pt)); return; } // cola 13-12: voz de otro a través de este tramo
      if (k === 's') { self._onRelayedS(leg, new Uint8Array(pt)); return; } // etapa 2: voz de otro con su marca para mí
      if (k === 'w') { self._onDirectW(leg, new Uint8Array(pt), weak); return; } // voz del par con su época y nº (y marcas para los que lo oyen por puente)
      if (k === 'v') { imagenLlega(self, g, leg, seq, new Uint8Array(pt)); return; } // imagen del par
      if (k === 'c') { // estado del par: ¿comparte su pantalla? (para verla entera y sin espejo)
        var o = null; try { o = JSON.parse(new TextDecoder().decode(pt)); } catch (e) {}
        var scr = !!(o && o.scr === true);
        var nueva = !weak && seq > (leg.cMax || 0); if (nueva) leg.cMax = seq; // uno atrasado no la devuelve a pequeña
        if (o && nueva && (o.ch === true) !== !!leg.peerChica) { leg.peerChica = o.ch === true; self._achica(); } // F-141
        if (o && Array.isArray(o.h)) { leg.peerHears = new Set(o.h.slice(0, 16).map(_nid)); leg.peerHearsAt = Date.now(); } // cola 13-12 · S1: con tope
        if (o) self._bridgePeer(leg, o); // v2: capacidad, pedidos y rechazos del puente
        if (o) self._markPeer(leg, o, weak); // ¿entiende 'w'/'s' (mv 2)? identidades que conoce; si no, versión sin marcas (dicho por él, directo)
        if (o) self._lkPeer(leg, o); // S1: ¿ya tiene la llave de nuestro tramo?
        if (o && Array.isArray(o.l)) self._leftVia(leg, o.l.slice(0, 16)); // cola 13-12, paso 2: alguien que oía a través de este tramo se fue
        if (o && typeof o.front === 'boolean' && o.front !== (leg.peerFront !== false)) { leg.peerFront = o.front; self._set(null); } // #224
        if (o && typeof o.cam === 'boolean' && o.cam !== (leg.peerCam !== false)) { leg.peerCam = o.cam; self._set(null); }
        if (scr !== !!leg.peerScreen) { leg.peerScreen = scr; console.log('[GCALL] ' + leg.nx + (scr ? ' comparte su pantalla' : ' dejó de compartir su pantalla')); self._set(null); }
        return;
      }
      self._relay(leg, pt, p.s); // cola 13-12: a quien no lo oye directo (también el «sigo aquí»)
      if (pt.byteLength <= 2) return; // «sigo aquí» sin voz
      if (g.hub && g.hub.play) g.hub.play(leg.nx, new Uint8Array(pt), p.s); // mezcla: el hub reproduce por tramo
    }).catch(function() {});
    return true;
  }

  // S1 / E-1: ¿llegó por el enlace del par de ese tramo? (lan:/p2p:<nx>, o el nx tal cual en la simulación; Bluetooth: el dispositivo
  // de ese par si lo sé, y nunca el de otro miembro). net: nunca (la voz no va por relés). Sin dato (ble_messages viejo): no se descarta.
  _viaOk(leg, via) {
    if (!via) return true;
    var v = String(via), m = /^(lan|p2p):(.+)$/i.exec(v);
    if (m) return _nid(m[2]) === leg.nx;
    if (/^net:/i.test(v)) return false;
    if (/^nx[0-9a-z]{6,}$/i.test(v)) return _nid(v) === leg.nx;
    var ble = this.ble, bt = function(nx) { try { return ble && typeof ble._bleReadyFor === 'function' ? ble._bleReadyFor(nx) : null; } catch (e) { return null; } };
    var mine = bt(leg.nx); if (mine && String(mine).toLowerCase() === v.toLowerCase()) return true;
    var g = this.gc, other = false; if (g) g.roster.forEach(function(x) { if (x !== leg.nx) { var d = bt(x); if (d && String(d).toLowerCase() === v.toLowerCase()) other = true; } });
    if (!other && g) { // S1b (hermano): un dispositivo Bluetooth que no es de nadie de la llamada: pasa (decide la llave del tramo) pero se cuenta
      g.viaUnk = (g.viaUnk || 0) + 1;
      if (g.viaUnk === 1 || g.viaUnk % 100 === 0) console.log('[GCALL] Paquete del tramo con ' + leg.nx + ' por ' + v + ' (dispositivo que no sé de quién es): lo decide su llave (' + g.viaUnk + ')');
    }
    return !other;
  }
  _viaBad(leg, via) {
    var g = this.gc; if (!g) return; g.viaBad = (g.viaBad || 0) + 1;
    if (g.viaBad === 1 || g.viaBad % 100 === 0) console.log('[GCALL] Paquete del tramo con ' + leg.nx + ' llegado por ' + via + ' (otro enlace): descartado (' + g.viaBad + ')');
  }
  // S1b: invite/offer/accept llevan 'lk' = huella de MI llave del tramo con ese destinatario (la señal 1-a-1 va cifrada E2E y
  // autenticada por el sobre del contacto): así el par fija la llave del tramo ANTES de la primera trama, no en banda con la común.
  // Las señales a un mismo par salen en orden (cola por destinatario: esperar la huella no adelanta un 'hold' a su 'accept').
  _signal(nx, op, extra, rep) {
    var self = this, g = this.gc, k = _nid(nx);
    self._sq = self._sq || new Map();
    var withLk = g && (op === 'invite' || op === 'offer' || op === 'accept');
    var prev = self._sq.get(k) || Promise.resolve();
    var p = prev.then(function() { return withLk ? self._legKeyFp(k, 300) : ''; }).then(function(fp) {
      var ex = extra || {}; if (fp) ex = Object.assign({}, ex, { lk: fp });
      if (withLk && self.gc === g) ex = Object.assign({}, ex, { ls: self._lsMio(k) }); // SEG-PQ2
      if (op === 'invite' && g && g.chatId && !(rep && rep.mid) && self.ble && typeof self.ble._idLlamadaGrupo === 'function') { // D-11: de qué grupo es
        ex = Object.assign({}, ex, { cg: g.chatId });
        return self.ble._idLlamadaGrupo(k, g.chatId, _hex(3)).then(function(mid) { return self._signalNow(nx, op, ex, g, mid ? Object.assign(rep || {}, { mid: mid }) : rep); });
      }
      return self._signalNow(nx, op, ex, g, rep);
    });
    var tail = p.catch(function() {}); self._sq.set(k, tail);
    tail.then(function() { if (self._sq.get(k) === tail) self._sq.delete(k); });
    return p;
  }
  _signalNow(nx, op, extra, g, rep) {
    var ble = this.ble;
    var o = Object.assign({ type: 'nexo_gcall', op: op, gid: g && g.gid, from: this._nidSelf(), to: _nid(nx), ts: Date.now() }, extra || {});
    if (!ble || typeof ble.sendChatMessage !== 'function') return Promise.resolve();
    var mid = (rep && rep.mid) || ('gcs' + _hex(6)); if (rep) rep.mid = mid;
    // la invitación SÍ avisa (llamada entrante); el resto es señalización silenciosa
    if (op !== 'invite') { ble._quietOut = ble._quietOut || new Set(); ble._quietOut.add(mid); }
    else { ble._callOut = ble._callOut || new Set(); ble._callOut.add(mid); }
    var p = ble.sendChatMessage(nx, JSON.stringify(o), mid).catch(function(e) { console.warn('[GCALL] señal ' + op + ' no enviada: ' + (e && e.message)); return false; });
    // como en 1-a-1: la invitación también al buzón de relés → despierta al dormido (FCM)
    if (op === 'invite' && ble.net && typeof ble.net.mailboxOk === 'function' && ble.net.mailboxOk(nx) && typeof ble._sendViaNetMailbox === 'function') {
      ble._sendViaNetMailbox(nx, JSON.stringify(o), mid).catch(function() {});
    }
    return p;
  }

  // Señal de grupo recibida
  onSignal(fromNexoId, o) {
    var self = this, nx = _nid(fromNexoId), g = self.gc, me = self._nidSelf();
    if (!o || _nid(o.from) !== nx) return;
    if (o.op === 'invite') {
      // #224: una llamada que ya terminó aquí no vuelve a sonar (re-entregas del buzón)… salvo que me inviten OTRA VEZ a ella (le
      // cancelaron la invitación y lo vuelven a agregar): una invitación posterior a la última que sonó
      if (self._dead.has(o.gid) && !(o.late === 1 && Number(o.ts) > (self._invTs.get(o.gid) || Infinity))) return;
      // #dueño 31-10: una invitación VIEJA (re-entrega del buzón de relés después de colgar, o al reabrir la app que perdió
      // la memoria de llamadas terminadas) NO debe volver a sonar. Una invitación de verdad llega al instante.
      if (o.ts && Date.now() - Number(o.ts) > GINVITE_MAX_AGE) return;
      if (g) { if (g.gid === o.gid) return; self._signal(nx, 'leave', { gid: o.gid }); return; } // ya en otra llamada → ocupado (si es la MISMA, es re-entrega: ignorar, no avisar «leave»)
      var upg = o.up ? self._upgradeFrom(nx, o.up, o.ul === 1) : null; // #221: viene de «Agregar» en la llamada que tenía con él (3216: o de «Unir»)
      // D-11: de un contacto o de un grupo oculto y cerrado, ni suena ni se ve (a quien llama le sale sin respuesta). Si es de un grupo mío en el
      // que está, manda el grupo: en uno a la vista todo sigue normal aunque quien llame esté oculto (dueño 26-12)
      if (!upg && !ocultosListos()) { setTimeout(function() { self.onSignal(fromNexoId, o); }, 300); return; }
      var cg = _nid(o.cg), gd = cg && self.ble && self.ble.groups && self.ble.groups.get(cg);
      if (!gd || gd.left || (gd.members || []).map(_nid).indexOf(nx) < 0) cg = '';
      if (!upg && (ocultoMudo(cg || nx) || ocultoMudo(o.cg))) { self._markDead(o.gid); return; }
      // #220 (dueño 15-11: «dos llamadas al mismo tiempo y nada más»): con dos 1-a-1 en curso, la de grupo no entra (ocupado)
      var b1 = self.ble && self.ble.calls && self.ble.calls.call, b2 = self.ble && self.ble.calls2 && self.ble.calls2.call;
      if (b1 && b2 && !(upg && upg.live)) { self._signal(nx, 'leave', { gid: o.gid }); return; }
      if (typeof o.k !== 'string' || !/^[0-9a-f]{64}$/.test(o.k)) return;
      var roster = new Set((o.roster || []).map(_nid)); roster.add(nx); roster.add(me);
      if (roster.size > _gmax()) return;
      // 3216: el que entra solo (#221/«Unir») sigue con la cámara como la tenía en SU llamada: la invitación no puede encenderla si era de voz
      self.gc = { gid: o.gid, dir: 'in', state: 'ringing', cg: cg, key: o.k, video: o.v === 1 && !(upg && upg.video === false), host: nx, legs: new Map(), roster: roster, startedAt: 0, createdAt: Date.now(), late: o.late === 1,
        up: !!(upg && upg.wasActive) };
      self._unpark(o.gid);
      self._markIdsIn(o.ids, true); // etapa 2: identidades que presenta el creador (modelo sender keys)
      self._lkSigIn(nx, o); // S1b: la huella de su llave del tramo conmigo (señal autenticada)
      self._invTs.set(o.gid, Number(o.ts) || 0); if (self._invTs.size > 50) self._invTs.delete(self._invTs.keys().next().value);
      // #dueño 31-10: si no se contesta en 30 s, la entrante se da por PERDIDA (deja de sonar, queda «llamada perdida de
      // grupo»); los que sí contestaron siguen entre ellos.
      clearTimeout(self._ringTimer);
      self._ringTimer = setTimeout(function() { if (self.gc && self.gc.gid === o.gid && self.gc.state === 'ringing') { self._leaveAll(); self._finish('missed'); } }, window.NEXO_GCALL_MISS_MS || GMISS_MS);
      if (upg && upg.live) { // la 1-a-1 que pasa a grupo (él ya colgó la suya)
        // #224: si era videollamada y la de grupo también, la de grupo hereda su captura y la imagen del otro (sin cortar)
        var ad = null;
        if (self.gc.video && typeof upg.lane.handoff === 'function') { try { ad = upg.lane.handoff(); } catch (e) { ad = null; } }
        if (ad && ad.media && _nid(ad.nx) === nx) self._adopt(ad);
        else if (ad && ad.media) { try { ad.media.stop(); } catch (e) {} }
        else { try { upg.lane._finish('merged', false); } catch (e) {} } // 3216: pasa a la de grupo (sin «Llamada terminada» ni «cancelada»)
      }
      self._importKey(o.k).then(function(k) {
        if (!self.gc || self.gc.gid !== o.gid) return;
        self.gc.cryptoKey = k;
        if (upg) { // #221: entra solo (sin sonar ni volver a contestar)
          console.log('[GCALL] Entro solo a la llamada de grupo de ' + nx + ': venía de la llamada con él');
          self.accept();
          return;
        }
        _emit('nexo:gcall', self.state()); _emit('nexo:gcallRing', { gid: o.gid, from: nx, members: Array.from(roster) });
      });
      return;
    }
    if (!g || g.gid !== o.gid) {
      // 3216 («Unir»): los otros dos entran solos casi a la vez y el «abrir tramo» de uno puede llegarle al otro antes que su invitación
      if (o.op === 'offer' && !g && !self._dead.has(o.gid)) { self._park(nx, o.gid, o); return; }
      if (o.op !== 'leave' && o.op !== 'end') self._signal(nx, 'leave', { gid: o.gid });
      return;
    }
    // #dueño 31-10: si TODAVÍA está sonando (no contesté) y el que invitó se va/cuelga → se cancela para mí (deja de sonar)
    // y queda como «llamada perdida de grupo». Antes se quedaba sonando si el grupo tenía 3+ miembros.
    if ((o.op === 'leave' || o.op === 'end') && g.dir === 'in' && g.state === 'ringing' && nx === g.host) { self._leaveAll(); self._finish('missed'); return; }
    if (o.op === 'rtc') { var rl = g.legs.get(nx); if (rl && rl.opened && rl.state !== 'gone' && g.roster.has(nx) && o.gid === g.gid) self._p2pGet().onSignal(nx, o); return; } // F12 (APR c1): solo de un tramo abierto con la señal E2E; CAMBIOS 7: el grupo no maneja el again de la 1-a-1, reintenta por p2pRetryAt
    if (o.op === 'rekey') { self._onRekey(nx, o); return; } // S6 R-6 (c)
    if (o.op === 'rekeyok') { if (g.rekeyPend && Number(o.ep) === g.keyEp) delete g.rekeyPend[nx]; return; }
    if (o.op === 'leave') { self._dropLeg(nx); return; }
    if (o.op === 'end') { if (g.dir === 'in' && nx === g.host) self._finish('ended'); else self._dropLeg(nx); return; }
    // El que INICIÓ (dir 'out', 'calling') pasa a activo con la PRIMERA aceptación (arranca su micrófono compartido)
    if (g.dir === 'out' && g.state === 'calling' && o.op === 'accept') { clearTimeout(self._ringTimer); self._set({ state: 'active' }); self._begin(); }
    // 3106 (lo destapó #221): un compañero que ya contestó me abre el tramo mientras a mí todavía me suena; antes se perdía y, si yo
    // tenía el NEXO ID mayor, al contestar esperaba un «offer» que ya no iba a llegar: los dos no se oían. Se guarda y se contesta al entrar.
    if (o.op === 'offer' && g.dir === 'in' && g.state === 'ringing' && g.roster.has(nx)) { (g.earlyOffers = g.earlyOffers || new Set()).add(nx); self._lkSigIn(nx, o); return; }
    if (g.cancelled && g.cancelled.has(nx) && (o.op === 'offer' || o.op === 'accept')) { self._signal(nx, 'leave', {}); return; } // #224: le cancelé la invitación
    if (g.state !== 'active') return; // offer/accept solo cuando ya estoy en la llamada
    if (o.op === 'hold' || o.op === 'unhold') { // #222: el otro puso la llamada de grupo en espera (está en otra)
      var hl = g.legs.get(nx); if (hl) { hl.peerHeld = o.op === 'hold'; hl.lastRx = Date.now(); console.log('[GCALL] ' + nx + (hl.peerHeld ? ' te puso en espera' : ' volvió')); }
      self._set(null); return;
    }
    // Auditoría 23-11 (G-O4): abrir un tramo (offer/accept) solo quien está en la llamada, o quien entra TARDE (lo agregó otro: los
    // demás aún no lo tienen en su lista) y lo prueba con la clave de la llamada, que solo da con la invitación alguien de dentro (la
    // señal va cifrada E2E y solo a quien ya la tiene). Antes cualquier contacto con el id de la llamada se metía sin invitación.
    if ((o.op === 'offer' || o.op === 'accept') && !g.roster.has(nx) && !(o.op === 'offer' && typeof o.k === 'string' && !!g.key && (o.k === g.key || (self._prevKeyFor(nx) && o.k === g.prevKey && !self._salioConPrev(nx)))) ) {
      console.warn('[GCALL] ' + o.op + ' de ' + nx + ' descartado: no está en la llamada'); return;
    }
    g.roster.add(nx);
    if (o.op === 'offer' || o.op === 'accept') self._lkSigIn(nx, o); // S1b
    var l = self._leg(nx);
    var was = l.state;
    if (o.op === 'offer') { // el otro abre el par conmigo → acepto y el tramo queda activo
      self._signal(nx, 'accept', {}); l.state = 'active'; l.opened = true;
    } else if (o.op === 'accept') {
      l.state = 'active'; l.opened = true;
    }
    if (was !== 'active' && l.state === 'active') { imagenDeCero(l); l.rxw = null; l.rxk = null; l.lkOk = false; l.peerLk = false; l.lkStrict = undefined; l.lkBad = false; self._legUp(); } // #224 · S1: tramo (re)abierto: su nº y su llave empiezan de nuevo
    if (g.held && (o.op === 'offer' || o.op === 'accept')) self._signal(nx, 'hold', {}); // el que entra con la llamada en espera
    self._set(null);
  }

  // 3100 (dueño 15-11: «agregué otro dispositivo, nunca le apareció o nunca aceptó, entonces quedó ahí»; S24 14-11 16:15–16:19):
  // la llamada pasa a activa con el primero que contesta y el que no contestaba quedaba «Conectando…» para siempre. Cada invitado
  // tiene los mismos 45 s que la llamada entera: si no entra, «No contestó» y sale (si no queda nadie, la llamada termina).
  // #221: ¿la invitación viene de «Agregar» en una llamada 1-a-1 que tenía de verdad con ese contacto? La que sigue en curso (su
  // «colgar» aún no llegó) o la que terminó hace menos de GUPGRADE_MS. Con cualquier otro id o contacto, suena como siempre.
  // 3216 («Unir», dueño 17-11): también la llamada que YO le estoy haciendo y todavía le suena (él la une a la que tenía: entro sin que
  // conteste). liveOnly (ul en la invitación de «Unir»): solo la que sigue en curso; si ya la colgué, la invitación suena como siempre.
  // video: si ESA llamada era de vídeo (la de grupo no me enciende la cámara si era de voz); wasActive: veníamos hablando.
  _upgradeFrom(nx, id, liveOnly) {
    var b = this.ble, lanes = [b && b.calls, b && b.calls2], now = Date.now();
    for (var i = 0; i < lanes.length; i++) {
      var l = lanes[i]; if (!l) continue;
      var c = l.call;
      if (c && c.id === id && _nid(c.nx) === nx && (c.state === 'active' || (c.state === 'calling' && c.dir === 'out'))) return { live: true, lane: l, video: !!c.video, wasActive: c.state === 'active' };
      var e = l.lastEnded;
      if (!liveOnly && e && e.id === id && _nid(e.nx) === nx && e.active && now - e.at < GUPGRADE_MS) return { live: false, lane: l, video: e.video, wasActive: true };
    }
    return null;
  }

  // 3216: «abrir tramo» de una llamada de grupo cuya invitación aún no me llegó: se guarda GPARK_MS; si llega, se contesta al entrar
  // (como los de 3106); si no, «me voy» (lo de siempre)
  _park(nx, gid, o) {
    var self = this, p = self._parked = self._parked || new Map(), k = gid + '|' + nx;
    if (p.has(k)) return;
    (self._parkO = self._parkO || {})[k] = o; // SEG-PQ2: lo que traía (su parte de la llave del tramo)
    p.set(k, setTimeout(function() { p.delete(k); delete self._parkO[k]; if (!self.gc || self.gc.gid !== gid) self._signal(nx, 'leave', { gid: gid }); }, GPARK_MS));
  }
  _unpark(gid) {
    var self = this, g = self.gc, p = self._parked; if (!g || !p) return;
    p.forEach(function(tm, k) {
      var i = k.lastIndexOf('|'); if (k.slice(0, i) !== gid) return;
      clearTimeout(tm); p.delete(k); var o = self._parkO[k]; delete self._parkO[k];
      var px = k.slice(i + 1); if (g.roster.has(px)) { (g.earlyOffers = g.earlyOffers || new Set()).add(px); self._lkSigIn(px, o); }
    });
  }

  _inviteTimeout(nx) {
    var self = this, g = self.gc; if (!g) return;
    var gid = g.gid;
    setTimeout(function() {
      var gg = self.gc, l = gg && gg.gid === gid && gg.legs.get(nx);
      // (#224: también el que entró y se quedó esperando a uno que nunca llegó —«offering»/«waiting»—)
      if (!l || (l.state !== 'inviting' && l.state !== 'offering' && l.state !== 'waiting') || gg.state !== 'active') return; // sin contestar nadie, la cierra el temporizador general
      if (l.noRoute) return; // v2: otro lo oye (está en la llamada) pero no hay puente: sigue como «Sin ruta con X»
      l.state = 'noanswer';
      gg.roster.delete(nx);
      (gg.salio = gg.salio || {})[nx] = gg.keyEp || 0; // S6 r2 (validador): también quien no contestó ya tiene la llave de la invitación (ver _salioConPrev)
      console.log('[GCALL] ' + nx + ' no contestó: sale de la llamada');
      self._set(null);
      if (gg.roster.size <= 1 || !self._alive(true)) self._finish('empty');
      else self._rekeyIfMine(); // P2·S2 #4 (CONF c3): conoce la llave VIGENTE (iba en la invitación): rota como cancelar/salir, el menor id vivo
    }, window.NEXO_GCALL_RING_MS || GRING_MS);
  }

  // Cola 13-12, paso 2: «via» (tramo mío) dice que estos se fueron; si a alguno solo lo oía a través de él, sale como «Salió»
  // (no «Sin señal»: su «me voy» no me llega porque entre él y yo la señal no pasa)
  _leftVia(via, list) {
    var self = this, g = self.gc; if (!g) return;
    list.forEach(function(x) {
      x = _nid(x); var ol = g.legs.get(x);
      if (!ol || ol.via !== via.nx || (ol.state !== 'relay' && ol.state !== 'lost') || !g.roster.has(x)) return;
      console.log('[GCALL] ' + x + ' salió (me lo dice ' + via.nx + ', que hacía de puente)');
      self._dropLeg(x);
    });
  }

  // S6 / R-6 (c, diseño APROBADO 15-12 15:44): la llave común se ROTA cuando sale alguien (Signal/SFrame: el que salió no sigue dentro).
  // La rota el menor NEXO ID vivo del roster (si el creador ya no está, el siguiente, sin depender de nadie); la nueva viaja por la señal
  // 1-a-1 (la misma E2E que lleva la llave en 'invite') y cada quien confirma con 'rekeyok'. Sin confirmar se REINTENTA (cada 3 s, 15 veces)
  // y no corta a nadie: la llave anterior se sigue aceptando a quien no ha confirmado hasta REKEY_PEND_MS (60 s); a los demás, REKEY_GRACE_MS (4 s).
  // Con llave de tramo (lkOk) la común ya no se acepta de todos modos: esto cierra la ventana «weak» y las llamadas con tramos sin lk.
  // S6 r2 (validador 18:10): quien COLGÓ conoce la llave que se rota por su salida: su 'offer' con esa llave (prevKey) no lo vuelve al roster.
  // g.salio[X] = época (keyEp) en que salió; prevKey es de la época keyEp-1: la conocía si salió en esa época o después. Con la llave actual
  // (g.key) sí vale: solo la da una invitación nueva.
  _salioConPrev(nx) {
    var g = this.gc, e = g && g.salio && g.salio[nx]; return e !== undefined && e >= (g.keyEp || 0) - 1;
  }
  _prevKeyFor(nx) {
    var g = this.gc; if (!g || !g.prevCrypto) return null; var now = Date.now();
    if (now < (g.prevUntil || 0) || (g.rekeyPend && g.rekeyPend[nx] && now < (g.prevMax || 0))) return g.prevCrypto;
    return null;
  }
  _rekeyIfMine(forzar) {
    var self = this, g = self.gc, me = self._nidSelf(); if (!g || g.state !== 'active' || !g.cryptoKey) return;
    var vivos = Array.from(g.roster).filter(function(x) { return x === me || (g.legs.get(x) && g.legs.get(x).state !== 'gone'); }).sort();
    if (vivos.length < 2 || (!forzar && vivos[0] !== me)) return; // forzar = respaldo escalonado (CAMBIOS 16:30)
    var key = _hex(32), ep = (g.keyEp || 0) + 1, gid = g.gid;
    self._importKey(key).then(function(k) {
      if (!self.gc || self.gc.gid !== gid || self.gc.keyEp >= ep) return;
      self._swapKey(key, k, ep, vivos.filter(function(x) { return x !== me; }), me);
      var send = function(left) {
        var g2 = self.gc; if (!g2 || g2.gid !== gid || g2.keyEp !== ep || !g2.rekeyPend) return;
        Object.keys(g2.rekeyPend).forEach(function(nx) { if (g2.roster.has(nx)) self._signal(nx, 'rekey', { k: key, ep: ep }); else delete g2.rekeyPend[nx]; });
        if (left > 0 && Object.keys(g2.rekeyPend).length) setTimeout(function() { send(left - 1); }, REKEY_RETRY_MS);
      };
      send(REKEY_TRIES);
    }).catch(function() {});
  }
  _swapKey(hex, k, ep, pend, from) {
    var g = this.gc, now = Date.now(); if (!g) return;
    g.prevCrypto = g.cryptoKey; g.prevKey = g.key; g.prevUntil = now + REKEY_GRACE_MS; g.prevMax = now + REKEY_PEND_MS;
    g.cryptoKey = k; g.key = hex; g.keyEp = ep; g.keyFrom = from || this._nidSelf(); g.rekeyPend = {};
    (pend || []).forEach(function(x) { g.rekeyPend[x] = true; });
    console.log('[GCALL] Llave común nueva (época ' + ep + '): salió alguien; la anterior vale ' + (REKEY_GRACE_MS / 1000) + ' s (' + (pend || []).length + ' por confirmar)');
  }
  _onRekey(nx, o) {
    var self = this, g = self.gc; if (!g || g.state !== 'active' || !g.roster.has(nx)) return; // de quien no está en la llamada, nada
    var ep = Number(o.ep);
    if (typeof o.k !== 'string' || !/^[0-9a-f]{64}$/.test(o.k) || !(ep >= 1 && ep < 1e6)) return;
    // CAMBIOS 16:30: acepta una época MAYOR de cualquiera del roster (el menor puede estar muerto sin haber dicho «me voy»: el respaldo
    // escalonado rota otro); quien no es del roster no cuenta (arriba). Misma época con otra llave: gana el menor id.
    var me = self._nidSelf();
    // CAMBIOS 16:02 (b): dos rotadores a la vez en la misma época (dos veían distinto el roster): gana el MENOR id; yo cedo si soy mayor
    // CAMBIOS 16:37: comparo con QUIEN DIO la llave que tengo (g.keyFrom; yo si la roté), no con mi id: un tercero no cambia lo ya acordado por otro menor
    var cedo = ep === (g.keyEp || 0) && g.key !== o.k && nx < (g.keyFrom || me);
    if (!cedo && ep <= (g.keyEp || 0)) { if (ep === g.keyEp && g.key === o.k) self._signal(nx, 'rekeyok', { ep: ep }); return; } // repetido: solo confirmar
    var gid = g.gid;
    self._importKey(o.k).then(function(k) {
      if (!self.gc || self.gc.gid !== gid || (ep <= (self.gc.keyEp || 0) && !cedo)) return;
      self._swapKey(o.k, k, ep, [], nx); self.gc.prevUntil = Date.now() + REKEY_GRACE_MS * 2; // quien recibe da más margen (otros aún usan la anterior)
      self._signal(nx, 'rekeyok', { ep: ep });
    }).catch(function() {});
  }

  _dropLeg(nx) {
    var g = this.gc; if (!g) return;
    var l = g.legs.get(nx); if (l) l.state = 'gone';
    this._p2pClose(nx); // F12: su conexión directa se cierra con el tramo
    try { var mk0 = this._mk && this._mk(); if (mk0) { ['lkeys', 'lkr', 'lkf'].forEach(function(k) { if (mk0[k]) delete mk0[k][nx]; }); } this._lsOlvida(nx); } catch (eK) {} // F12 (CONF k2): su llave de tramo se borra
    (g.salio = g.salio || {})[nx] = g.keyEp || 0; // S6 r2: salió en esta época (ver _salioConPrev)
    g.roster.delete(nx);
    this._vForget(nx); // CAMBIOS 07:10 punto 3: su nº se olvida (al volver trae época nueva; lo de antes no entra)
    [g.relWin, g.bl, g.bbad].forEach(function(m) { if (m) Object.keys(m).forEach(function(k) { if (k.split('>')[0] === nx) delete m[k]; }); });
    if (g.bflow) Object.keys(g.bflow).forEach(function(k) { if (k.split('>')[0] === nx) delete g.bflow[k]; }); // (revisora: sin datos de su época anterior)
    if (g.bsel) delete g.bsel[nx];
    (g.leftAt = g.leftAt || {})[nx] = Date.now(); // cola 13-12, paso 2: va en mi estado 'l' (a quien lo oía a través de mí)
    if (g.relaying && Object.keys(g.relaying).some(function(k) { return k.split('>')[0] === nx; })) this._sendStateAll(); // ya, no en 2 s
    if (g.hub && g.hub.drop) try { g.hub.drop(nx); } catch (e) {} // #128 inc.2: liberar el decodificador del que se fue
    this._set(null);
    this._rekeyIfMine(); // S6 R-6 (c): salió alguien → llave común nueva (la rota el menor id vivo)
    // CAMBIOS 16:30: si el menor id murió SIN decir «me voy» no rota nadie → respaldo escalonado: el puesto N del roster rota a los 5 s × N
    // si aún no llegó una llave nueva (el menor vivo normal ya la mandó antes; si dos rotan a la vez gana el menor id)
    (function(self, g0) { var me0 = self._nidSelf(), pos = Array.from(g0.roster).sort().indexOf(me0), ep0 = g0.keyEp || 0;
      if (pos >= 1) setTimeout(function() { if (self.gc === g0 && (g0.keyEp || 0) === ep0) self._rekeyIfMine(true); }, REKEY_RESP_MS * pos); })(this, g);
    // si no queda nadie vivo, terminar
    if (g.roster.size <= 1 || (g.startedAt && !this._alive(false))) this._finish('empty'); // (3152: el que invitó se fue y nadie más entró: fin)
  }

  _finish(why) {
    var self = this, g = self.gc; if (!g) return;
    if (g.screen) self._screenStop('colgó'); // la captura de pantalla no sigue tras colgar
    clearTimeout(self._ringTimer); clearInterval(self._watch); clearInterval(self._btick);
    if (g.hub && g.hub.stop) try { g.hub.stop(); } catch (e) {}
    self._markDead(g.gid);
    g.legs.forEach(function(l, nx) { self._p2pClose(nx); }); // F12: todas sus conexiones directas (solo las del grupo)
    if (g.startedAt) try { callPowerEnd(g, (Date.now() - g.startedAt) / 1000, 'de grupo'); } catch (eP) {} // COLA 7
    if (g.gasto) console.log('[GCALL] Datos de la llamada (' + Math.round((Date.now() - (g.startedAt || Date.now())) / 1000) + ' s): ' + gastoTexto(g.gasto)); // F-141
    self.gc = null;
    var c1 = self.ble && self.ble.calls && self.ble.calls.call; if (!(c1 && c1.video && c1.state === 'active')) _pipGC(false); // 3155
    if (self.ble && typeof self.ble._afterCallRadio === 'function') { try { self.ble._afterCallRadio(); } catch (e) {} } // 3058: sale lo que esperó a colgar
    if (self.ble && typeof self.ble._resumeLoneCall === 'function') { try { self.ble._resumeLoneCall(); } catch (e) {} } // #222: la que quedó en espera vuelve
    _emit('nexo:gcall', null);
    // #130 (dueño 31-10): al cortarse, la pantalla da «Volver a llamar» y vuelve al chat del grupo (como la 1-a-1). Se
    // mandan el chat del grupo (si se llamó desde uno) y los miembros, para rehacer la llamada.
    _emit('nexo:gcallEnded', { gid: g.gid, why: why, chatId: g.chatId || '', cg: g.cg || g.chatId || '', host: g.host || '', video: !!g.video, members: Array.from(g.roster) });
    console.log('[GCALL] fin (' + why + ') ' + g.gid);
  }
}

// helpers locales (calls.js no los exporta)
function _fromHexGC(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
function _b64GC(u8) { var s = ''; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function _unb64GC(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }

installBridge(GroupCall.prototype); installMark(GroupCall.prototype); // v2: _bridgeTick, _planBridges, _bridgeServe… (gcall_bridge.js)
export function createGroupCall(ble, mediaHubFactory) { return new GroupCall(ble, mediaHubFactory); }
