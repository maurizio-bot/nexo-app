/**
 * calls.js v1.0 (ronda 2758, plan del dueño punto 16) — Llamadas de voz.
 * Solo con enlace directo: el mismo Wi-Fi / Wi-Fi Direct (enlace lan:) o Bluetooth a alcance (no por Jump ni por
 * internet: el retraso no sirve para hablar).
 *  - Señalización por el chat (cifrada de extremo a extremo como cualquier mensaje, no se guarda ni se muestra):
 *      { type:'nexo_call', op:'offer'|'accept'|'reject'|'busy'|'end', id, ts, k (solo en offer: clave de la llamada), co }
 *  - Voz: paquetes de ~100 ms (call_media.js: Opus con WebCodecs, o μ-law si el teléfono no tiene Opus), cifrados con la
 *    clave de esa llamada (AES-GCM; datos asociados: id|sentido|nº) y enviados directos como paquete de control:
 *      { type:'vf', c:id, s:nº, d:base64(iv + cifrado) }
 *  - Llamada sin contestar en 45 s: perdida. Sin voz del otro durante 12 s: se corta.
 * Al terminar queda una línea en el chat ("📞 Llamada · 1:23", "📞 Llamada perdida").
 * Videollamada (plan punto 17): la misma llamada con v:1 en la oferta y, además de la voz, vídeo VP8 (call_media.js)
 * en paquetes { type:'vf', k:'v', … } solo por el mismo Wi-Fi (por Bluetooth no cabe); si el Wi-Fi se pierde en plena
 * videollamada, el vídeo se para y la voz sigue por Bluetooth.
 */
import { porSat } from '../net/satelite.js'; import { t } from './i18n.js'; import { mudoLlega, mudoSale, mudoEmpieza } from './call_mudo.js';
import { ocultoMudo, ocultosListos } from './chats_ocultos.js'; // D-11
import { elegir } from '../core/ruta/elegir.js'; // 07-12 (C1): por qué camino va la llamada lo decide el mando único
import { createCallP2P } from './call_p2p.js';
import { crearVozBt, videoBtOn, mezclaLee } from './voz_bt.js'; // la voz por un Bluetooth que no da para tanto
import { miraTamano } from './call_chico.js'; // F-141: decirle al otro que lo veo en miniatura
import { vfPack, vfUnpack, gastoSuma, gastoCamino, gastoTexto, crearOrden, crearGuarda, pideTexto, V_PIDE_MS } from './vf_bin.js'; // F-141: paquetes en binario por la directa y cuenta de lo gastado; F-232
import { callPowerStart, callPowerTick, callPowerEnd } from './call_power.js'; // 3256: batería, temperatura y tiempo de la llamada en el diagnóstico
import { corta } from './corta.js'; // F-167
import { claveDiag, tocaDiag } from './call_ritmo.js'; // F-210: el diagnóstico, una tanda por minuto o cuando algo cambia
import { sumaTramas, tramasTexto } from './call_tramas.js'; // F-126

var RING_MS = 45000;
var NOREACH_MS = 15000; // P2·F2: sin 'ring' del otro en esto → «No le llega» (la llamada sigue sonando hasta RING_MS)
var SILENCE_MS = 12000;
// #dueño (internet): en una llamada activa, 15 s sin recibir nada → se corta; antes de eso, aviso de «Reconectando…».
var RECONNECT_MS = 15000;
var WEAK_MS = 4000;
// Ronda 2768: solo para ofertas muy viejas; si una reciente sigue viva lo dice el que llama al recibir 'ring' (antes, con
// el reloj del otro más de 60 s adelantado, nunca sonaba)
export var OFFER_MAX_AGE_MS = 600000;
var DEAD_MS = 180000;
var P2P_RETRY_MS = 60000;   // conexión directa que no se pudo / se cortó: se vuelve a probar al minuto (la red pudo cambiar)
// 3156 (diagnóstico S24/S23 3073 16-11 11:12: videollamada directa por internet; el S23 pasó de Wi-Fi a datos, la conexión directa
// se cayó, los relés tardaron en volver y a los 15 s los dos la dieron por perdida): una llamada por internet o que cambió de red
// aguanta «Reconectando…» hasta RECONNECT_NET_MS; la conexión directa se rehace enseguida (P2P_QUICK_MS) por la red nueva y,
// mientras, sigue por los relés en cuanto vuelven. Como WhatsApp: un cambio de red no corta la llamada.
var RECONNECT_NET_MS = 30000;
var P2P_QUICK_MS = 3000, P2P_QUICK_MAX = 6;

var DIAG_EVERY_MS = 5000;

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
// E4: los caminos en rango MALO con ese contacto ({ lan, ble, p2p, net }); sin medida, ninguno (función suelta: _link se usa también sin
// la clase completa, mandounico.js)
function _porAware(ble, nx) { var k = ble && ble.caminos; return !!(k && k.enlace && k.enlace.va(nx)); } // F-38: ¿el enlace local va por Wi-Fi Aware?
function _malosDe(ble, nx) {
  var cal = ble && ble.calidad, m = {};
  if (!cal || typeof cal.malo !== 'function') return m;
  ['lan', 'ble', 'p2p', 'net'].forEach(function(k) { try { if (cal.malo(nx, k)) m[k] = true; } catch (e) {} });
  return m;
}
function _emit(name, detail) { try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} }
// #dueño 01-11: avisar al nativo que hay (o dejó de haber) una VIDEOLLAMADA activa, para que al irse de la app con el
// gesto de inicio entre en Picture-in-Picture (miniatura flotante) sin cortar audio/vídeo.
function _plug() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
var SCREEN_LONG = 960, SCREEN_FPS = 5; // compartir pantalla: lado largo de la imagen (las letras se leen) y como mucho 5 por segundo
// 3278 (dueño 22-11: la voz de la llamada se regula con «volumen de llamada» y lo de la otra app con «multimedia»): el nativo dice el
// USO de cada sonido activo del teléfono; queda en el diagnóstico (no se puede comprobar en el simulador).
function _outDiag() {
  try {
    var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
    if (!p || typeof p.callOut !== 'function') return;
    Promise.resolve(p.callOut()).then(function(r) {
      if (!r || r.voice == null) return;
      console.log('[CALL] Salida de sonido del teléfono: ' + r.voice + ' por «llamada», ' + r.media + ' por «multimedia»' + (r.other ? ', ' + r.other + ' de otro tipo' : '') + ' (de todas las apps); volumen de llamada ' + r.volCall + ', multimedia ' + r.volMedia + '; modo ' + r.mode + '; foco de audio: ' + (r.focus || '—') + (r.held ? '; RETENIDA por llamada telefónica' : '')); // i18n-ok: registro
    }).catch(function() {});
  } catch (e) {}
}
function _pipActive(on) { try { var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; if (p && typeof p.setPipActive === 'function') p.setPipActive({ on: !!on }); } catch (e) {} }
// #dueño 02-11 (ConnectionService parte 2): avisar al nativo del ciclo de vida de la llamada SALIENTE para que Telecom la
// trate como una llamada real (convivencia con una llamada del teléfono, mandos del coche/auriculares/reloj, foco de
// audio). op: 'out' al empezar a llamar, 'active' cuando el otro contesta, 'end' al terminar. Best-effort: si el nativo
// no está o Telecom falla, NEXO llama EXACTAMENTE igual que hasta ahora. La ENTRANTE la registra el nativo sola (parte 1).
function _telecom(op, extra) { try { var p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; if (p && typeof p.telecom === 'function') p.telecom(Object.assign({ op: op }, extra || {})).catch(function () {}); } catch (e) {} }
function _hex(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function _fromHex(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
function _b64(u8) { var s = ''; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function _unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }

export function parseCallSignal(content) {
  if (typeof content !== 'string' || content.indexOf('"nexo_call"') < 0) return null;
  try { var o = JSON.parse(content); return o && o.type === 'nexo_call' && typeof o.id === 'string' && /^[a-z0-9]{6,40}$/.test(o.id) ? o : null; } catch (e) { return null; }
}

export class Calls {
  constructor(ble, mediaFactory, opts) {
    this.ble = ble;
    // #220 fase 2 (dueño 15-11: «se pueden hacer dos videollamadas o dos llamadas al mismo tiempo y nada más»): la SEGUNDA
    // llamada 1-a-1 es otra instancia (lane 2) con sus propios avisos ('nexo:call2') y su mitad de pantalla (calls2_ui.js)
    this.lane = (opts && opts.lane) === 2 ? 2 : 1;
    this._ev = this.lane === 2 ? 'nexo:call2' : 'nexo:call';
    this.mediaFactory = mediaFactory;   // (opts) => media (call_media.js); se puede cambiar (pruebas)
    this.call = null;                   // { id, nx, dir:'out'|'in', state, key, startedAt, ... }
    this.stats = { sent: 0, got: 0, bad: 0 };
    this._dead = new Map(); // ronda 2768: ids de llamadas ya terminadas (aquí o según el otro): no vuelven a sonar
    // Dueño 13-11 («directo por defecto»): por internet, conexión DIRECTA entre los dos teléfonos (call_p2p.js, WebRTC)
    var self = this;
    // 3156: cambio de red del teléfono (Kotlin watchDefaultNetwork → onNetChange), para la llamada en curso
    try { var plN = _plug(); if (plN && typeof plN.addListener === 'function') plN.addListener('onNetChange', function(ev) { try { self._onNetChange(ev); } catch (e) {} }); } catch (e) {}
    this.p2p = createCallP2P({
      signal: function(nx, o, rep) { var c = self.call; if (c && c.nx === nx) return self._signal(nx, 'rtc', o, rep); }, // F-76: resuelve false si no salió (call_p2p la repite)
      trickle: function(nx) { var c = self.call; return !!(c && c.nx === nx && c.peerTr); }, // P2·F2: el otro anunció tr en su 'ring'
      onMessage: function(nx, str) { var pk = null; try { pk = JSON.parse(str); } catch (e) {} if (pk && pk.type === 'vf') self.onFrame(pk, 'p2p:' + nx); },
      onBin: function(nx, buf) { var x = vfUnpack(buf); if (x) self.onFrame(x.p, 'p2p:' + nx, x.raw); },
      onOpen: function(nx) { var c = self.call; if (c && c.nx === nx) { c.p2pOk = true; self._set({ direct: true }); } },
      // F-76b: servidor de paso, solo en la llamada de dos (en grupo no: cada tramo gastaría el suyo)
      turn: { pide: function() { var n = self.ble && self.ble.net; return n && typeof n.turnPide === 'function' ? n.turnPide() : null; }, fin: function(u) { var n = self.ble && self.ble.net; if (n && typeof n.turnFin === 'function') n.turnFin(u); } },
      onDown: function(nx, why, was, paso) {
        var c = self.call; if (!c || c.nx !== nx) return;
        c.p2pOk = false;
        // 3156: se cortó una que funcionaba (o la llamada está en apuros): otra vez enseguida, unas pocas veces; si nunca abrió, al minuto
        if (was) c.netTrouble = true;
        var quick = (was || c.netTrouble) && (c.p2pQuick = (c.p2pQuick || 0) + 1) <= P2P_QUICK_MAX;
        c.p2pRetryAt = Date.now() + (quick || paso ? P2P_QUICK_MS : P2P_RETRY_MS); // paso: ya mismo, con el servidor de paso
        self._set({ direct: false });
      },
      // «Usar Tor siempre» (Ajustes) = no quiero que vean mi IP: sin conexión directa
      privacy: function() { var n = self.ble && self.ble.net; return !!(n && typeof n.torManual === 'function' && n.torManual()); }
    });
  }
  // ¿Probar la conexión directa por internet? (la abre el que llama; el otro contesta su oferta)
  _p2pTick(c) {
    var p2p = this.p2p, ble = this.ble;
    if (!c || c.state !== 'active' || c.dir !== 'out' || !p2p || !p2p.enabled() || p2p.ready(c.nx) || p2p.trying(c.nx)) return;
    if (Date.now() < (c.p2pRetryAt || 0)) return;
    var lan = ble && ble.lan && typeof ble.lan.canReach === 'function' && ble.lan.canReach(c.nx); // F-255 (dueño 28-12): por Aware o Wi-Fi Direct, igual que por el Wi-Fi: si va bien, no gasta datos
    var net = ble && ble.net && typeof ble.net.canReach === 'function' && (typeof ble._netLlego === 'function' ? ble._netLlego(c.nx) : ble.net.canReach(c.nx));
    if ((lan && !this._flojo(c)) || !net) return; // misma Wi-Fi BUENA: ya va directo (E4: floja, se prepara); sin internet con él: nada
    p2p.start(c.nx);
  }
  // 3156: la red del teléfono cambió (Wi-Fi ↔ datos) en plena llamada: la conexión directa vieja ya no sirve. El que llama la rehace
  // ya por la red nueva; el que recibe le pide que la rehaga ('rtc' again: le llega en cuanto la red nueva tiene salida)
  _onNetChange(ev) {
    var c = this.call, t = String((ev && ev.type) || '');
    if (!c || c.state !== 'active' || t === 'none') return;
    c.netTrouble = true; c.p2pQuick = 0;
    console.log('[CALL] Cambio de red en la llamada (' + t + '): rehago la conexión directa; aguanta «Reconectando…» hasta ' + Math.round(RECONNECT_NET_MS / 1000) + ' s');
    if (this.p2p && (this.p2p.ready(c.nx) || this.p2p.trying(c.nx))) { this.p2p.close(c.nx); c.p2pOk = false; this._set({ direct: false }); }
    if (c.dir === 'out') c.p2pRetryAt = 0;
    else this._signal(c.nx, 'rtc', { t: 'again' });
  }
  _markDead(id) { var now = Date.now(), d = this._dead; d.set(id, now); d.forEach(function(t, k) { if (now - t > DEAD_MS) d.delete(k); }); }
  _ignored(nx, why, o, mid) { _emit('nexo:callIgnored', { nx: nx, why: why, video: !!(o && o.v === 1), offerMid: mid || '' }); }
  // Ronda 2768: la oferta de una llamada que terminó no sigue saliendo (en cola, a medias o reintentándose). Antes podía
  // llegar más tarde, incluso tras reiniciar la app: "Llamada perdida" y un "Mensaje nuevo" que no existía
  _dropOffer(mid) {
    var ble = this.ble, ack = ble && ble.ackSystem;
    if (!mid || !ble) return;
    if (ble._pendingMessageQueue) ble._pendingMessageQueue.forEach(function(q, k) { var f = q.filter(function(it) { return it.messageId !== mid; }); if (f.length !== q.length) ble._pendingMessageQueue.set(k, f); });
    if (!ack) return;
    var st = ack.outgoingStreams && ack.outgoingStreams.get(mid);
    if (st && !st.aborted) { st.abort(); ack.outgoingStreams.delete(mid); }
    var pa = ack.pendingAcks && ack.pendingAcks.get(mid);
    if (pa) { clearTimeout(pa.timer); ack.pendingAcks.delete(mid); }
  }

  // ¿Se puede llamar ahora? Devuelve el id del enlace directo (lan:nx o la dirección Bluetooth) o null
  // Wi-Fi solo si el enlace está arriba ahora (para los mensajes lan.js lo mantiene un rato tras un corte esperando a que
  // vuelva; en una llamada eso es silencio). preferBle: la voz del otro dejó de llegar por Wi-Fi → Bluetooth si está listo
  _link(nx, preferBle, sinLan) { // sinLan (call_mudo.js): el Wi-Fi está mudo y hay conexión directa
    var ble = this.ble;
    if (!ble) return null;
    var bt = typeof ble._bleReadyFor === 'function' ? ble._bleReadyFor(nx) : null; // conexión Bluetooth lista (no lan:/net:)
    var q = ble.lan && typeof ble.lan.quality === 'function' ? ble.lan.quality(nx) : null;
    var wifi = ble.lan && typeof ble.lan.canReach === 'function' && ble.lan.canReach(nx) && q && q.up;
    // 07-12 (C1): el ORDEN lo decide elegir() (src/core/ruta/elegir.js, tipo 'call': Wi-Fi > conexión directa por internet > Bluetooth >
    // relés); aquí solo se dan los hechos y se traduce su carril al enlace. Dueño 13-11: la conexión DIRECTA por internet (WebRTC) lleva voz
    // y vídeo con calidad de Wi-Fi. #dueño: sin enlace directo, por INTERNET (relés): la llamada funciona aunque no estén cerca ni en el mismo
    // Wi-Fi y se mantiene si se cae el Bluetooth/Wi-Fi (failover: _sendFrame reelige cada vez). preferBle: con Bluetooth, el Wi-Fi no cuenta.
    var net = !!(ble.net && typeof ble.net.canReach === 'function' && (typeof ble._netLlego === 'function' ? ble._netLlego(nx) : ble.net.canReach(nx)));
    // E4 (07-12, CAMBIO_CAMINOS_PLAN; M11d/C8): la CALIDAD medida de cada camino entra como hecho `malo` (calidad_live: el peor entre lo mío
    // y lo que me dijo él con «cq», así los DOS teléfonos cambian a la vez): elegir() salta el camino en MALO mientras haya otro listo que no
    // lo esté (todos malos → el de siempre). La llamada no se corta: cada trama vuelve a preguntar (_sendPacket) y el otro acepta la voz por
    // cualquier camino. Lo de antes (preferBle: «la voz del otro dejó de llegar por Wi-Fi») sigue como red de seguridad.
    // F-255 (dueño 28-12): el enlace por Wi-Fi Aware o Wi-Fi Direct va como el Wi-Fi local; la directa por internet, solo si él va mal
    var malos = _malosDe(ble, nx), p2p = !!(this.p2p && this.p2p.ready(nx));
    var e = elegir({ lan: !!wifi, p2p: p2p, ble: !!bt, net: net, sin: sinLan || (preferBle && bt) ? 'lan' : undefined, malo: malos }, 'call'), c = e.orden[0];
    this._ultElegir = e;
    return c === 'lan' ? 'lan:' + nx : c === 'p2p' ? 'p2p:' + nx : c === 'ble' ? bt : c === 'net' ? 'net:' + nx : null;
  }
  _porAware(nx) { return _porAware(this.ble, nx); }
  // E4: por qué camino salen de verdad las tramas de la llamada; cada cambio queda en el diagnóstico (y cuántos hubo)
  _notaCamino(c, link) {
    var k = /^lan:/.test(link) ? 'lan' : /^p2p:/.test(link) ? 'p2p' : /^net:/.test(link) ? 'net' : 'ble';
    if (c.camino === k) return;
    var antes = c.camino, e = this._ultElegir;
    c.camino = k; if (k === 'lan') mudoEmpieza(c, Date.now());
    if (antes === 'lan') c.lanFueraAt = Date.now();
    if (!antes) return;
    c.cambiosCamino = (c.cambiosCamino || 0) + 1;
    console.log('[CALL] La llamada cambia de camino sin cortarse: ' + antes + ' → ' + k + (e && e.motivo ? ' (' + e.motivo + ')' : '') + ' · cambios ' + c.cambiosCamino); // i18n-ok: registro
    // F-19: lo que iba por el camino de antes pudo perderse: por el nuevo, primero una imagen completa (si no, el otro espera a la de cada 5 s)
    if (c.video && k !== 'ble' && c.media && typeof c.media.requestKey === 'function') c.media.requestKey();
  }
  // E4: «prepara en intermedio»: el camino de la llamada flojo (o el hueco sin voz) → se prepara otro ya (internet, Bluetooth, ruta Jump;
  // calidad.preparar, como mucho cada 30 s) y, por internet, la conexión directa aunque haya Wi-Fi (_p2pTick)
  _flojo(c) {
    var cal = this.ble && this.ble.calidad;
    if (!c || !c.camino || !cal || typeof cal.rangoDe !== 'function') return false;
    var r = null, h = null;
    try { r = cal.rangoDe(c.nx, c.camino); h = cal.rangoDe(c.nx, 'llamada'); } catch (e) {}
    return r === 'i' || r === 'm' || h === 'i' || h === 'm';
  }
  canCall(nexoId) { return !!this._link(_nid(nexoId)); }
  // Vídeo por Wi-Fi o por internet (por Bluetooth no cabe: solo voz). Permisivo para PODER iniciar la videollamada por
  // internet; los fotogramas de vídeo solo salen cuando el camino los soporta (_videoLinkOk): el audio va enseguida y el
  // vídeo aparece al establecerse Tor directo.
  // F-38 (dueño 27-12): sin Wi-Fi ni internet con él, la imagen puede ir por un enlace Wi-Fi Aware: la llamada suena YA por
  // Bluetooth y la imagen entra en cuanto el enlace está. Si no se puede abrir, no sale; si no se monta, sigue solo la voz y se avisa
  videoAbriendo(nexoId) { var k = this.ble && this.ble.caminos, e = k && k.enlace, nx = _nid(nexoId); return !!e && !this.canVideo(nx) && e.puedeVideo(nx); }
  _abreVideo(nx) {
    var self = this, k = self.ble && self.ble.caminos, e = k && k.enlace;
    return (e ? e.paraVideo(nx) : Promise.resolve(false)).then(function(ok) {
      if (!ok || !self.canVideo(nx)) throw new Error(t('call_no_video_wifi', 'Sin video: los teléfonos no lograron conectarse por Wi-Fi'));
    });
  }
  // Video chico por Bluetooth (video_bt.js; apagado). Lo que cabe en una escritura del enlace: con las de 20 bytes (MTU 23) no hay video
  _btCap(link) { var mtu = this.ble && typeof this.ble.getMtu === 'function' ? this.ble.getMtu(link) : 0; return mtu >= 247 ? Math.min(512, mtu - 3) - 7 - 28 - (this.call ? this.call.id.length : 20) - 48 : 0; } // 7 y 48: BinFrame y su cabecera; 28: iv y sello
  _btVideoOk(nx, c) { if (!videoBtOn()) return false; var l = this._link(_nid(nx)); return !!l && !/^(lan|net|p2p):/.test(l) && this._btCap(l) > 0 && (!c || /(^|,)vbt(,|$)/.test(String(c.peerCodecs || ''))); }
  // La mezcla de esta llamada si ahora toca (Bluetooth, videollamada, el otro la entiende y cabe); null = como siempre
  _mezcla(c, link) {
    var self = this;
    if (!c.video || c.held || c.vbtNo || !videoBtOn() || !/(^|,)vbt(,|$)/.test(String(c.peerCodecs || '')) || !(self._btCap(link) > 0)) return null;
    c.btLink = link;
    if (!c.vbt && !(Date.now() - c.vbtCarga < 5000)) { c.vbtCarga = Date.now(); import('./video_bt.js').then(function(M) {
      if (self.call !== c || c.vbt) return;
      c.vbtAro = M.mideAro(); c.vbtPinta = M.pintaAro; c.vbtJunta = M.juntaVideoBt(function(b, justa) { var rc = c.media && c.media.remoteCanvas; c.vbtAro.llega(Date.now(), rc && c.btVistaAt ? Math.max(rc.width, rc.height) : 0, justa); self.stats.gotV = (self.stats.gotV || 0) + 1; c.btVistaAt = Date.now(); if (c.held || !c.media || !c.media.playVideo) return false; c.media.playVideo(b); }, function() { var h = Date.now(); if (!c.held && h - (c.vPideAt || 0) >= V_PIDE_MS) { c.vPideAt = h; self._sendPacket(new Uint8Array([1]), 'k'); } });
      c.vbt = M.crearVideoBt({ cap: function() { return self._btCap(c.btLink); }, envia: function(b) { return Promise.resolve(self._sendPacket(b, 'm')).then(function(r) { if (r && c.vozBt) c.vozBt.atraso(r.atraso, Date.now()); return r; }); }, // y al aviso de señal débil
        camara: function() { var v = c.media && c.media.localVideo; return self.call === c && !c.held && !c.peerHeld && !c.cameraOff && !c.screen && !c.btNo && v && v.srcObject && v.readyState >= 2 && v.videoWidth ? (c.btVuelve && self._set({ btVuelve: false }), v) : null; },
        cambia: function(no) { c.btNo = no; c.btVuelve = !no; if (c.media && c.media.reposa) c.media.reposa(no); self._sendState(c); // btVuelve: mi recuadro, cuando ya haya imagen
          _emit(self._ev, self.state()); } });
    }).catch(function(e) { console.warn('[CALL] Video por Bluetooth: ' + (e && e.message)); }); }
    if (c.vbt) c.vbt.anda();
    return c.vbt || null;
  }
  /** ¿La imagen del otro llega por Bluetooth? (se ve en un recuadro: es chica) */
  btVista() { var c = this.call; return !!(c && c.btVistaAt && Date.now() - c.btVistaAt < 3000); }
  // F-251: cuenta CUALQUIER camino listo que no sea Bluetooth, no solo el que ahora lleva la voz (con Bluetooth cerca, la voz va por él aunque haya internet)
  canVideo(nexoId) { return !!this._link(_nid(nexoId)) && this._ultElegir.orden.some(function(x) { return x !== 'ble' && (x === 'lan' || !porSat()); }); } // F-39: por satélite, solo la voz
  // #dueño 01-11 (P1): ¿por este enlace pueden ir los FOTOGRAMAS de vídeo? Wi-Fi (lan:) siempre; internet (net:) solo si es
  // Tor DIRECTO (net.via==='tor'); por relés (15 fps los inundaría, segundos de retraso) o Bluetooth, no.
  _videoLinkOk(link, nexoId) {
    if (!link) return false;
    if (link.indexOf('lan:') === 0) return true; if (/^(p2p|net):/.test(link) && porSat()) return false; // F-39
    if (link.indexOf('p2p:') === 0) return true; // conexión directa por internet: vídeo siempre
    if (link.indexOf('net:') === 0) { var n = this.ble && this.ble.net; return !!(n && typeof n.via === 'function' && n.via(_nid(nexoId)) === 'tor'); }
    return false;
  }
  // Compartir pantalla parte 3: ¿la pantalla va en diapositivas? Cuando el vídeo no puede ir por el camino de ahora: por
  // Bluetooth (no cabe) y por internet por RELÉS sin Tor directo (dueño 13-11: «sí, manda las diapositivas también por relés»).
  // Por Wi-Fi y por Tor directo va el vídeo.
  _slidesLinkOk(link, nexoId) { return !!link && !this._videoLinkOk(link, nexoId) && !(/^(p2p|net):/.test(link) && porSat()); }
  _slidesLink(c) { return this._slidesLinkOk(this._link(c.nx), c.nx); }
  // Dueño 13-11 («sí, la cámara también en baja calidad por relés»): la cámara en imágenes pequeñas por relés. 3058 (diagnóstico
  // 07:28: videollamada por Wi-Fi, se apagó el Wi-Fi y la imagen del otro se quedó congelada): en una VIDEOLLAMADA que sigue por
  // Bluetooth, también por Bluetooth, más espaciadas (_camSlideMs: la voz va primero). Empezar una videollamada solo con Bluetooth
  // sigue sin poder (canVideo).
  _gastaDatos(nx) { var n = this.ble && this.ble.net; return /^p2p:/.test(String(this._link(nx))) && !(n && typeof n.bothWifi === 'function' && n.bothWifi(nx)); }
  _camSlidesLinkOk(link, nexoId) {
    if (!link || this._videoLinkOk(link, nexoId)) return false;
    var l = String(link);
    if (l.indexOf('net:') === 0) return !porSat();
    if (/^(lan|p2p):/.test(l)) return false;
    var c = this.call;
    return !!(c && c.video && !c.sinRed && c.nx === _nid(nexoId)); // F-38: empezada sin Wi-Fi ni internet, solo la voz hasta que vuelva el enlace (dueño 27-12)
  }
  // Cada cuánto una imagen de la cámara: por relés 2 s; por Bluetooth 4 s
  _camSlideMs(link, nx) {
    if (videoBtOn() && link && !/^(lan|net|p2p):/.test(String(link))) return Infinity; // por Bluetooth, video o nada: ninguna foto suelta (dueño 27-12)
    if (!link || String(link).indexOf('net:') !== 0) return this.call && this.call.vozBt && this.call.vozBt.apretado() ? 12000 : 4000; // sin hueco, la voz va primero
    var n = this.ble && this.ble.net; // F-76 (c): sin directa, una por segundo si los relés la aguantan
    return n && nx && typeof n.relesHolgados === 'function' && n.relesHolgados(nx) ? 1000 : 2000;
  }
  state() { return this.call ? Object.assign({}, this.call, { key: undefined, cryptoKey: undefined, media: undefined }) : null; }

  _set(o) {
    if (!this.call) return;
    Object.assign(this.call, o);
    _emit(this._ev, this.state());
  }

  _signal(nx, op, extra, rep) { // rep (F-76): { mid } para repetir la misma señal con su id; resuelve false si no salió
    var ble = this.ble, c = this.call;
    var o = Object.assign({ type: 'nexo_call', op: op, id: (c && c.id) || (extra && extra.id), ts: Date.now() }, extra || {});
    if (!ble || typeof ble.sendChatMessage !== 'function') return Promise.resolve();
    var mid = (rep && rep.mid) || ('cs' + _hex(6)); if (rep) rep.mid = mid;
    if (op === 'offer') { ble._callOut = ble._callOut || new Set(); ble._callOut.add(mid); if (c) c.offerMid = mid; }
    // 3089 (punto débil: «con la app cerrada el aviso dice "Llamada" también en videollamada»): la oferta de VIDEOllamada lleva por
    // fuera cv:1 (como cl:1), para que el nativo del otro diga «Videollamada entrante» sin poder descifrar la señal
    if (op === 'offer' && c && c.video) { ble._callVideoOut = ble._callVideoOut || new Set(); ble._callVideoOut.add(mid); if (ble._callVideoOut.size > 50) ble._callVideoOut.delete(ble._callVideoOut.values().next().value); }
    // Ronda 2760: las señales (salvo la llamada entrante) no son mensajes: sin aviso en el otro teléfono
    if (op !== 'offer') { ble._quietOut = ble._quietOut || new Set(); ble._quietOut.add(mid); }
    // 3087 (punto débil de llamadas: «con la app cerrada, si el que llama cuelga, sigue sonando hasta 45 s»): la señal va cifrada y
    // el nativo del otro no la puede leer; ahora «colgar» del que llama lleva por fuera el id de su oferta (ce), como la oferta lleva
    // cl:1, y el nativo del otro deja de sonar al momento (BgInbox.callEnd / NetBg). Solo el id: el contenido sigue cifrado.
    if (op === 'end' && c && c.dir === 'out' && c.offerMid) { ble._callEndOut = ble._callEndOut || new Map(); ble._callEndOut.set(mid, c.offerMid); if (ble._callEndOut.size > 50) ble._callEndOut.delete(ble._callEndOut.keys().next().value); }
    var p = ble.sendChatMessage(nx, JSON.stringify(o), mid).catch(function(e) { console.warn('[CALL] Señal ' + op + ' no enviada: ' + (e && e.message)); return false; });
    // Build 2837 (pedido del dueño): una llamada/videollamada tiene que SONAR aunque el otro esté dormido en ahorro de
    // batería. Además del envío local (Bluetooth/Wi-Fi), la OFERTA se publica YA en el buzón de relés, que dispara el
    // «toque» FCM de alta prioridad (net_link._newMsgId reconoce la oferta). Inmediato (no los ~10 s de la red de
    // seguridad: una llamada no puede esperar). Mismo id → el otro deduplica la oferta (CallDedupe nativo). Solo si hay
    // internet + token del contacto; si no, queda el camino local de siempre.
    // Build 2874 (#dueño 01-11: «cuando cuelgo en un teléfono, el otro sigue sonando»): las señales que CAMBIAN el estado
    // de sonar/activo (end/reject/busy/accept), igual que la oferta, se dejan TAMBIÉN en el buzón de relés cuando hay
    // internet. Si el enlace vivo (p. ej. Bluetooth con MTU 23 congestionado) se traga la señal, el otro la recibe igual
    // por el buzón y deja de sonar. Mismo id (y la misma máquina de estados con guardas) → procesarla dos veces no hace
    // daño. ring/hold/unhold NO van al buzón (son handshake frecuente, no cambian «sonar»).
    var viaMailbox = op === 'offer' || op === 'end' || op === 'reject' || op === 'busy' || op === 'accept';
    if (viaMailbox && ble.net && typeof ble.net.mailboxOk === 'function' && ble.net.mailboxOk(nx) && typeof ble._sendViaNetMailbox === 'function') {
      ble._sendViaNetMailbox(nx, JSON.stringify(o), mid).catch(function() {});
    }
    return p;
  }

  _importKey(hex) { return crypto.subtle.importKey('raw', _fromHex(hex), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }

  // Llamar a un contacto (video: videollamada)
  start(nexoId, video) {
    var self = this, nx = _nid(nexoId);
    if (self.call) return Promise.reject(new Error(t('call_err_already', 'Ya hay una llamada')));
    // #222 (dueño 15-11: «solo pueden ser dos llamadas independientes al mismo tiempo»): con dos (contando la de grupo), no
    if (self.ble && typeof self.ble._callCount === 'function' && self.ble._callCount() >= 2) return Promise.reject(new Error(t('call_max_two', 'Ya tienes dos llamadas a la vez. Cuelga una para llamar a alguien más')));
    if (!self._link(nx)) return Promise.reject(new Error(t('call_err_need_near', 'Para llamar hace falta Bluetooth, Wi-Fi o internet con el contacto')));
    var abrir = !!video && !self.canVideo(nx);
    if (abrir && !self.videoAbriendo(nx) && !self._btVideoOk(nx)) return Promise.reject(new Error(t('call_err_need_wifi_video', 'Para una videollamada hace falta Wi-Fi o internet (por Bluetooth solo voz)')));
    // Si la llamada va por INTERNET, el único camino en tiempo real es Tor directo (los relés tienen segundos de retraso).
    // Tor ya no corre por defecto (#dueño 01-11: más lento para lo normal); se enciende AQUÍ, bajo demanda, para la llamada.
    var startLink = self._link(nx);
    if (startLink && startLink.indexOf('net:') === 0 && self.ble && self.ble.net && typeof self.ble.net.ensureTor === 'function') self.ble.net.ensureTor();
    var id = 'cl' + Date.now().toString(36) + _hex(4), key = _hex(32);
    self.call = { id: id, nx: nx, dir: 'out', state: 'calling', key: key, createdAt: Date.now(), sendSeq: 0, vSeq: 0, lastRx: 0, video: !!video, sinRed: abrir };
    if (abrir && self._btVideoOk(nx) && !self.videoAbriendo(nx)) self.call.sinRed = false; else if (abrir) self._abreVideo(nx).catch(function dice(e) { // con video por Bluetooth se espera a que conteste: ahí se sabe si el otro lo admite
      var c1 = self.call, bt = self._btVideoOk(nx); if (!c1 || c1.id !== id) return;
      if (bt && c1.state !== 'active') { setTimeout(function() { dice(e); }, 500); return; }
      if (!bt || !self._btVideoOk(nx, c1)) _emit('nexo:callAviso', { texto: e.message });
    });
    else if (self.ble && self.ble.caminos && self.ble.caminos.enlace) self.ble.caminos.enlace.alMandar(nx); // F-38 (apagado): se abre mientras suena; la llamada va ya por el de hoy
    _emit(self._ev, self.state());
    if (self.lane === 1) _telecom('out', { to: nx, video: !!video });  // parte 2: la saliente aparece como llamada real del sistema
    console.log('[CALL] Llamando a ' + nx + ' (' + id + ')');
    self._ringTimer = setTimeout(function() { if (self.call && self.call.id === id && self.call.state === 'calling') self._finish('unanswered', true); }, window.NEXO_CALL_RING_MS || RING_MS);
    // P2·F2: sin 'ring' (acuse del otro teléfono) a los 15 s → «No le llega»; si el ring llega tarde, se quita
    self._noReachTimer = setTimeout(function() { var cc = self.call; if (cc && cc.id === id && cc.state === 'calling' && !cc.rang) self._set({ noReach: true }); }, window.NEXO_CALL_NOREACH_MS || NOREACH_MS);
    // 3152 (diagnóstico S24 16-11: videollamada de 219 s en la que el S24 no mandó NADA, ni voz ni imagen): el micrófono y la cámara
    // se pedían al CONTESTAR el otro; la app había pasado a segundo plano 2 s antes y el pedido no contestó en toda la llamada. Ahora
    // se piden al LLAMAR, con la app a la vista (y uno se ve mientras suena); lo que sale antes de que conteste no se manda. Solo la
    // primera línea y sin otra llamada en curso (con otra, el micrófono sigue siendo de ésa hasta contestar).
    if (self.lane === 1 && !(self.ble && typeof self.ble._callCount === 'function' && self.ble._callCount() > 1)) self._makeMedia(self.call);
    return Promise.all([self._importKey(key), self._codecs()]).then(function(r) {
      if (!self.call || self.call.id !== id) return;
      self.call.cryptoKey = r[0];
      return self._signal(nx, 'offer', video ? (abrir ? { k: key, co: r[1], v: 1, sr: 1 } : { k: key, co: r[1], v: 1 }) : { k: key, co: r[1] });
    });
  }

  // Ronda 2761: lo que este teléfono puede recibir (antes la oferta decía Opus siempre y la respuesta no decía nada)
  _codecs() {
    var f = this.mediaFactory && this.mediaFactory.codecs;
    return typeof f === 'function' ? Promise.resolve(f()).catch(function() { return 'opus,ulaw'; }) : Promise.resolve('opus,ulaw');
  }

  // Contestar la llamada entrante
  accept() {
    var self = this, c = self.call;
    if (!c || c.dir !== 'in' || c.state !== 'ringing') return;
    clearTimeout(self._ringTimer);
    // Llamada entrante por INTERNET: encender Tor directo bajo demanda para el audio/vídeo en tiempo real (#dueño 01-11).
    var acLink = self._link(c.nx);
    if (acLink && acLink.indexOf('net:') === 0 && self.ble && self.ble.net && typeof self.ble.net.ensureTor === 'function') self.ble.net.ensureTor();
    self._codecs().then(function(co) { if (self.call === c) self._signal(c.nx, 'accept', { co: co }); });
    self._begin();
  }

  reject() {
    var c = this.call;
    if (!c) return;
    if (c.dir === 'in' && c.state === 'ringing') { this._signal(c.nx, 'reject'); this._finish('rejected_by_me', false); }
    else this.hangup();
  }

  hangup() {
    var c = this.call;
    if (!c) return;
    var br = this._br(); if (br && !br.ending) { br.hangupAll(); return; } // 3217: colgar en el puente = se acaba todo (el puente soy yo)
    this._signal(c.nx, 'end');
    // También por el canal de la voz (cifrado): si el chat va por un camino que ya no sirve, el otro se entera igual
    if (c.state === 'active') this._sendPacket(new TextEncoder().encode('END'), 'e');
    this._finish(c.state === 'active' ? 'ended' : 'cancelled', false);
  }

  // #224 (dueño 16-11: «cuando hago una videollamada con otro contacto y luego agrego un contacto a la videollamada, no debería
  // quitarse toda la parte de video»): la videollamada pasa a la de GRUPO sin cortarse. Se entrega lo que está vivo (la captura con
  // micrófono y cámara abiertos y el decodificador del otro, con su imagen en pantalla) y la 1-a-1 termina SIN avisar al otro (su lado
  // hace lo mismo al recibir la invitación del grupo con el id de esta llamada). null si no hay nada que pasar (voz, o sin medios).
  handoff() {
    var self = this, c = self.call, m = c && c.media;
    if (!c || c.state !== 'active' || !c.video || !m || typeof m.retarget !== 'function') return null;
    if (c.screen) self._screenStop(c, 'pasa a grupo');
    m.retarget({}); // lo que salga hasta que la de grupo lo tome no va a ninguna parte
    var out = { media: m, nx: c.nx, id: c.id, video: true, muted: !!c.muted, cameraOff: !!c.cameraOff, peerFront: c.peerFront, startedAt: c.startedAt || 0 };
    c.media = null;
    console.log('[CALL] Pasa a llamada de grupo sin cortar la imagen (' + c.nx + ')');
    self._finish('upgrade', false);
    return out;
  }

  // 3155 (dueño 16-11): «Vídeo» en una llamada de VOZ: pasa a videollamada sin colgar (misma llamada, misma captura: se le suma la
  // cámara). El otro lo sabe por el estado ('c', vid) y pasa a vídeo con su cámara apagada (la enciende con «Cámara» si quiere).
  // Como al llamar con vídeo: hace falta Wi-Fi o internet (por Bluetooth solo voz).
  toVideo() {
    var self = this, c = self.call;
    if (!c || c.state !== 'active' || c.video || !c.media || typeof c.media.enableVideo !== 'function') return Promise.resolve(false);
    if (!self.canVideo(c.nx) && !self._btVideoOk(c.nx, c)) return self._abreVideo(c.nx).then(function() { if (self.call !== c) return false; c.sinRed = true; return self.toVideo(); });
    if (videoBtOn() && self.videoAbriendo(c.nx)) self._abreVideo(c.nx).catch(function() {}); // la imagen sale ya por Bluetooth; la grande, en cuanto se unan por Wi-Fi
    c.video = true; c.cameraOff = false;
    if (self.lane === 1) _pipActive(true);
    console.log('[CALL] Pasa a videollamada (' + c.nx + ')');
    self._set({ video: true, cameraOff: false });
    self._sendState(c);
    return Promise.resolve(c.media.enableVideo(true)).then(function(ok) { if (self.call === c) self._sendState(c); return ok; });
  }
  _peerToVideo(c) { // el otro pasó la llamada a vídeo
    if (c.video || !c.media || typeof c.media.enableVideo !== 'function') return;
    c.video = true; c.cameraOff = true; c.sinRed = this._porAware(c.nx);
    if (this.lane === 1 && this.call === c && c.state === 'active') _pipActive(true); // 3282: solo con ESA llamada viva (un aviso tardío, tras colgar, dejaba la marca puesta)
    console.log('[CALL] ' + c.nx + ' pasó la llamada a vídeo (mi cámara, apagada hasta que la encienda)');
    c.media.enableVideo(false);
  }

  // Imagen propia y del otro (videollamada) para la pantalla
  videoViews() { var m = this.call && this.call.media; return m ? { local: m.localVideo || null, remote: m.remoteCanvas || null } : { local: null, remote: null }; }

  // Cámara apagada / encendida en una videollamada
  // 3098: la cámara está bloqueada para NEXO (permiso denegado): se abre la ficha de la app (Permisos) y, al volver, se reintenta
  askCamPermission() {
    var c = this.call; if (!c) return false;
    c._camPermAsked = true;
    console.log('[CALL] Cámara bloqueada: abro los permisos de NEXO');
    var pl = this.ble && this.ble.nativePlugin;
    try { if (pl && typeof pl.openAlertSetting === 'function') { pl.openAlertSetting({ what: 'app' }).catch(function() {}); return true; } } catch (e) {}
    return false;
  }
  camera(on) { var c = this.call; if (!c) return; c.cameraOff = !on; if (c.media && c.media.camera) c.media.camera(!!on); _emit(this._ev, this.state()); }

  // Ronda 2762: girar la cámara (videollamada)
  flipCamera() {
    var self = this, c = this.call;
    if (!c || !c.media || typeof c.media.flip !== 'function') return Promise.resolve(null);
    // (ronda 2772: el otro sabe enseguida si es la de delante, para ponerla en espejo o no)
    return c.media.flip().then(function(f) {
      console.log('[CALL] Cámara girada: ' + (f === 'user' ? 'la de delante' : 'la de detrás')); // 3229: para el diagnóstico
      if (self.call === c) { self._set({ facing: f }); if (c.camState) self._sendState(c); } return f;
    });
  }

  // Dueño 13-11: COMPARTIR PANTALLA en la videollamada (parte 1: 1-a-1). El nativo pide el permiso de Android (aviso del
  // sistema, cada vez) y captura la pantalla a ~5 imágenes por segundo (MediaProjection, ScreenShare.kt); cada imagen llega
  // aquí (onScreenFrame) y la videollamada la manda EN LUGAR de la cámara (call_media.screen/screenFrame), por el mismo
  // camino cifrado. El otro sabe que es una pantalla (estado 'c' con scr) para verla entera y sin espejo.
  shareScreen(on) {
    var self = this, c = this.call, pl = _plug();
    if (!c || c.state !== 'active' || !c.video) return Promise.resolve(false);
    if (!on) { self._screenStop(c, 'detenido'); return Promise.resolve(false); }
    if (c.screen) return Promise.resolve(true);
    if (!pl || typeof pl.screenShareStart !== 'function') return Promise.reject(Object.assign(new Error('Este teléfono no puede compartir la pantalla'), { code: 'SCREEN_NA' }));
    self._screenHooks(pl);
    return pl.screenShareStart({ maxLong: SCREEN_LONG, fps: SCREEN_FPS }).then(function(r) {
      if (!r || !r.granted) return false;
      if (self.call !== c || c.state !== 'active') { try { pl.screenShareStop(); } catch (e) {} return false; }
      c.screen = true;
      if (c.media && typeof c.media.screen === 'function') c.media.screen(true);
      console.log('[CALL] Compartiendo la pantalla con ' + c.nx);
      self._set({ screen: true }); self._sendState(c);
      return true;
    });
  }
  _screenHooks(pl) {
    var self = this;
    if (self._scrHooked || !pl || typeof pl.addListener !== 'function') return;
    self._scrHooked = true;
    pl.addListener('onScreenFrame', function(ev) { var c = self.call; if (c && c.screen && c.media && typeof c.media.screenFrame === 'function' && ev && typeof ev.d === 'string') c.media.screenFrame(ev.d, Number(ev.w) || 0, Number(ev.h) || 0); });
    // Android paró la captura (el usuario la detuvo desde el aviso del sistema, o se bloqueó el teléfono)
    pl.addListener('onScreenShareStopped', function() { var c = self.call; if (c && c.screen) self._screenStop(c, 'parada por el sistema', true); });
  }
  _screenStop(c, why, byNative) {
    if (!c || !c.screen) return;
    c.screen = false;
    var pl = _plug();
    if (!byNative && pl && typeof pl.screenShareStop === 'function') { try { pl.screenShareStop(); } catch (e) {} }
    if (c.media && typeof c.media.screen === 'function') c.media.screen(false);
    console.log('[CALL] Dejo de compartir la pantalla (' + why + ')');
    if (this.call === c) { this._set({ screen: false }); this._sendState(c); }
  }

  mute(on) { var c = this.call; if (!c) return; c.muted = !!on; if (c.media && c.media.mute) c.media.mute(!!on || !!c.held); var br = this._br(); if (br) br.mirrorMute(this, on); _emit(this._ev, this.state()); } // (3217: en el puente, en las dos)
  // 3217: el puente («Unir» por mi teléfono, call_bridge.js) en el que está esta llamada, o null
  _br() { var b = this.ble && this.ble._bridge; return b && b.on && typeof b.has === 'function' && b.has(this) ? b : null; }
  // #222 (dueño 15-11: «contestar y poder pausar la otra en automático y poderla revisar manualmente»): EN ESPERA por el usuario
  // (otra llamada a la vez). Misma retención que la de la llamada telefónica (micrófono callado, el otro avisado con 'hold' para que
  // ninguno corte por silencio) y además no se oye ni se ve al otro. Las dos esperas (usuario y teléfono) se suman.
  hold(on) {
    var c = this.call; if (!c || c.state !== 'active') return;
    if (!on && this.ble && typeof this.ble._holdOthers === 'function') this.ble._holdOthers(this); // reanudar esta = la otra en espera
    c.userHold = !!on;
    if (this._applyHold(c)) console.log('[CALL] ' + (on ? 'En espera (otra llamada)' : 'Reanudada') + ' (' + c.nx + ')');
  }
  _applyHold(c) { // true si cambió (las dos esperas, usuario y teléfono, se suman)
    var self = this, want = !!(c.userHold || c.phoneHold);
    if (want === !!c.held) { self._set({ held: want, userHold: !!c.userHold }); return false; }
    c.held = want;
    if (want) {
      if (c.media && c.media.mute) try { c.media.mute(true); } catch (e) {}
      self._signal(c.nx, 'hold');
    } else {
      c.lastRx = Date.now();                       // vigilante limpio: no contar el tiempo en pausa
      if (c.media && c.media.mute) try { c.media.mute(!!c.muted); } catch (e) {} // el silencio que el usuario tenga puesto
      if (c.media && typeof c.media.wake === 'function') try { c.media.wake(); } catch (e) {} // re-tomar micro/cámara/audio
      self._signal(c.nx, 'unhold');
    }
    self._set({ held: want, userHold: !!c.userHold });
    return true;
  }

  // #dueño 01-11 (GRAVE): entró/salió una llamada TELEFÓNICA (el nativo lo avisa por el foco de audio, onCallInterruption).
  // RETENER la llamada NEXO sin cortarla: al perder el foco (paused=true) silenciar el micro, avisar al otro «en pausa»
  // (hold) para que NINGUNO corte por silencio, y NO pelear por el audio; al volver el foco (paused=false, p.ej. se rechazó
  // o colgó la telefónica) reanudar: micro, reiniciar el vigilante y avisar «sigo» (unhold). La llamada nunca se cae.
  _onInterruption(paused) {
    var c = this.call;
    if (!c || c.state !== 'active') return;
    c.phoneHold = !!paused;
    if (!this._applyHold(c)) return;
    if (paused) console.log('[CALL] En pausa por llamada telefónica (retenida, sin cortar) (' + c.nx + ')');
    else console.log('[CALL] Reanudada tras la llamada telefónica (' + c.nx + ')');
  }


  // Micrófono, cámara y sonido de la llamada (call_media.js). 3152: la saliente los abre al llamar (start), la entrante al contestar
  _makeMedia(c) {
    var self = this;
    var media;
    try {
      media = self.mediaFactory({ onPacket: function(bytes) { self._sendPacket(bytes); }, codecs: c.peerCodecs || 'opus,ulaw',
        video: !!c.video, onVideoPacket: function(bytes) { if (!c.held) self._sendPacket(bytes, 'v'); }, // #222: en espera, mi imagen no sale
        // Compartir pantalla parte 3: por Bluetooth (sin vídeo) la pantalla va en diapositivas ('s')
        onSlidePacket: function(bytes) { if (self.call === c) self._sendPacket(bytes, 's'); },
        wantSlides: function() { return self.call === c && self._slidesLink(c); },
        wantCamSlides: function() { var l = self._link(c.nx); return self.call === c && (self._camSlidesLinkOk(l, c.nx) || (videoBtOn() && !!l && !/^(lan|net|p2p):/.test(l))); }, // con video_bt.js, por Bluetooth el codificador del Wi-Fi no trabaja (ni sale foto: _camSlideMs)
        camSlideMs: function() { return self._camSlideMs(self._link(c.nx), c.nx); },
        // F-210: vídeo por el chip: reloj de la llamada (turnos), solo por conexión directa, y decirle al otro que siga en VP8 (en el estado 'c')
        sube: function() { return self.call === c && c.state === 'active' && !c.held && /^(lan|p2p):/.test(String(self._link(c.nx))) ? { rtt: c.rttMs, n: c.rttN || 0, lleno: c.vLleno || 0, pedidas: self.stats.vOtra || 0, datos: self._gastaDatos(c.nx) } : null; }, onTope: function(i) { c.vTope = i; if (self.call === c) self._sendState(c); }, chip: { desde: function() { return self.call === c && c.state === 'active' ? c.startedAt : 0; }, directa: function() { return /^(lan|p2p):/.test(String(self._link(c.nx))); },
          aviso: function() { c.sinChip = true; var di = function() { if (self.call === c) self._sendState(c); }; di(); setTimeout(di, 400); } },
        // Ronda 2769: la imagen del otro se paró: que mande una completa ('k'); estado de mi cámara y micrófono ('c')
        onNeedKey: function() { if (self.call === c) self._sendPacket(new Uint8Array([1]), 'k'); },
        onState: function(s) {
          if (self.call !== c || !s) return;
          c.camState = s.cam; c.micState = s.mic;
          self._set({ camState: s.cam, micState: s.mic, micError: s.mic === 'none' ? (s.micErr || 'sin micrófono') : '', camError: s.cam === 'none' ? (s.camErr || '') : '' });
          self._sendState(c);
        } });
    } catch (e) { console.warn('[CALL] Sin audio: ' + (e && e.message)); }
    c.media = media || null;
    if (media && media.start) Promise.resolve(media.start()).then(function(info) {
      if (self.call !== c) return; // (3152: ya colgada mientras se abría)
      if (info && info.codec) {
        console.log('[CALL] Audio: ' + info.codec + (info.mic === false ? ' (sin micrófono por ahora: ' + info.micError + ')' : '') + (c.video ? ', vídeo: ' + (info.video ? 'VP8' : 'no por ahora') : ''));
        self._set(c.video ? { codec: info.codec, videoOk: !!info.video } : { codec: info.codec });
      }
    }).catch(function(e) { console.warn('[CALL] Micrófono: ' + (e && e.message)); if (self.call === c) self._set({ micError: (e && e.message) || 'sin micrófono' }); });
  }

  // La llamada empieza: micrófono y altavoz
  _begin() {
    var self = this, c = self.call;
    if (!c) return;
    c.startedAt = Date.now(); c.lastRx = Date.now();
    try { callPowerStart(c); } catch (e) {} // 3256
    self.stats = { sent: 0, got: 0, bad: 0 }; // por llamada (el diagnóstico de cada una)
    self._set({ state: 'active', startedAt: c.startedAt });
    if (self.ble && typeof self.ble._holdOthers === 'function') { try { self.ble._holdOthers(self); } catch (e) {} } // #222: la otra llamada, en espera sola
    if (self.lane === 1) _telecom('active', { to: c.nx });  // parte 2: la saliente por Telecom pasa a activa (la entrante no pasa por aquí: no-op)
    console.log('[CALL] En llamada con ' + c.nx + ' (' + c.id + ')');
    if (c.video && self.lane === 1) _pipActive(true); // videollamada → habilitar la miniatura (PiP) al irse de la app
    if (!c.media) self._makeMedia(c);
    else { // 3152: abiertos al llamar: lo que recibe el otro, una imagen completa ya y mi cámara/micrófono para su pantalla
      if (typeof c.media.setPeerCodecs === 'function') c.media.setPeerCodecs(c.peerCodecs || 'opus,ulaw');
      if (typeof c.media.requestKey === 'function') c.media.requestKey();
      if (c.camState || c.micState) self._sendState(c);
    }
    // Ronda 2769: al volver a la app (la cámara se pierde en segundo plano), cámara y audio otra vez ya
    if (!self._wakeHook && typeof document !== 'undefined') {
      self._wakeHook = true;
      document.addEventListener('visibilitychange', function() {
        var cc = self.call; if (document.visibilityState !== 'visible' || !cc || !cc.media) return;
        if (typeof cc.media.wake === 'function') cc.media.wake();
        // 3098: vuelve de Ajustes (fue a dar el permiso de la cámara desde el aviso): se pide otra vez, una vez
        if (cc._camPermAsked && typeof cc.media.retryCam === 'function') { cc._camPermAsked = false; cc.media.retryCam(); }
      });
    }
    // F-141: si lo veo en miniatura se lo digo (y otra vez a los 400 ms, por si se pierde): me manda la imagen más pequeña
    miraTamano(function() { return self.call !== c ? undefined : c.video && c.media ? c.media.remoteCanvas || null : null; }, function(ch) {
      c.chica = ch; self._sendState(c); setTimeout(function() { if (self.call === c) self._sendState(c); }, 400);
    });
    self._p2pTick(c); // dueño 13-11: por internet, conexión directa (la abre el que llama)
    var antes = c.rtcAntes; c.rtcAntes = null;
    if (antes && c.dir === 'in' && self.p2p) antes.forEach(function(x) { self.p2p.onSignal(c.nx, x); }); // lo que llegó antes de contestar
    self._silenceTimer = setInterval(function() {
      var cc = self.call;
      if (!cc || cc.id !== c.id) return;
      self._p2pTick(cc);
      // #dueño (internet): mala conexión → aviso «Reconectando…»; si no se restablece en 15 s, se corta.
      var rmax = (typeof window !== 'undefined' && window.NEXO_CALL_RECONNECT_MS) || (cc.netTrouble ? RECONNECT_NET_MS : RECONNECT_MS); // 3156
      var wmin = (typeof window !== 'undefined' && window.NEXO_CALL_WEAK_MS) || WEAK_MS;
      // #dueño 01-11 (GRAVE): si una llamada TELEFÓNICA interrumpió (held) o el otro avisó que está en pausa (peerHeld),
      // NO contar el silencio ni cortar: la llamada NEXO queda RETENIDA. Se reinicia el reloj del vigilante en cada vuelta
      // para que al reanudar no cuente el tiempo que estuvo en pausa (ni marque «Reconectando…»).
      if (cc.held || cc.peerHeld) { cc.lastRx = Date.now(); if (cc.reconnecting) self._set({ reconnecting: false }); return; }
      var gap = Date.now() - (cc.lastRx || cc.startedAt || Date.now());
      try { if (self.ble && self.ble.calidad) { self.ble.calidad.llamada(cc.nx, gap); if (self.p2p && self.p2p.ready(cc.nx)) self.ble.calidad.p2p(cc.nx, self.p2p, Date.now()); } } catch (eQ) {} // E1 cambio de caminos: hueco y WebRTC = señales de rango
      try { if (self._flojo(cc) && typeof self.ble.calidad.preparar === 'function') self.ble.calidad.preparar(cc.nx, cc.camino, Date.now()); } catch (eP) {} // E4: prepara en intermedio
      if (gap > rmax) { self._signal(cc.nx, 'end'); self._finish('lost', false); return; }
      var recon = gap > wmin;
      if (recon !== !!cc.reconnecting) self._set({ reconnecting: recon });
      if (Date.now() - (cc.diagAt || cc.startedAt) >= DIAG_EVERY_MS) { cc.diagAt = Date.now(); self._diagRitmo(cc); }
      // Ronda 2769: el estado se repite cada 5 s (un aviso perdido no deja al otro con lo de antes)
      if (cc.camState && Date.now() - (cc.stateAt || 0) >= DIAG_EVERY_MS) self._sendState(cc);
    }, 1000);
  }

  // Ronda 2769: mi cámara y mi micrófono, para la pantalla del otro ('c', cifrado como la voz)
  _sendState(c) {
    c.stateAt = Date.now();
    // (ronda 2772: front = cámara de delante: el otro la ve en espejo, si lo tiene puesto)
    // (13-11: scr = estoy compartiendo la pantalla; las versiones anteriores lo ignoran)
    // (3155: vid = es videollamada; si el otro la tenía de voz, pasa a vídeo sin colgar)
    this._sendPacket(new TextEncoder().encode(JSON.stringify({ cam: c.camState || 'none', mic: c.micState || 'on', front: (c.facing || 'user') === 'user', scr: !!c.screen, vid: !!c.video, ch: !!c.chica, vt: c.vTope || undefined, nh: c.sinChip ? true : undefined, bn: c.btNo ? true : undefined })), 'c');
  }

  // ¿Se ve la imagen del otro? (si no, la pantalla muestra su foto y el motivo en vez de negro)
  remoteVideoLive() { var m = this.call && this.call.media; return !m || typeof m.remoteLive !== 'function' || m.remoteLive(); }

  // F-210: se mira cada 5 s y se escribe una vez por minuto, o en el momento si algo cambió o va mal (call_ritmo.js)
  _diagRitmo(c) {
    try { callPowerTick(c); } catch (e) {} // 3256: una muestra de batería y temperatura por minuto
    var m = c.media && typeof c.media.stats === 'function' ? c.media.stats() : null, q = tocaDiag(c, Date.now(), claveDiag(c, m, this.stats, this._link(c.nx)));
    if (q === 'si') this._diag(c, ''); else if (q === 'eco') this._vpTick(c);
  }
  // Ronda 2761 (informe del dueño: en una videollamada un teléfono no oía nada): al diagnóstico cada 5 s y al colgar,
  // para ver dónde se pierde la voz: enviada / recibida / reproducida, nivel del micrófono, camino y estado del audio
  _diag(c, prefix) {
    var m = c.media && typeof c.media.stats === 'function' ? c.media.stats() : null, st = this.stats, bt = c.vbt && c.vbt.activo() ? c.vbt : null;
    _outDiag(); // 3278: por qué volumen de Android suena de verdad la llamada (llamada / multimedia)
    var link = this._link(c.nx), pct = function(x) { return Math.round((x || 0) * 1000) / 10 + ' %'; };
    this._vpTick(c);
    console.log('[CALL] ' + (prefix || Math.round((Date.now() - c.startedAt) / 1000) + ' s') + ': voz enviada ' + st.sent + ', recibida ' + st.got +
      (st.bad ? ' (' + st.bad + ' ilegibles)' : '') + tramasTexto(st.tx, st.rx) + (st.sentKeep || st.gotKeep ? ', sin voz ("sigo aquí") enviados ' + (st.sentKeep || 0) + ' / recibidos ' + (st.gotKeep || 0) : '') + (c.video ? ', vídeo enviado ' + (bt ? bt.mandadas + ' por Bluetooth' : st.sentV || 0) + ' / recibido ' + (st.gotV || 0) : '') + (st.sentS || st.gotS ? ', diapositivas de pantalla (partes) enviadas ' + (st.sentS || 0) + ' / recibidas ' + (st.gotS || 0) : '') +
      (m ? ', reproducido ' + Math.round(m.playedS) + ' s (nivel ' + pct(m.playedLevel) + '), micrófono ' + (m.mic ? 'activo' : 'NO') + ' nivel ' + pct(m.micLevel) +
        ' pico ' + pct(m.micPeak) + ', audio ' + m.ctx + ', ' + m.codec + (c.peerCodecs ? ' (el otro: ' + c.peerCodecs + ')' : '') +
        // ronda 2772: filtros de voz: tiempo con el micrófono bajado por la voz del otro, hablando los dos, en silencio; eco medido
        (m.fx ? ', filtros: bajado ' + pct(m.fx.duck) + ', los dos ' + pct(m.fx.dt) + ', silencio ' + pct(m.fx.gate) + ', eco ' + Math.round(20 * Math.log10(m.fx.echo || 1e-3)) + ' dB' + (m.fx.delayMs >= 0 ? ' a ' + m.fx.delayMs + ' ms' : '') + (m.fx.headset ? ', con cascos' : '') : '') +
        (m.aec ? ', cancelador de eco ' + m.aec : '') + (m.opus ? ', Opus ' + m.opus : '') +
        (m.colchonMs !== undefined ? ', colchón ' + m.colchonMs + ' ms (jitter ' + m.jitterMs + ' ms, PLC ' + m.plc + ', recortes ' + m.recortes + (m.vozTirada ? ', con voz ' + m.vozTirada : '') + ')' : '') + // i18n-ok: texto del diagnóstico
        (m.bridge ? ', puente: voz del otro mezclada ' + m.bridge.mixedS + ' s' + (m.bridge.droppedS ? ' (tirada ' + m.bridge.droppedS + ' s)' : '') : '') : ', sin audio') +
      ', por ' + this._linkLabel(link, c.nx) + (c.cambiosCamino ? ' (cambios de camino ' + c.cambiosCamino + ')' : '') + this._vpTexto(c) + (bt ? bt.texto() : ''));
    // Ronda 2769: pistas y vídeo de los dos sentidos (para ver en el diagnóstico por qué no se ve o no se oye)
    if (m && (m.micTrack || m.video)) {
      var v = m.video;
      // (ronda 2771: "Estado", para no confundirla con los avisos "[CALL] Micrófono: <error>")
      console.log('[CALL] Estado: micrófono con pista ' + m.micTrack + (m.micErr ? ' (' + m.micErr + ')' : '') + (m.micReopens ? ', reabierto ' + m.micReopens : '') +
        (v ? '; cámara ' + v.cam + (v.camS >= 0 ? ' (desde hace ' + v.camS + ' s)' : '') + ', pista ' + v.track + (v.err ? ' (' + v.err + ')' : '') + ', imagen local ' + v.local + ', codificador ' + v.enc +
          ', imágenes ' + (bt ? bt.mandadas + ' por Bluetooth' : v.frames + ' (completas ' + v.keys + ')') + (v.size && !bt ? ' de ' + v.size + (v.camSize ? ' (cámara ' + v.camSize + ')' : '') : '') + (v.reopens ? ', reabierta ' + v.reopens : '') + (v.encErr ? ', fallos al codificar ' + v.encErr : '') +
          '; del otro: decodificadas ' + v.decoded + (v.rxSize ? ' de ' + v.rxSize : '') + ', decodificador ' + v.dec + (v.decErr ? ', fallos ' + v.decErr : '') + (v.keyReq ? ', pedidas completas ' + v.keyReq : '') + (c.vOrden && c.vOrden.pedidas ? ', perdidas pedidas otra vez ' + c.vOrden.pedidas + ' (llegaron ' + c.vOrden.llegaron + ')' : '') + (this.stats.vOtra ? ', repetidas al otro ' + this.stats.vOtra : '') + // i18n-ok: diagnóstico
         
          (c.peerCam ? ', su cámara ' + c.peerCam : '') + (c.peerMic && c.peerMic !== 'on' ? ', su micrófono ' + c.peerMic : '') : ''));
    }
  }

  // 3044 (diagnóstico S24 APK 3033 13-11: videollamada por internet con «vídeo enviado 0» que el registro llamaba «por Bluetooth»):
  // nombre del camino para el diagnóstico. Por internet dice si va por relés (3055: vídeo en imágenes pequeñas) o por Tor
  // directo, y en qué está Tor (para ver en el próximo diagnóstico por qué no hubo imagen).
  _linkLabel(link, nx) {
    if (!link) return 'ningún camino';
    if (link.indexOf('lan:') === 0) return 'Wi-Fi';
    if (link.indexOf('p2p:') === 0) return 'internet directo'; // i18n-ok: texto del diagnóstico
    if (link.indexOf('net:') !== 0) return 'Bluetooth';
    var n = this.ble && this.ble.net;
    if (n && typeof n.via === 'function' && n.via(_nid(nx)) === 'tor') return 'internet (Tor directo)';
    var p = n && n.peers && typeof n.peers.get === 'function' ? n.peers.get(_nid(nx)) : null;
    var ts = n && typeof n.torState === 'function' ? n.torState() : (n && n.tor && n.tor.ready ? 'listo' : 'sin arrancar');
    return 'internet (relés: vídeo en imágenes pequeñas; Tor ' + ts + (p && p.torUp ? ', enlace con él abierto sin confirmar' : '') + ')'; // i18n-ok: texto del diagnóstico
  }

  // P1·F1a (llamada ~300 ms, condiciones revisora 07:59): eco 'p'/'q' cada diagnóstico (5 s) para medir el ida y vuelta de la voz, y bytes/s
  // por camino. Solo con un par que anuncia opus2 (uno anterior tira las clases que no conoce). El eco va cifrado y con su propia numeración.
  _vpTick(c) {
    if (!c || !/(^|,)opus2(,|$)/.test(String(c.peerCodecs || ''))) return;
    var b = new Uint8Array(8), t = Date.now(); new DataView(b.buffer).setFloat64(0, t);
    c.vpSent = c.vpSent || new Map(); c.vpSent.set(t, 1); if (c.vpSent.size > 8) c.vpSent.delete(c.vpSent.keys().next().value);
    this._sendPacket(b, 'p');
  }
  _vpTexto(c) {
    var now = Date.now(), dt = Math.max(1, (now - (c.txDesde || c.startedAt || now)) / 1000), by = c.txBytes || {}, partes = [];
    Object.keys(by).forEach(function(k) { partes.push(k + ' ' + Math.round(by[k] / dt) + ' B/s'); });
    c.txBytes = {}; c.txDesde = now;
    return (c.rttMs != null ? ', ida y vuelta de la voz ' + c.rttMs + ' ms' : '') + (partes.length ? ', mandado ' + partes.join(', ') : ''); // i18n-ok: texto del diagnóstico
  }

  _sendPacket(bytes, kind, ya, fijo) { // fijo: por ese enlace, sin contar como cambio de camino
    var self = this, c = self.call;
    if (!c || c.state !== 'active' || !c.cryptoKey) return;
    // Ronda 2768: la voz del otro llega por Bluetooth → la mía también (su Wi-Fi pudo caerse sin cierre limpio). E4: salvo que el Wi-Fi
    // VOLVIÓ: bueno en mi medida Y él me dijo «bueno» DESPUÉS de que la llamada lo dejara (si no, los dos se seguían por Bluetooth para
    // siempre) o, si el Wi-Fi sirve, se prueba unos segundos (F-261); si aun así su voz no llega, a los 3 s vuelve a Bluetooth (lastRx)
    var now = Date.now(), rxBle = !!(c.rxBleAt && now - c.rxBleAt < 2000), cal = self.ble && self.ble.calidad;
    try { if (rxBle && cal && ((c.lanFueraAt && typeof cal.buenoTras === 'function' && cal.buenoTras(c.nx, 'lan', c.lanFueraAt)) || (typeof cal.sirve === 'function' && cal.sirve(c, now)))) rxBle = false; } catch (eB) {}
    if (rxBle && self._porAware(c.nx) && self.ble.caminos.enlace.nuevoDesde(c.lanFueraAt)) rxBle = false; // F-38: enlace recién abierto en la llamada: los dos pasan a él (si no, se seguían por Bluetooth)
    var link = fijo || self._link(c.nx, (c.lastRx && now - c.lastRx > 3000) || rxBle, mudoSale(c, !!(self.p2p && self.p2p.ready(c.nx)), now, function() { var b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, now); self._sendPacket(b, 'p', false, 'lan:' + c.nx); }));
    if (!link) {
      // Se fue el Wi-Fi y aún no hay Bluetooth: buscarlo ya (sin esperar al margen de espera del Wi-Fi de lan.js)
      if (!c.seeking && self.ble && typeof self.ble._markPeerLost === 'function') { c.seeking = true; console.log('[CALL] Sin enlace: buscando por Bluetooth'); self.ble._markPeerLost(c.nx, { force: true, why: 'llamada' }); }
      return;
    }
    c.seeking = false;
    if (kind !== 'v' && !fijo) self._notaCamino(c, String(link)); // E4 (la imagen sigue a la voz; sola no cuenta)
    var porBt = !/^(lan|net|p2p):/.test(String(link)), vbt = porBt ? c.vozBt || (c.vozBt = crearVozBt()) : c.vozBt;
    if (kind === 'm' && !porBt) { var ml = mezclaLee(bytes); if (!ml || !ml.voz.length) return; bytes = ml.voz; kind = ''; ya = true; } // ya no va por Bluetooth: la voz que llevaba, sin perderla
    var mez = !kind && porBt ? self._mezcla(c, link) : null; if (!kind && !mez && c.vbt && c.vbt.activo()) { var rv = c.vbt.para(); if (rv) self._sendPacket(rv, '', true); } // otro camino, en espera o ya sin sitio: la voz que llevaba, primero
    if (mez) { var de = vbt.saca(); if (de) mez.voz(de, now); if (mez.voz(bytes, now)) return; if (bytes.length > 2) { c.vbtNo = true; mez.para(); } } // voz sin Opus: no se junta y ocupa todo; sin imagen
    if (!kind && porBt) { bytes = vbt.mete(bytes, now); if (!bytes) return; }
    else if (!kind && vbt && !ya) { vbt.sano(); var resto = vbt.saca(); if (resto) self._sendPacket(resto, '', true); } // cambió de camino: lo que esperaba, primero
    if (!c.netTrouble && /^(net|p2p):/.test(String(link))) c.netTrouble = true; // 3156: por internet: aguanta más un corte
    // #dueño 01-11 (P1): el VÍDEO va por Wi-Fi (lan:) y por INTERNET cuando es Tor DIRECTO (net.via==='tor'). Por relés NO
    // (15 fps los inundaría y llegaría con segundos de retraso = inservible) ni por Bluetooth (no cabe). El audio sigue por
    // cualquier camino. Antes el vídeo solo salía por lan: → la videollamada por internet conectaba pero no mandaba imagen.
    if (kind === 'v' && !self._videoLinkOk(link, c.nx)) return;
    // Ronda 2769: 'k' (pide imagen completa) y 'c' (estado de cámara y micrófono) con su propia numeración
    var seq = kind === 'v' ? c.vSeq++ : kind === 's' ? (c.sSeq = (c.sSeq || 0) + 1) : kind === 'e' ? 0 : (kind === 'k' || kind === 'c') ? (c.cSeq = (c.cSeq || 0) + 1) : (kind === 'p' || kind === 'q') ? (c.pSeq = (c.pSeq || 0) + 1) : c.sendSeq++;
    var iv = crypto.getRandomValues(new Uint8Array(12)), st = self.stats;
    var ad = new TextEncoder().encode(c.id + '|' + (c.dir === 'out' ? 'o' : 'i') + '|' + (kind || '') + seq);
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: ad }, c.cryptoKey, bytes).then(function(ct) {
      var out = new Uint8Array(12 + ct.byteLength); out.set(iv, 0); out.set(new Uint8Array(ct), 12);
      // (ronda 2769: los "sigo aquí" sin voz, de 2 bytes, aparte: si no, el diagnóstico los daba por voz)
      if (kind === 'v') self.stats.sentV = (self.stats.sentV || 0) + 1; else if (kind === 's') self.stats.sentS = (self.stats.sentS || 0) + 1; else if (!kind && bytes.length <= 2) self.stats.sentKeep = (self.stats.sentKeep || 0) + 1; else if (kind !== 'k' && kind !== 'c') self.stats.sent++;
      if (kind === 'v') (c.vGuarda || (c.vGuarda = crearGuarda())).mete(seq, out);
      var enTexto = function() { var pk = { type: 'vf', c: c.id, s: seq, d: _b64(out) }; if (kind) pk.k = kind; return JSON.stringify(pk); };
      var cuenta = function(x) { // P1·F1a: bytes/s por camino · F-141: y el total de la llamada, imagen y voz aparte
        var cam = gastoCamino(link);
        c.txBytes = c.txBytes || {}; c.txBytes[cam] = (c.txBytes[cam] || 0) + x.length;
        c.gasto = gastoSuma(c.gasto, cam, kind, x.length, false);
        var voz = kind === 'm' ? (mezclaLee(bytes) || {}).voz : kind ? null : bytes; if (voz && voz.length > 2) st.tx = sumaTramas(st.tx, voz); // F-126: solo lo que sale de verdad; también la que va junto a la imagen
      };
      if (kind === 'm') { // en binario y en una sola escritura (BinFrame.kt); mismo cifrado y mismo sello que la voz
        cuenta(out); return self.ble._sendBinaryNative(link, JSON.stringify({ v: 2, type: 'vf', c: c.id, s: seq, k: 'm' }), _b64(out), true);
      }
      if (String(link).indexOf('p2p:') === 0) {
        var x = (self.p2p.bin(c.nx) && vfPack(c.id, seq, kind, out)) || enTexto();
        var va = self.p2p.send(c.nx, x);
        if (va) { if (va !== 'lleno') cuenta(x); else if (kind === 'v') c.vLleno = (c.vLleno || 0) + 1; return; }
        link = self._link(c.nx); if (!link || String(link).indexOf('p2p:') === 0) return;
      }
      var tx = enTexto(); cuenta(tx);
      return self.ble._sendMessageNative(link, tx, null).then(function(r) { if (porBt && r) vbt.atraso(r.atraso, Date.now()); });
    }).catch(function() {});
  }

  // F-232: al otro le falta una imagen mía: se repite tal cual salió
  _otraVez(c, pt) {
    var self = this, link = self._link(c.nx);
    if (!c.vGuarda || c.held || !link || !self._videoLinkOk(link, c.nx)) return;
    c.vGuarda.saca(pt).forEach(function(x) {
      var directa = String(link).indexOf('p2p:') === 0, t = (directa && self.p2p.bin(c.nx) && vfPack(c.id, x.s, 'v', x.b)) || JSON.stringify({ type: 'vf', c: c.id, s: x.s, d: _b64(x.b), k: 'v' });
      c.gasto = gastoSuma(c.gasto, gastoCamino(link), 'v', t.length, false); self.stats.vOtra = (self.stats.vOtra || 0) + 1;
      if (directa) self.p2p.send(c.nx, t); else Promise.resolve(self.ble._sendMessageNative(link, t, null)).catch(function() {});
    });
  }

  // Paquete de voz recibido (ble_messages.js). bin: iv + cifrado, si vino en binario (F-141)
  onFrame(p, via, bin) {
    var self = this, c = self.call;
    if (!c || c.state !== 'active' || p.c !== c.id || !c.cryptoKey || (!bin && typeof p.d !== 'string')) return;
    var raw = bin;
    if (!raw) try { raw = _unb64(p.d); } catch (e) { return; }
    if (raw.length < 29) return;
    var k = p.k || '';
    if (k && !/^[veckspqm]$/.test(k)) return; // P1·F1a: p/q = eco para medir la ida y vuelta
    c.gasto = gastoSuma(c.gasto, gastoCamino(via), k, bin ? bin.length + 7 + c.id.length : p.d.length + c.id.length + 40, true);
    var vid = k === 'v', fin = k === 'e', mz = k === 'm';
    var ad = new TextEncoder().encode(c.id + '|' + (c.dir === 'out' ? 'i' : 'o') + '|' + k + p.s);
    var abre = crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: ad }, c.cryptoKey, raw.subarray(12));
    // F-19: la imagen se entrega en el orden en que llegó: una completa (grande) tarda más en descifrarse que las que la siguen
    if (vid || mz) { var turno = c.vCola || Promise.resolve(), mia = abre; c.vCola = mia.then(function() {}, function() {}); abre = turno.then(function() { return mia; }); }
    abre.then(function(pt) {
      var cc = self.call;
      if (!cc || cc.id !== c.id) return;
      // Ronda 2768: un paquete ya oído no se vuelve a reproducir (se podían repetir paquetes grabados del aire)
      var seenKey = (p.k || 'a') + p.s;
      cc.seen = cc.seen || new Set();
      if (cc.seen.has(seenKey)) return;
      cc.seen.add(seenKey);
      if (cc.seen.size > 1000) cc.seen.delete(cc.seen.values().next().value);
      cc.lastRx = Date.now(); mudoLlega(cc, via, k, cc.lastRx);
      // Ronda 2768: se sigue el camino por el que llega la voz del otro (si se le cayó el Wi-Fi sin cierre limpio, aquí
      // aún parecía arriba y la voz seguía saliendo por él: el otro dejaba de oír y cortaba a los 12 s)
      if (via && !/^(lan|net|p2p)/i.test(String(via))) cc.rxBleAt = Date.now(); else if (via) cc.rxBleAt = 0;
      if (via && /^(net|p2p)/i.test(String(via))) cc.netTrouble = true; // 3156
      if (fin) { self._finish('ended', false); return; } // el otro colgó (aviso por el canal de la voz)
      // Ronda 2769: el otro no tiene mi imagen (manda una completa) / estado de su cámara y su micrófono
      if (k === 'k' && pt.byteLength > 4 && new Uint8Array(pt)[0] === 2) { self._otraVez(cc, new Uint8Array(pt)); return; } // F-232
      if (k === 'k') { if (cc.media && typeof cc.media.requestKey === 'function') cc.media.requestKey(); if (cc.vbt) cc.vbt.completa(); return; }
      if (k === 'p') { if (pt.byteLength === 8) self._sendPacket(new Uint8Array(pt), 'q'); return; } // P1·F1a: eco tal cual
      if (k === 'q') {
        var t0 = pt.byteLength === 8 ? new DataView(pt).getFloat64(0) : NaN;
        if (cc.vpSent && cc.vpSent.has(t0)) { cc.vpSent.delete(t0); cc.rttMs = Math.round(Date.now() - t0); cc.rttN = (cc.rttN || 0) + 1; cc.rttMin = Math.min(cc.rttMin || cc.rttMs, cc.rttMs); if (cc.rttMs > cc.rttMin * 3 + 200) setTimeout(function() { if (self.call === cc) self._vpTick(cc); }, 1000); } // solo un eco de lo que mandé
        return;
      }
      if (k === 'c') {
        var s2 = null;
        try { s2 = JSON.parse(new TextDecoder().decode(new Uint8Array(pt))); } catch (e) {}
        var okv = function(v) { return /^(on|off|retry|none)$/.test(String(v)) ? v : null; };
        var ch = !!(s2 && s2.ch === true); // F-141: me ve en miniatura
        var nueva = Number(p.s) > (cc.cMax || 0); if (nueva) cc.cMax = Number(p.s); // uno atrasado (otro camino, sin orden) no la devuelve a pequeña
        if (s2 && nueva && ch !== !!cc.peerChica) { cc.peerChica = ch; if (cc.media && typeof cc.media.achica === 'function') cc.media.achica(ch); }
        if (s2 && nueva && cc.media && typeof cc.media.topeOtro === 'function') cc.media.topeOtro(s2.vt); if (s2 && s2.nh === true && !cc.peerSinChip) { cc.peerSinChip = true; if (cc.media && typeof cc.media.sinChip === 'function') cc.media.sinChip(); } // F-210: no puede con H.264
        if (s2 && nueva && (s2.bn === true) !== !!cc.peerBtNo) { cc.peerBtNo = s2.bn === true; _emit(self._ev, self.state()); } // su imagen no cabe por Bluetooth
        var front = s2 && typeof s2.front === 'boolean' ? s2.front : null; // ronda 2772 (las versiones anteriores no lo mandan)
        var scr = !!(s2 && s2.scr === true); // 13-11: el otro comparte su pantalla
        if (s2 && s2.vid === true && !cc.video) { self._peerToVideo(cc); _emit(self._ev, self.state()); } // 3155
        if (s2 && (okv(s2.cam) !== cc.peerCam || okv(s2.mic) !== cc.peerMic || front !== cc.peerFront || scr !== !!cc.peerScreen)) {
          if (scr !== !!cc.peerScreen) console.log('[CALL] ' + cc.nx + (scr ? ' comparte su pantalla' : ' dejó de compartir su pantalla'));
          cc.peerCam = okv(s2.cam); cc.peerMic = okv(s2.mic); cc.peerFront = front; cc.peerScreen = scr; _emit(self._ev, self.state());
        }
        return;
      }
      if (mz) { // la voz, como siempre; los trozos de imagen, a juntarse
        var ms = mezclaLee(new Uint8Array(pt)); if (!ms) return;
        if (ms.trozos.length && !cc.vbtJunta) self._mezcla(cc, via); if (ms.trozos.length && cc.vbtJunta) cc.vbtJunta(ms.trozos);
        if (!ms.voz.length) return; pt = ms.voz.slice().buffer; k = '';
      }
      if (!k && pt.byteLength > 2) self.stats.rx = sumaTramas(self.stats.rx, new Uint8Array(pt)); // F-126: también en espera (llegó; si no, saldría como que falta)
      if (cc.held && (vid || !k)) return; // #222: llamada en espera: ni su voz ni su imagen (el enlace sigue vivo)
      if (vid) {
        // F-19: al cambiar de camino llegan juntas las del viejo y las del nuevo: una atrasada ya no sirve y estropea las siguientes · F-232: y con una
        // que falte, tampoco las de detrás: se esperan un momento mientras se vuelve a pedir la que falta (vf_bin.js)
        self.stats.gotV = (self.stats.gotV || 0) + 1;
        if (!cc.vOrden) cc.vOrden = crearOrden({
          entrega: function(b) { if (self.call === cc && cc.media && cc.media.playVideo) cc.media.playVideo(b); },
          pide: function(l) { if (self.call === cc) self._sendPacket(pideTexto(l), 'k'); },
          completa: function() { if (self.call === cc) self._sendPacket(new Uint8Array([1]), 'k'); },
          rtt: function() { return cc.rttMs; }
        });
        if (!cc.vOrden.llega(Number(p.s), new Uint8Array(pt))) self.stats.vTarde = (self.stats.vTarde || 0) + 1;
        return;
      }
      if (k === 's') { self.stats.gotS = (self.stats.gotS || 0) + 1; if (cc.media && typeof cc.media.slidePart === 'function') cc.media.slidePart(new Uint8Array(pt)); return; } // parte 3: diapositiva de su pantalla
      if (pt.byteLength <= 2) { self.stats.gotKeep = (self.stats.gotKeep || 0) + 1; return; } // ronda 2769: "sigo aquí" del otro (sin voz que mandar)
      self.stats.got++;
      if (cc.media && cc.media.play) cc.media.play(new Uint8Array(pt), p.s);
    }).catch(function() { self.stats.bad++; });
  }

  // Señal recibida (ble_messages.js / main.js)
  // mid: id del mensaje que la trajo (ronda 2768: el aviso nativo y lo tocado en él se atan a esa oferta)
  onSignal(fromNexoId, o, mid) {
    var self = this, nx = _nid(fromNexoId), c = self.call;
    if (o.op === 'offer') {
      if (self._dead.has(o.id)) { self._ignored(nx, 'terminada'); return; } // ya terminó (el 'end' llegó antes)
      if (Date.now() - (o.ts || 0) > OFFER_MAX_AGE_MS) { self._log(nx, 'missed', 0, false); self._ignored(nx, 'vieja', o, mid); return; }
      if (c && c.id === o.id) return;
      // Los dos se llaman a la vez: gana el id menor; el otro deja la suya y contesta la que gana
      if (c && c.nx === nx && c.dir === 'out' && c.state === 'calling') {
        if (o.id > c.id) { self._ignored(nx, 'cruce'); return; } // la mía gana: el otro contestará la mía
        if (typeof o.k !== 'string' || !/^[0-9a-f]{64}$/.test(o.k)) return;
        clearTimeout(self._ringTimer); clearTimeout(self._noReachTimer); self._signal(nx, 'end'); self._markDead(c.id);
        if (c.media && c.media.stop) { try { c.media.stop(); } catch (e) {} c.media = null; } // (3152: la mía ya tenía micrófono y cámara abiertos)
        self.call = { id: o.id, nx: nx, dir: 'in', state: 'ringing', key: o.k, createdAt: Date.now(), sendSeq: 0, vSeq: 0, lastRx: 0, peerCodecs: o.co || 'ulaw', video: o.v === 1, sinRed: o.sr === 1, offerMid: mid || '' };
        return self._importKey(o.k).then(function(k) { if (self.call && self.call.id === o.id) { self.call.cryptoKey = k; console.log('[CALL] Cruce de llamadas con ' + nx + ': se contesta la suya'); self.accept(); } });
      }
      // Del mismo contacto con otra llamada en curso: el otro la dejó (p.ej. reinició la app): fuera la vieja
      if (c && c.nx === nx) { self._finish(c.state === 'active' ? 'lost' : 'missed', false); c = null; }
      // D-11: de un chat oculto y cerrado no suena ni se ve; a quien llama le suena, y queda perdida dentro del chat. No ocupa la línea
      if (!ocultosListos()) { setTimeout(function() { self.onSignal(fromNexoId, o, mid); }, 300); return; }
      if (ocultoMudo(nx)) { self._signal(nx, 'ring', { id: o.id, tr: 1 }); self._markDead(o.id); self._log(nx, 'missed', 0, false, o.v === 1); return; }
      if (c) { self._signal(nx, 'busy', { id: o.id }); self._log(nx, 'missed', 0, false); self._ignored(nx, 'ocupado', o, mid); return; }
      if (typeof o.k !== 'string' || !/^[0-9a-f]{64}$/.test(o.k)) return;
      self.call = { id: o.id, nx: nx, dir: 'in', state: 'ringing', key: o.k, createdAt: Date.now(), sendSeq: 0, vSeq: 0, lastRx: 0, peerCodecs: o.co || 'ulaw', video: o.v === 1, sinRed: o.sr === 1, offerMid: mid || '' };
      self._importKey(o.k).then(function(k) { if (self.call && self.call.id === o.id) self.call.cryptoKey = k; });
      // #dueño 01-11 (diagnóstico vídeo): una llamada entrante por INTERNET solo va en tiempo real por Tor directo (el
      // vídeo SOLO por Tor), y la conexión onion entre los dos tarda en enlazar. Encender Tor YA, al LLEGAR la oferta
      // (mientras suena), no al aceptar: así la 1ª videollamada enlaza antes y el vídeo aparece sin tener que rellamar.
      var inLink = self._link(nx);
      if (inLink && inLink.indexOf('net:') === 0 && self.ble && self.ble.net && typeof self.ble.net.ensureTor === 'function') self.ble.net.ensureTor();
      console.log('[CALL] Llamada entrante de ' + nx + ' (' + o.id + ')');
      _emit(self._ev, self.state());
      self._signal(nx, 'ring', { tr: 1 }); // ¿sigue llamando? (si no, contesta 'end' y deja de sonar); P2·F2: el ring lleva el id de la llamada (acuse: «Sonando…») y tr:1 (sabe trickle ICE)
      self._ringTimer = setTimeout(function() { if (self.call && self.call.id === o.id && self.call.state === 'ringing') self._finish('missed', true); }, window.NEXO_CALL_RING_MS || RING_MS);
      return;
    }
    if (!c || c.id !== o.id || c.nx !== nx) {
      // De una llamada que aquí ya no existe: se apunta y, si el otro la cree viva, se le dice que terminó
      if (o.op !== 'end') { self._markDead(o.id); if (o.op === 'accept' || o.op === 'ring') { _emit('nexo:callLlego', { nx: nx, id: o.id }); self._signal(nx, 'end', { id: o.id }); } } // F-283: le llegó, aunque yo ya colgué
      else self._markDead(o.id);
      return;
    }
    c.llego = true; if (o.op === 'ring') { // F-283: contestó algo = le llegó. P2·F2: acuse del contacto llamado, de ESTA llamada (arriba ya se comprobó id y nx): «Sonando…»
      if (c.dir === 'out' && c.state === 'calling') self._set({ rang: true, noReach: false, peerTr: o.tr === 1 });
      return;
    }
    // 3217: el otro me unió por su teléfono (puente) con alguien más: quién (máx. 4, NEXO ID y el nombre que él le tiene); [] = ya no
    if (o.op === 'conf') {
      var who = (Array.isArray(o.who) ? o.who : []).slice(0, 4).filter(function(w) { return w && /^nx[0-9a-z]{8}$/.test(_nid(w.nx)) && _nid(w.nx) !== nx; })
        .map(function(w) { return { nx: _nid(w.nx), n: corta(String(w.n || '').replace(/[\u0000-\u001f\u007f]/g, '').trim(), 32) }; });
      console.log('[CALL] ' + nx + (who.length ? ' me unió con ' + who.map(function(w) { return w.nx; }).join(', ') : ': ya no hay nadie más'));
      self._set({ conf: who });
      return;
    }
    if (o.op === 'rtc' && o.t === 'again') { // 3156: el otro cambió de red: rehacer la conexión directa ya (la abre el que llama)
      c.netTrouble = true; c.p2pQuick = 0;
      if (c.dir === 'out') { if (self.p2p) self.p2p.close(nx); c.p2pOk = false; c.p2pRetryAt = 0; console.log('[CALL] ' + nx + ' cambió de red: rehago la conexión directa'); self._p2pTick(c); }
      return;
    }
    if (o.op === 'rtc') { // dueño 13-11: conexión directa por internet
      // 23-12: solo con la llamada contestada; lo que llega antes se guarda (la última oferta y sus candidatos) y se atiende al contestar (_begin)
      if (c.state !== 'active') {
        if (o.t === 'offer' && typeof o.sdp === 'string' && o.sdp.length <= 20000) c.rtcAntes = [o].concat((c.rtcAntes || []).filter(function(x) { return x.t === 'cand' && x.a === o.a; }));
        else if (o.t === 'cand' && (c.rtcAntes || (c.rtcAntes = [])).length <= 40 && JSON.stringify(o).length < 2000) c.rtcAntes.push(o);
        return;
      }
      if (self.p2p) self.p2p.onSignal(nx, o);
      return;
    }
    // #dueño 01-11 (GRAVE): el otro entró/salió de una llamada telefónica y retuvo la suya. Marcar peerHeld para que
    // NUESTRO vigilante tampoco corte por silencio mientras él está en pausa; al volver (unhold) reiniciar el reloj.
    if (o.op === 'hold' || o.op === 'unhold') {
      c.peerHeld = (o.op === 'hold');
      if (!c.peerHeld) c.lastRx = Date.now();
      self._set({ peerHeld: c.peerHeld });
      return;
    }
    if (o.op === 'accept' && c.dir === 'out' && c.state === 'calling') {
      clearTimeout(self._ringTimer); clearTimeout(self._noReachTimer);
      if (typeof o.co === 'string' && /^[a-z0-9,]{1,40}$/.test(o.co)) c.peerCodecs = o.co; // (una build anterior no lo dice; P1·F1a: «opus2» lleva dígito)
      self._begin(); return;
    }
    if (o.op === 'reject') { self._finish('rejected', false); return; }
    if (o.op === 'busy') { self._finish('busy', false); return; }
    if (o.op === 'end') { self._finish(c.state === 'active' ? 'ended' : (c.dir === 'in' ? 'missed' : 'cancelled'), false); }
  }

  _finish(reason, notifyPeer) {
    var self = this, c = self.call;
    if (!c) return;
    if (self.lane === 1) _telecom('end', { to: c.nx });  // parte 2 (#220: la segunda llamada no pasa por Telecom): cerrar la llamada Telecom saliente (idempotente; no-op si no había)
    self._markDead(c.id);
    try { if (self.ble && self.ble.calidad) self.ble.calidad.llamadaFin(c.nx); } catch (eQ) {}
    self._dropOffer(c.offerMid);
    clearTimeout(self._ringTimer); clearTimeout(self._noReachTimer); clearInterval(self._silenceTimer);
    if (self.lane === 1) _pipActive(false); // llamada terminada → ya no entrar en miniatura
    if (c.screen) this._screenStop(c, 'colgó'); // 13-11: la captura de pantalla no sigue tras colgar
    if (notifyPeer) self._signal(c.nx, 'end');
    if (self.p2p) self.p2p.end(c.nx); // la conexión directa (y su servidor de paso) es de esta llamada
    var secs = c.startedAt ? Math.round((Date.now() - c.startedAt) / 1000) : 0;
    if (c.startedAt) try { self._diag(c, 'Al colgar (' + secs + ' s)'); } catch (e) {}
    if (c.startedAt) try { callPowerEnd(c, secs); } catch (e) {} // 3256
    if (c.gasto) console.log('[CALL] Datos de la llamada (' + secs + ' s): ' + gastoTexto(c.gasto)); // F-141
    if (c.vOrden) c.vOrden.cierra(); // F-232
    if (c.vbt) c.vbt.para(true);
    if (c.media && c.media.stop) { try { c.media.stop(); } catch (e) {} }
    self.lastEnded = { id: c.id, nx: c.nx, at: Date.now(), active: !!c.startedAt, video: !!c.video }; // #221: «Agregar» la pasa a grupo y el otro entra solo (3216: video)
    var br = self._br(), brEnd = br ? (br.ending ? 'me' : 'peer') : ''; // 3217
    self.call = null;
    if (br) br.laneEnded(self); // 3217: con una sola, ya no hay puente (la otra sigue conmigo)
    if (self.ble && typeof self.ble._afterCallRadio === 'function') { try { self.ble._afterCallRadio(); } catch (e) {} } // 3058: sale lo que esperó a colgar
    if (self.ble && typeof self.ble._resumeLoneCall === 'function') { try { self.ble._resumeLoneCall(); } catch (e) {} } // #222: la que quedó en espera vuelve
    console.log('[CALL] Fin (' + reason + ', ' + secs + ' s; voz enviada ' + self.stats.sent + ', recibida ' + self.stats.got + ')');
    _emit(self._ev, { id: c.id, nx: c.nx, dir: c.dir, state: 'ended', reason: reason, seconds: secs, video: !!c.video, offerMid: c.offerMid || '', bridged: brEnd });
    self._log(c.nx, reason, secs, c.dir === 'out', c.video, { id: c.id, st: c.startedAt ? 'read' : c.llego ? 'delivered' : 'sent' });
  }

  // Línea en el chat (solo en este teléfono)
  _log(nx, reason, secs, own, video, sal) {
    if (reason === 'merged' && !secs) return; // 3216 («Unir»): la que sonaba pasó a la llamada de grupo: ni «perdida» ni «cancelada»
    var w = video ? t('call_log_video', '🎥 Videollamada') : t('call_log_voice', '📞 Llamada'), ic = video ? '🎥' : '📞';
    var txt = secs > 0 ? w + ' · ' + Math.floor(secs / 60) + ':' + ('0' + (secs % 60)).slice(-2)
      : reason === 'missed' ? w + t('call_log_missed', ' perdida')
      : reason === 'busy' ? ic + t('call_log_busy', ' Ocupado')
      : reason === 'rejected' || reason === 'rejected_by_me' ? w + t('call_log_rejected', ' rechazada')
      : reason === 'unanswered' ? ic + t('call_log_no_answer', ' Sin respuesta')
      : w + t('call_log_cancelled', ' cancelada');
    _emit('nexo:callLog', { nx: nx, text: txt, own: !!own, missed: reason === 'missed', callId: sal && sal.id, callSt: own && sal ? sal.st : undefined });
  }
}

export function createCalls(ble, mediaFactory, opts) { return new Calls(ble, mediaFactory, opts); }
