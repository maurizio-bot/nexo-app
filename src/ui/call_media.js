/**
 * call_media.js v1.1 (ronda 2758) — Audio de las llamadas (lo usa calls.js).
 * Micrófono (con cancelación de eco y de ruido) → paquetes de ~100 ms → calls.js los cifra y envía.
 * Lo que llega se reproduce con un colchón de ~150 ms (absorbe los saltos de la radio).
 * Formato de cada paquete:  [códec 1 byte][n.º de tramas 1 byte]{[largo 2 bytes][trama]}…
 *   códec 1 = Opus 16 kb/s (WebCodecs, ~2 KB/s: cabe por Bluetooth)   códec 2 = μ-law 8 kHz (si no hay Opus: 8 KB/s)
 * El códec lo elige quien envía según lo que soporta él y lo que dijo el otro en la oferta (calls.js).
 * Videollamada (opts.video): cámara a 320x240 y 15 fps, VP8 con WebCodecs (~300 kb/s, una imagen completa cada 2 s);
 * cada imagen es un paquete [1 = completa / 0 = diferencia][datos]. Vista propia (media.localVideo) y la del otro
 * (media.remoteCanvas): las coloca calls_ui.js.
 * Ronda 2769 (informe del dueño: en videollamadas Vivo ↔ S24 a veces el S24 salía "sin cámara", el otro veía negro y no
 * se le oía; al apagar y encender la cámara volvía). Reproducido en tests/sim/callmedia.js:
 *  - micrófono y cámara se piden por separado (un fallo de la cámara ya no deja sin voz, ni al revés) y, si están
 *    ocupados un momento (NotReadableError, AbortError: la llamada anterior, otra app), se reintenta;
 *  - sin cámara al empezar se sigue con voz y se reintenta la cámara; cuando abre, entra el vídeo;
 *  - vigilante cada segundo: micrófono o cámara cortados por el sistema → se vuelven a pedir; cámara abierta sin
 *    imágenes → se reanuda y, si no, se vuelve a abrir; audio en pausa → se reanuda; codificador caído → se rehace;
 *  - imagen del otro: el decodificador que falla se rehace (antes quedaba cerrado: negro hasta colgar) y, si llega vídeo
 *    sin imagen, se pide una imagen completa al otro (opts.onNeedKey → media.requestKey en el otro);
 *  - el estado de la cámara y del micrófono se avisa (opts.onState) para la pantalla de los dos.
 * Ronda 2772 (informe del dueño: "el vídeo recibido no está en espejo: si volteo la cara a la derecha, en el otro se ve al
 * lado contrario" y "la imagen se ve muy cerca, un poco deformada"). Reproducido en tests/sim/videoframe.js (cámara en
 * vertical, como un teléfono en la mano): la imagen se metía a la fuerza en 320x240 apaisado (el navegador recortaba
 * la de la cámara, o se estiraba) y el otro, para llenar su pantalla vertical, solo veía el 35 % de ella. Ahora:
 *  - la imagen que se manda conserva la forma de la cámara (en vertical, 360x480) y la cámara se pide sin recortes
 *    (resizeMode: 'none'); si cambia (girar el teléfono, la otra cámara) se rehace el codificador con el tamaño nuevo;
 *  - el espejo lo pone el que recibe (calls_ui.js, con la cámara de delante del otro: lo sabe por su estado 'c'), no
 *    los píxeles: así se puede quitar (Perfil) y lo que se enseña a la cámara de detrás nunca sale al revés;
 *  - el que recibe dibuja la imagen con su forma (calls_ui.js la muestra entera o a toda la pantalla según quepa;
 *    dos toques para cambiarlo);
 *  - una imagen completa cada 5 s (antes cada 2 s; si falta una, el otro la pide igual: menos datos y batería);
 *  - codificador en modo tiempo real (latencyMode 'realtime': menos trabajo por imagen, menos batería).
 * Ronda 2772 (pedido del dueño: "filtros" en el micrófono y "si uno habla, el micrófono del otro se baja un
 * porcentaje"): la voz que sale pasa por call_voice_fx.js (paso alto, bajar el micrófono mientras suena el otro salvo
 * que se hable a la vez, puerta de ruido y limitador; opts.voiceFx, lo pone ble_interface.js). Lo que suena del otro se
 * le avisa con su nivel y su hora en el reloj del audio. Opus en modo voz ('voip', complejidad 5: menos batería).
 * Ronda 2772 (eco): primero se abre el micrófono y después la salida de audio. Chrome pone el teléfono en modo
 * llamada al abrir el micrófono y solo la salida creada después va como voz de llamada; la de antes iba como música y el
 * cancelador de eco del teléfono podía no tenerla en cuenta. Con cascos o Bluetooth no se baja el micrófono (no hay eco).
 */
import { createCapture } from './call_capture.js';
import { crearVq, VQ_NIVELES } from './call_video_q.js'; import { crearEscala } from './call_escala.js'; // F20: calidad de vídeo por calor y atasco · F-256
import { CHICO_LADO } from './call_chico.js'; // F-141
import { readPower } from './call_power.js';
import { chipPregunta, chipEnc, chipDec, chipMedida, crearChip, chipOn } from './call_chip.js'; // F-210: vídeo por el chip (H.264)
import { videoBtOn } from './voz_bt.js'; import { crearCuadro, abreVp8 } from './call_cuadro.js'; // F-210: la imagen de la cámara, directa al codificador, con su color
var VW = 320, VH = 240, FPS = 15;
var VLONG = 480;                               // ronda 2772: lado largo de la imagen que se manda (la otra, según la cámara)
var RATE = 48000;
// P1·F1a (llamada ~300 ms, 15-12): el paquete de voz retenía hasta 100 ms (≈5 tramas Opus): ahora 40 ms (2 tramas; como WebRTC/RingRTC,
// 20–40 ms) y el primero sale ya. μ-law sigue con su trama de 100 ms.
var PACKET_MS = 40;
// P1·F1a: con 'opus2' (los dos lo anuncian) cada paquete lleva también las RED_N tramas anteriores (redundancia RFC 2198, como audio/red de
// Chrome: WebCodecs no decodifica el FEC de Opus): una pérdida suelta no deja hueco. Formato 3: [3, n, índice de la 1.ª trama (4 B), tramas].
var RED_N = 2;
function _hasRed(co) { return /(^|,)opus2(,|$)/.test(String(co || '')); }
// Ronda 2769
var GUM_RETRY_MS = [400, 1000, 2000];          // micrófono o cámara ocupados un momento: reintentos al abrir
var CAM_RETRY_MS = 4000, CAM_RETRY_MAX = 15;   // sin cámara: otro intento cada 4 s (~1 min)
var CAM_DENY_MAX = 3;                          // #dueño 01-11: NotAllowedError al activar la cámara suele ser transitorio (cámara ocupada por la llamada previa o app recién en primer plano): unos pocos reintentos antes de rendirse a solo voz
var MIC_RETRY_MS = 3000;
var WATCH_MS = 1000;
var NO_FRAMES_MS = 2000;                       // cámara abierta sin imágenes: se reanuda; el doble: se vuelve a abrir
var STALL_MS = 3000;                           // llega vídeo del otro pero no sale imagen
var KEY_REQ_MS = 1500;                         // pedir imagen completa al otro, como mucho cada 1,5 s

// Ronda 2772: Opus en modo voz si el navegador lo admite (si no, como antes)
var OPUS_BASE = { codec: 'opus', sampleRate: RATE, numberOfChannels: 1, bitrate: 16000 };
var _opusCfgP = null;
function _opusConfig() {
  if (!_opusCfgP) {
    var rich = Object.assign({}, OPUS_BASE, { opus: { application: 'voip', signal: 'voice', complexity: 5 } });
    _opusCfgP = window.AudioEncoder && typeof window.AudioEncoder.isConfigSupported === 'function'
      ? Promise.resolve(window.AudioEncoder.isConfigSupported(rich)).then(function(r) { return r && r.supported ? rich : OPUS_BASE; }, function() { return OPUS_BASE; })
      : Promise.resolve(OPUS_BASE);
  }
  return _opusCfgP;
}

function _hasOpus() {
  if (typeof window.AudioEncoder !== 'function' || typeof window.AudioDecoder !== 'function') return Promise.resolve(false);
  var cfg = { codec: 'opus', sampleRate: RATE, numberOfChannels: 1, bitrate: 16000 };
  return Promise.all([window.AudioEncoder.isConfigSupported(cfg), window.AudioDecoder.isConfigSupported({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1 })])
    .then(function(r) { return !!(r[0] && r[0].supported && r[1] && r[1].supported); }).catch(function() { return false; });
}

// μ-law (G.711)
function _ulawEnc(s) {
  var x = Math.max(-1, Math.min(1, s)) * 32635, sign = x < 0 ? 0x80 : 0;
  if (sign) x = -x;
  x += 132;
  var exp = 7;
  for (var m = 0x4000; (x & m) === 0 && exp > 0; m >>= 1) exp--;
  var man = (x >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | man) & 0xff;
}
function _ulawDec(u) {
  u = ~u & 0xff;
  var sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f;
  var x = ((man << 3) + 132) << exp;
  x -= 132;
  return (sign ? -x : x) / 32635;
}

function _pack(codec, frames, idx) {
  var h = codec === 3 ? 6 : 2;
  var len = h + frames.reduce(function(n, f) { return n + 2 + f.length; }, 0);
  var out = new Uint8Array(len), o = h;
  out[0] = codec; out[1] = frames.length;
  if (codec === 3) { idx = idx >>> 0; out[2] = idx >>> 24; out[3] = (idx >>> 16) & 255; out[4] = (idx >>> 8) & 255; out[5] = idx & 255; }
  frames.forEach(function(f) { out[o] = f.length >> 8; out[o + 1] = f.length & 255; out.set(f, o + 2); o += 2 + f.length; });
  return out;
}
export function unpackCallPacket(u8) {
  if (!u8 || u8.length < 2) return null;
  var codec = u8[0], n = u8[1], o = codec === 3 ? 6 : 2, frames = [], idx = 0;
  if (codec === 3) { if (u8.length < 6) return null; idx = ((u8[2] << 24) | (u8[3] << 16) | (u8[4] << 8) | u8[5]) >>> 0; }
  for (var i = 0; i < n && o + 2 <= u8.length; i++) {
    var l = (u8[o] << 8) | u8[o + 1];
    if (o + 2 + l > u8.length) return null;
    frames.push(u8.subarray(o + 2, o + 2 + l)); o += 2 + l;
  }
  return codec === 3 ? { codec: codec, frames: frames, idx: idx } : { codec: codec, frames: frames };
}

function _hasVp8() {
  if (typeof window.VideoEncoder !== 'function' || typeof window.VideoDecoder !== 'function' || typeof window.VideoFrame !== 'function') return Promise.resolve(false);
  return window.VideoEncoder.isConfigSupported({ codec: 'vp8', width: VW, height: VH, bitrate: 300000, framerate: FPS })
    .then(function(r) { return !!(r && r.supported); }).catch(function() { return false; });
}

// Ronda 2769: ocupado un momento (se reintenta) o definitivo (permiso denegado, no hay)
function _busy(e) { var n = e && e.name; return n === 'NotReadableError' || n === 'AbortError' || n === 'TrackStartError'; }
function _final(e) { var n = e && e.name; return n === 'NotAllowedError' || n === 'PermissionDeniedError' || n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'SecurityError'; }
// #dueño 01-11: fallo DURO de cámara (reintentar no sirve): no hay cámara o contexto inseguro. El permiso denegado
// (NotAllowedError) NO entra aquí: al activar la cámara en una llamada suele ser transitorio en Android (cámara
// ocupada por la llamada anterior, o la app recién volviendo a primer plano), así que se reintenta unas veces.
function _hardFinal(e) { var n = e && e.name; return n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'SecurityError'; }
function _stopAll(s) { try { s.getTracks().forEach(function(t) { t.stop(); }); } catch (e) {} }

// Ronda 2761: lo que este teléfono puede recibir (va en la oferta y en la respuesta; antes se anunciaba Opus siempre)
export function callCodecs() { return Promise.all([_hasOpus(), chipPregunta()]).then(function(r) { return (r[0] ? 'opus2,opus,ulaw' : 'ulaw') + (r[1] ? ',h264' : '') + (typeof window.VideoDecoder === 'function' ? ',vcol' + (r[0] && videoBtOn() && typeof window.VideoEncoder === 'function' ? ',vbt' : '') : ''); }); } // P1·F1a: opus2 = Opus con RED

export function createCallMedia(opts) {
  var onPacket = opts.onPacket, peerCodecs = String(opts.codecs || 'ulaw');
  var noCapture = !!opts.noCapture; // #128 grupo: instancia que SOLO reproduce (mezcla un tramo), sin micrófono
  var onState = typeof opts.onState === 'function' ? opts.onState : function() {};
  var onNeedKey = typeof opts.onNeedKey === 'function' ? opts.onNeedKey : function() {};
  // #138: cameraStart:false = capaz de vídeo pero la cámara NO se abre al arrancar (se enciende luego con camera(true), sin
  // re-llamar). Por defecto true (la videollamada 1-a-1 abre la cámara al empezar, como siempre).
  var wantVideo = !!opts.video, camStart = opts.cameraStart !== false, venc = null, vdec = null, vTimer = null, vN = 0, vIn = 0, vGotKey = false, camOn = camStart, vcanvas = null, vctx = null;
  var facing = 'user', forceKey = false, localV = null;
  // 13-11 (dueño): compartir pantalla. Las imágenes llegan del nativo (JPEG) y se mandan en lugar de la cámara; se codifica
  // solo cuando hay imagen nueva (como mucho SCR_FPS por segundo) y, con la pantalla quieta, una cada segundo (el otro no la
  // da por perdida); lado largo SCR_LONG para que las letras se lean.
  var screenOn = false, scrImg = null, scrNew = false, scrEncAt = 0, scrW = 0, scrH = 0, scrN = 0;
  var SCR_LONG = 960, SCR_FPS = 5;
  // Compartir pantalla parte 3 (dueño 13-11): por Bluetooth no cabe vídeo; la pantalla va como DIAPOSITIVAS: una imagen pequeña
  // (lado largo SLIDE_LONG, JPEG) cuando cambia, como mucho cada SLIDE_MS (y la misma cada SLIDE_KEEP_MS), en partes de
  // SLIDE_PART bytes espaciadas SLIDE_GAP_MS (intercaladas con la voz: no la cortan). opts.wantSlides() dice si el camino de
  // ahora es así; opts.onSlidePacket(parte) la manda. El otro las junta (slidePart) y las pinta donde va el vídeo.
  var SLIDE_LONG = 360, SLIDE_Q = 0.45, SLIDE_MS = 5000, SLIDE_KEEP_MS = 15000, SLIDE_PART = 1800, SLIDE_GAP_MS = 120, SLIDE_MAX = 40000;
  var wantSlides = typeof opts.wantSlides === 'function' ? opts.wantSlides : function() { return false; };
  // Dueño 13-11 («sí, la cámara también en baja calidad por relés»): por internet por relés (sin Tor directo) la CÁMARA va en
  // imágenes pequeñas (CAM_SLIDE_LONG, cada CAM_SLIDE_MS) por el mismo canal de diapositivas; opts.wantCamSlides() lo dice.
  var CAM_SLIDE_LONG = 240, CAM_SLIDE_Q = 0.4, CAM_SLIDE_MS = 2000;
  var wantCamSlides = typeof opts.wantCamSlides === 'function' ? opts.wantCamSlides : function() { return false; };
  var camSlideMs = typeof opts.camSlideMs === 'function' ? opts.camSlideMs : function() { return CAM_SLIDE_MS; }; // 3058: por Bluetooth, 4 s
  var camSlideAt = 0, camVa = -1; // camVa: por dónde va el <video> de mi cámara (si avanza, la cámara está viva aunque aún no toque mandar imagen)
  var slideAt = 0, slideNew = false, slideId = 0, slideCanvas = null, slideSending = false, slidesIn = new Map(), lastSlideAt = 0;
  var vstats = window.NEXO_callVideoStats = { sent: 0, keys: 0, decoded: 0, bytes: 0, frames: 0, keyReq: 0, encErr: 0, decErr: 0 };
  window.NEXO_callAudioStats = { samples: 0, seconds: 0, energy: 0 }; // por llamada
  var media;
  var ctx = null, stream = null, src = null, cap = null, enc = null, dec = null, codec = 0, muted = false;
  var vfx = null, opusCfg = OPUS_BASE, aecInfo = ''; // ronda 2772: filtros de voz (call_voice_fx.js), Opus, cancelador de eco
  var pending = [], pendingSince = 0, playAt = 0, ts = 0, decTs = 0, lastSentAt = 0;
  var chip = crearChip(opts.chip || null), vChip = false, vFmt = 0; chip.par(peerCodecs); // F-210: formato de lo que mando / de lo que me llega (call_cuadro.js; 1 = H.264)
  var red = _hasRed(peerCodecs), redHist = [], txIdx = 0, rxIdx = -1; // P1·F1a: RED (índice de trama al mandar / siguiente esperada al recibir)
  var ulawBuf = [];
  // P1·F1b: colchón adaptativo (como NetEQ, simplificado): jitter de llegada de los últimos 50 paquetes de voz; PLC de una trama perdida
  var jit = [], lastArr = -1, rxCodec = 0, lastPcm = null, plcN = 0, recortes = 0, vozTirada = 0, jp95 = 0, held = null, heldTimer = null, tardeN = 0; // P1·F1b r2: jp95 en caché; held = paquete con hueco esperando a los que faltan
  function _nowMs() { return typeof opts.now === 'function' ? opts.now() : (typeof performance !== 'undefined' ? performance.now() : Date.now()); }
  function _calcP95() { if (!jit.length) return 0; var a = jit.slice().sort(function(x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.ceil(0.95 * a.length) - 1)]; }
  function jitterP95() { return jp95; } // P1·F1b r2: se recalcula solo al añadir una muestra
  function colchon() { return jit.length < 10 ? 0.08 : Math.max(0.04, Math.min(0.20, jitterP95() + 0.02)); } // s
  // Ronda 2761: para el diagnóstico (calls.js lo escribe cada 5 s): nivel del micrófono y audio reproducido
  var mic = { blocks: 0, energy: 0, peak: 0, encErr: 0 };
  // Ronda 2768: colgada (lo que se abra después se cierra) y un solo "Girar" a la vez
  var stopped = false, flipping = null;
  // Ronda 2769: estado de la cámara ('on' | 'off' | 'retry' | 'none') y del micrófono ('on' | 'retry' | 'none') y vigilante
  var camState = '', micState = '', camErr = '', micErr = '', watchTimer = null;
  var camOpening = false, camTries = 0, camDenied = 0, camNextTry = 0, camReopens = 0, lastFrameAt = 0, playTriedAt = 0;
  var micOpening = false, micNextTry = 0, micReopens = 0, lastResumeAt = 0;
  // 3152 (diagnóstico S24 16-11: videollamada de 219 s en la que el S24 no mandó NADA): un getUserMedia pedido con la app en
  // segundo plano no contesta hasta volver (y la llamada entera pasó así). Se apunta cuándo se pidió y cuándo se vio la app oculta:
  // si al volver a la vista sigue sin contestar, se abandona (lo que llegue tarde se cierra) y se pide otra vez
  var micGen = 0, camGen = 0, micOpenAt = 0, camOpenAt = 0, hiddenAt = 0;
  var rxVideoAt = 0, firstRxAt = 0, lastDecodedAt = 0, lastKeyReq = 0, stallResetAt = 0;
  // 3217 («Unir» con mi teléfono de PUENTE, call_bridge.js): tap = a quién le paso la voz del otro ya decodificada; mixQ = la voz del
  // otro participante (la de mi otra llamada) que se suma a mi micrófono antes de codificar. Colchón de MIX_PREFILL (llega en paquetes
  // de 100 ms) y como mucho MIX_MAX (si se acumula, se tira lo más viejo: poco retraso). Sin puente, nada de esto trabaja.
  var tap = null, mixQ = [], mixLen = 0, mixOff = 0, mixPrimed = false, mixStat = { s: 0, drop: 0 };
  var MIX_PREFILL = Math.round(RATE * 0.15), MIX_MAX = Math.round(RATE * 0.5);

  var camAt = 0; function setState(cam, micS) { // camAt: desde cuándo da la cámara (F-288)
    var changed = false;
    if (cam && cam !== camState) { camState = cam; changed = true; }
    if (micS && micS !== micState) { micState = micS; changed = true; }
    if (changed) try { onState({ cam: wantVideo ? camState || 'retry' : 'none', mic: micState || 'retry', camErr: camErr, micErr: micErr }); } catch (e) {}
  }

  function flush(force) {
    if (!pending.length) return;
    if (!force && Date.now() - pendingSince < PACKET_MS && txIdx > 0) return; // P1·F1a: el primero sale ya
    var f = pending; pending = [];
    lastSentAt = Date.now();
    if (codec === 1 && red) {
      var all = redHist.concat(f), i0 = txIdx - redHist.length;
      txIdx += f.length; redHist = all.slice(-RED_N);
      onPacket(_pack(3, all, i0));
      return;
    }
    txIdx += f.length;
    onPacket(_pack(codec, f));
  }
  function queueFrame(u8) {
    if (!pending.length) pendingSince = Date.now();
    pending.push(u8);
    flush(codec === 2); // μ-law: cada trama ya son 100 ms (sale sola: menos retraso)
  }
  // #dueño 02-11 (diagnóstico de llamada en el coche: «se escucha más bajo que WhatsApp», volumen 5-7/15): la voz salía
  // DIRECTA a la salida, sin ganancia. Se mete una ganancia (1.8×) + un limitador (DynamicsCompressor) para subir el
  // volumen sin distorsionar ni saturar. Se crea una sola vez por AudioContext (ctx.__nexoOut). Si el entorno no tiene
  // estos nodos (p. ej. el mock del simulador), cae a ctx.destination igual que antes (cero regresión).
  function outputNode() {
    try {
      if (!ctx) return null;
      if (ctx.__nexoOut) return ctx.__nexoOut;
      if (ctx.createGain && ctx.createDynamicsCompressor) {
        var g = ctx.createGain(); g.gain.value = 1.8;
        var comp = ctx.createDynamicsCompressor();
        try { comp.threshold.value = -4; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.12; } catch (e) {}
        g.connect(comp); comp.connect(ctx.destination);
        ctx.__nexoOut = g; return g;
      }
    } catch (e) {}
    return ctx.destination;
  }
  // P1·F1b r2: decodificar tramas en orden
  function decFr(fr) {
    fr.forEach(function(f) {
      try { dec.decode(new window.EncodedAudioChunk({ type: 'key', timestamp: decTs, data: f })); decTs += 20000; } catch (e) {}
    });
  }
  // P1·F1b r2: PLC solo si la última voz es reciente (< 200 ms): UN trozo a la mitad de volumen
  function plc1() {
    if (!lastPcm || _nowMs() - lastPcm.at >= 200) return;
    var cf = new Float32Array(lastPcm.f.length); for (var q = 0; q < cf.length; q++) cf[q] = lastPcm.f[q] * 0.5;
    plcN++; playPcm(cf, lastPcm.rate);
  }
  // P1·F1b r2: procesa un paquete RED (codec 3) en orden de índice; conceal = hay hueco ya vencido → PLC una vez
  function rx3go(p, conceal) {
    var fr = p.frames;
    if (rxIdx >= 0 && p.idx + fr.length + 250 < rxIdx) rxIdx = -1; // el otro reinició
    if (conceal && rxIdx >= 0 && p.idx > rxIdx) plc1();
    fr = fr.slice(Math.min(rxIdx < 0 ? 0 : Math.max(0, rxIdx - p.idx), fr.length));
    if (!fr.length) { tardeN++; return; } // llegó tarde: ya sonó o se tapó
    rxIdx = Math.max(rxIdx, p.idx + p.frames.length);
    decFr(fr);
  }
  function heldFlush(conceal) {
    if (heldTimer) { clearTimeout(heldTimer); heldTimer = null; }
    var h = held; held = null; if (h) rx3go(h.p, conceal);
  }
  function rx3(p) {
    if (held && _nowMs() >= held.until) heldFlush(true); // venció la espera: se tapa el hueco
    if (rxIdx >= 0 && p.idx > rxIdx && p.idx + p.frames.length + 250 >= rxIdx) { // hueco: se espera un poco a los que faltan (desorden)
      if (held) heldFlush(true);
      if (p.idx > rxIdx) {
        var w = Math.min(colchon() / 2, 0.04) * 1000;
        held = { p: p, until: _nowMs() + w };
        heldTimer = setTimeout(function() { heldTimer = null; if (!stopped && dec) heldFlush(true); }, w);
        return;
      }
    }
    rx3go(p, false);
    if (held && held.p.idx <= rxIdx) heldFlush(false); // lo que faltaba llegó a tiempo: en orden y sin PLC
  }
  function playPcm(f32, rate) {
    if (!ctx) return;
    if (tap) try { tap(f32, rate); } catch (e) {} // 3217: la voz del otro también va a mi otra llamada (puente)
    // Para el diagnóstico (y las pruebas): cuánto audio llegó a reproducirse y con qué volumen medio
    var st = window.NEXO_callAudioStats = window.NEXO_callAudioStats || { samples: 0, seconds: 0, energy: 0 };
    var e2 = 0; for (var k = 0; k < f32.length; k++) e2 += f32[k] * f32[k];
    st.samples += f32.length; st.seconds += f32.length / rate; st.energy += e2;
    var buf = ctx.createBuffer(1, f32.length, rate);
    buf.copyToChannel ? buf.copyToChannel(f32, 0) : buf.getChannelData(0).set(f32);
    var s = ctx.createBufferSource();
    s.buffer = buf; s.connect(outputNode() || ctx.destination);
    var now = ctx.currentTime;
    if (playAt > now + 0.6) { vozTirada++; return; } // ronda 2768: demasiado adelantado (ráfaga tras un atasco): se descarta (antes sonaban varios a la vez)
    var adapt = rxCodec !== 2, cj = adapt ? colchon() : 0.15;
    // P1·F1b: crece rápido, baja lento: con más adelanto que el colchón + 80 ms, solo se tira un trozo casi en silencio (la voz no se corta)
    // F-126: aquí se tiraba voz desde 0,4 s de adelanto: tras un parón de 0,3 s (teléfono cargado) el colchón más lo atrasado ya pasaba de ahí.
    // El tope es el de arriba (0,6 s); el retraso se recupera en los silencios, con la línea siguiente
    if (adapt && playAt - now > cj + 0.08 && Math.sqrt(e2 / (f32.length || 1)) < 0.01) { recortes++; return; }
    if (playAt < now + (adapt ? Math.min(0.05, cj / 2) : 0.05)) playAt = now + cj; // colchón (P1·F1b: adaptativo; μ-law 150 ms)
    s.start(playAt);
    // Ronda 2772: el filtro del micrófono sabe cuándo y cuán fuerte suena el otro (para bajar su eco)
    if (vfx) try { vfx.far(Math.sqrt(e2 / (f32.length || 1)), playAt, playAt + buf.duration); } catch (e) {}
    // 3301: en grupo este decodificador solo reproduce: lo que suena se le avisa a la captura (su filtro baja el eco de TODOS)
    if (typeof opts.onFar === 'function') try { opts.onFar(Math.sqrt(e2 / (f32.length || 1)), playAt - now, buf.duration); } catch (e) {}
    playAt += buf.duration;
  }

  // Ronda 2769: getUserMedia con reintentos si está ocupado un momento
  function gum(c, label) {
    var tries = 0;
    function attempt() {
      return navigator.mediaDevices.getUserMedia(c).catch(function(e) {
        if (!stopped && _busy(e) && tries < GUM_RETRY_MS.length) {
          var wait = GUM_RETRY_MS[tries++];
          console.warn('[CALL] ' + label + ' (' + e.name + '): otro intento en ' + wait + ' ms');
          return new Promise(function(r) { setTimeout(r, wait); }).then(attempt);
        }
        throw e;
      });
    }
    return attempt();
  }
  function openCamStream(f) {
    // Ronda 2772: sin recortes ni estirados del navegador (antes 320x240 "ideal": en vertical recortaba la imagen)
    return gum({ video: camPide({ facingMode: f }) }, 'Cámara ocupada').catch(function(e) {
      if (e && (e.name === 'OverconstrainedError' || e.name === 'ConstraintNotSatisfiedError')) return gum({ video: { facingMode: f } }, 'Cámara ocupada');
      throw e;
    });
  }

  // Audio: el procesador (y el codificador) se montan una vez; el micrófono se conecta cuando abre (y si se vuelve a abrir)
  function setupAudio() {
    if (ctx || stopped) return; // (3152: una sola vez, también si el micrófono tardó y se montó antes)
    var AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ sampleRate: RATE });
    // #128 grupo: un decodificador de un tramo solo reproduce → ctx listo (y resume) y nada de micrófono/codificador
    if (noCapture) { if (ctx.state !== 'running' && ctx.resume) { lastResumeAt = Date.now(); ctx.resume().catch(function() {}); } return; }
    if (typeof opts.voiceFx === 'function') try { vfx = opts.voiceFx({ rate: RATE }); } catch (e) { vfx = null; }
    // Ronda 2772: el micrófono ya está abierto (va antes): se conecta aquí
    var at0 = stream && stream.getAudioTracks()[0];
    if (at0 && at0.readyState === 'live') { try { src = ctx.createMediaStreamSource(new MediaStream([at0])); } catch (e) {} }
    if (codec === 1) makeAudioEncoder();
    function procBlock(inp) {
      if (stopped) return;
      if (codec === 1 && (!enc || enc.state === 'closed') && Date.now() - encMadeAt > 1000) makeAudioEncoder(); // ronda 2769: falló: uno nuevo (si no, no salía voz)
      var data = muted ? new Float32Array(inp.length) : inp; // P1·F1c: inp ya es una copia propia (lote)
      var e1 = 0; for (var q = 0; q < inp.length; q++) e1 += inp[q] * inp[q];
      e1 = Math.sqrt(e1 / (inp.length || 1)); mic.blocks++; mic.energy += e1; if (e1 > mic.peak) mic.peak = e1;
      // Ronda 2772: filtros de voz (el bloque acaba de grabarse: termina "ahora" en el reloj del audio)
      if (vfx && !muted) try { var tEnd = ctx.currentTime; vfx.process(data, tEnd - data.length / RATE, tEnd); } catch (e) {}
      if (mixLen) mixInto(data); // 3217: + la voz del otro participante (puente); también con mi micrófono silenciado
      if (codec === 1) {
        try {
          var ad = new window.AudioData({ format: 'f32', sampleRate: RATE, numberOfFrames: data.length, numberOfChannels: 1, timestamp: ts, data: data });
          ts += Math.round(data.length * 1e6 / RATE);
          enc.encode(ad); ad.close();
        } catch (e) {}
      } else {
        // 48 kHz → 8 kHz (media de cada 6 muestras) → μ-law
        for (var i = 0; i + 6 <= data.length; i += 6) ulawBuf.push(_ulawEnc((data[i] + data[i + 1] + data[i + 2] + data[i + 3] + data[i + 4] + data[i + 5]) / 6));
        if (ulawBuf.length >= 800) { queueFrame(Uint8Array.from(ulawBuf.splice(0, 800))); }
      }
      flush(false);
    }
    cap = createCapture({ ctx: ctx, win: window, mic: mic, stopped: function() { return stopped; }, getSrc: function() { return src; }, onBlock: procBlock });
    cap.start(); // P1·F1c: worklet o ScriptProcessor 512 (call_capture.js)
    // Ronda 2761: si el sistema dejó el audio en pausa (sin un toque reciente), se activa; si no, ni suena ni graba
    if (ctx.state !== 'running' && ctx.resume) { lastResumeAt = Date.now(); ctx.resume().catch(function() {}); }
  }

  // 3217 (puente): la voz del otro (a 8 o 48 kHz) a la cola, a 48 kHz
  function mixIn(f32, rate) {
    if (stopped || !f32 || !f32.length) return;
    var x;
    if (!rate || rate === RATE) x = new Float32Array(f32);
    else { // de 8 kHz (μ-law) u otra a 48 kHz: interpolación lineal (voz: basta)
      var k = RATE / rate, n = Math.floor(f32.length * k); x = new Float32Array(n);
      for (var i = 0; i < n; i++) { var p = i / k, j = Math.floor(p), fr = p - j, a = f32[j], b = j + 1 < f32.length ? f32[j + 1] : a; x[i] = a + (b - a) * fr; }
    }
    mixQ.push(x); mixLen += x.length;
    while (mixLen - mixOff > MIX_MAX && mixQ.length > 1) { var d = mixQ.shift(); mixStat.drop += d.length - mixOff; mixLen -= d.length; mixOff = 0; }
  }
  function mixInto(data) {
    if (!mixPrimed) { if (mixLen - mixOff < MIX_PREFILL) return; mixPrimed = true; }
    for (var i = 0; i < data.length && mixQ.length;) {
      var h = mixQ[0], n = Math.min(h.length - mixOff, data.length - i);
      for (var k = 0; k < n; k++) { var v = data[i + k] + h[mixOff + k]; data[i + k] = v > 1 ? 1 : v < -1 ? -1 : v; }
      i += n; mixOff += n; mixStat.s += n / RATE;
      if (mixOff >= h.length) { mixQ.shift(); mixLen -= h.length; mixOff = 0; }
    }
    if (!mixQ.length) { mixPrimed = false; mixLen = 0; mixOff = 0; } // se vació: otra vez el colchón
  }
  function mixClear() { mixQ = []; mixLen = 0; mixOff = 0; mixPrimed = false; }

  var encMadeAt = 0;
  function makeAudioEncoder() {
    encMadeAt = Date.now();
    var me = enc = new window.AudioEncoder({
      output: function(chunk) { var b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); queueFrame(b); },
      error: function(e) { if (me === enc && ++mic.encErr <= 5) console.warn('[CALL] Opus: ' + (e && e.message) + ': se rehace'); }
    });
    enc.configure(opusCfg); // ronda 2772: en modo voz si se puede (_opusConfig)
  }

  function openMic(first) {
    if (micOpening || stopped) return Promise.resolve(false);
    micOpening = true; micOpenAt = Date.now();
    var gen = ++micGen;
    // Ronda 2774 (el dueño seguía oyendo eco/ruido): además de lo estándar, se piden las pistas antiguas de Chrome
    // Android (goog*, se ignoran donde no existan) y mono; echoCancellationType 'system' prefiere el cancelador del
    // teléfono (hardware) cuando lo hay. Lo que no cubra el navegador lo quita el filtro propio (call_voice_fx.js).
    return gum({ audio: {
      echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1,
      echoCancellationType: 'system',
      googEchoCancellation: true, googNoiseSuppression: true, googNoiseSuppression2: true,
      googAutoGainControl: true, googHighpassFilter: true, googTypingNoiseDetection: true
    } }, 'Micrófono ocupado').then(function(s) {
      if (gen !== micGen) { _stopAll(s); return false; } // 3152: llegó tarde (ya se pidió otra vez)
      micOpening = false;
      if (stopped) { _stopAll(s); return false; }
      var t = s.getAudioTracks()[0];
      if (!t) { _stopAll(s); throw Object.assign(new Error('sin micrófono'), { name: 'NotFoundError' }); }
      stream.getAudioTracks().forEach(function(o) { stream.removeTrack(o); try { o.stop(); } catch (e) {} });
      stream.addTrack(t);
      // Ronda 2772: ¿el teléfono tiene su propio cancelador de eco? (para el diagnóstico)
      try { var cps = t.getCapabilities ? t.getCapabilities() : {}, sts = t.getSettings ? t.getSettings() : {}; aecInfo = String(sts.echoCancellation) + (cps.echoCancellation ? ' (puede: ' + [].concat(cps.echoCancellation).join('/') + ')' : ''); } catch (e) {}
      try { if (src) src.disconnect(); } catch (e) {}
      if (ctx) { src = ctx.createMediaStreamSource(new MediaStream([t])); if (cap) cap.connectSrc(src); }
      micErr = ''; micNextTry = 0;
      if (!first) { micReopens++; console.log('[CALL] Micrófono abierto de nuevo'); }
      setState(null, 'on');
      return true;
    }).catch(function(e) {
      if (gen !== micGen) return false;
      micOpening = false;
      micErr = (e && e.name) || 'error';
      micNextTry = _final(e) ? Infinity : Date.now() + MIC_RETRY_MS;
      console.warn('[CALL] Micrófono: ' + micErr + (_final(e) ? '' : ': se reintenta'));
      setState(null, _final(e) ? 'none' : 'retry');
      return false;
    });
  }

  // Cámara (al empezar, al volver tras un corte o "sin imágenes"): release = soltar antes la actual (muchos teléfonos
  // no abren la misma cámara dos veces)
  function openCam(reason, release) {
    if (camOpening || stopped || !wantVideo || reposo) return Promise.resolve(false);
    camOpening = true; camTries++; camOpenAt = Date.now();
    var gen = ++camGen;
    if (release) stream.getVideoTracks().forEach(function(o) { stream.removeTrack(o); try { o.stop(); } catch (e) {} });
    return openCamStream(facing).then(function(s) {
      if (gen !== camGen) { _stopAll(s); return false; } // 3152: llegó tarde (ya se pidió otra vez)
      camOpening = false;
      if (stopped) { _stopAll(s); return false; }
      var t = s.getVideoTracks()[0];
      if (!t) { _stopAll(s); throw Object.assign(new Error('sin cámara'), { name: 'NotFoundError' }); }
      stream.getVideoTracks().forEach(function(o) { stream.removeTrack(o); try { o.stop(); } catch (e) {} });
      t.enabled = camOn; stream.addTrack(t);
      camTries = 0; camDenied = 0; camErr = ''; camNextTry = 0; lastFrameAt = camAt = Date.now(); playTriedAt = 0; forceKey = true;
      if (reason) { camReopens++; console.log('[CALL] Cámara abierta de nuevo (' + reason + ')'); }
      if (localV) { localV.srcObject = new MediaStream([t]); playLocal(); }
      setState(camOn ? 'on' : 'off');
      return startVideo();
    }).catch(function(e) {
      if (gen !== camGen) return false;
      camOpening = false;
      camErr = (e && e.name) || 'error';
      // #dueño 01-11 (diagnóstico de videollamada «Cámara: NotAllowedError: solo voz»): un permiso denegado al activar
      // la cámara en una llamada suele ser TRANSITORIO en Android (la cámara sigue ocupada por la llamada anterior, o
      // la app acaba de volver a primer plano). Antes NotAllowedError era final → camNextTry=Infinity → el vigilante NO
      // reintentaba y quedaba en «solo voz» toda la llamada. Ahora se reintenta unas pocas veces (CAM_DENY_MAX) antes de
      // rendirse; un fallo DURO (sin cámara / contexto inseguro) sí es final al instante.
      var denied = camErr === 'NotAllowedError' || camErr === 'PermissionDeniedError';
      camDenied = denied ? camDenied + 1 : 0;
      var fin = _hardFinal(e) || (denied ? camDenied >= CAM_DENY_MAX : camTries >= CAM_RETRY_MAX);
      camNextTry = fin ? Infinity : Date.now() + CAM_RETRY_MS;
      console.warn('[CALL] Cámara: ' + camErr + (fin ? ': solo voz' : ': solo voz por ahora, otro intento en ' + CAM_RETRY_MS / 1000 + ' s'));
      setState(fin ? 'none' : 'retry');
      return false;
    });
  }

  function playLocal() {
    if (!localV) return;
    playTriedAt = Date.now();
    try { var pp = localV.play(); if (pp && pp.catch) pp.catch(function() {}); } catch (e) {}
  }

  // Ronda 2772: tamaño de la imagen que se manda: la forma de la cámara (vertical u horizontal) con el lado largo en
  // VLONG (sin cámara aún, el de antes); el VP8 pide medidas pares
  // F-210: por chip, múltiplos de 16 (normal = true: el tamaño que llevaría en VP8, para los mismos kb/s)
  function sendSize(normal) {
    var sw = localV && localV.videoWidth, sh = localV && localV.videoHeight, lim = Math.max(VLONG, vLado);
    if (screenOn && scrW && scrH) { sw = scrW; sh = scrH; lim = SCR_LONG; }
    if (!sw || !sh) return { w: VW, h: VH };
    if (vLado && !(screenOn && scrW && scrH)) lim = Math.min(lim, vLado); // F20: nivel 2 = 240
    if (vChico && !screenOn) lim = Math.min(lim, CHICO_LADO); // F-141: quien me ve me tiene en miniatura
    var k = Math.min(1, lim / Math.max(sw, sh)), m16 = vChip && !normal && chipMedida(sw, sh, lim); if (m16) return m16;
    return { w: Math.max(2, Math.round(sw * k / 2) * 2), h: Math.max(2, Math.round(sh * k / 2) * 2) };
  }
  var reposo = false, vChico = false, cuadro = crearCuadro(peerCodecs), vFps = FPS, vLado = 0, vKb = 0; // F-210: la imagen de la cámara, sin pasar por el lienzo · F20: fps y lado largo del nivel de calidad de ahora
  var vq = crearVq(function(n, que) { if (!esc.activa()) calidad(VQ_NIVELES[n], 'calidad ' + n + ' (' + que + '): ' + VQ_NIVELES[n].fps + ' fps'); }); // F20: «degrada» / «recupera»
  var esc = crearEscala({ avisa: function(i) { if (opts.onTope) opts.onTope(i); }, cambia: function(c, txt) { calidad(c || VQ_NIVELES[vq.nivel()], txt); } }), lee = function() { return readPower().then(function(s) { esc.energia(s); return s; }); }; // F-256
  function calidad(c, txt) { // nuevo ritmo y codificador (con imagen completa); la voz no se toca
    vFps = vChico && esc.activa() ? Math.min(FPS, c.fps) : c.fps; vLado = c.lado; vKb = c.kbps; if (!vTimer && !venc) return; console.log('[CALL] Vídeo: ' + txt); camRitmo();
    if (vTimer) { clearInterval(vTimer); vTimer = setInterval(encodeTick, Math.round(1000 / vFps)); }
    if (vcanvas && !screenOn) { var sz = sendSize(); vcanvas.width = sz.w; vcanvas.height = sz.h; } // un solo codificador: el lado nuevo ya está puesto, encodeTick no rehace otro
    if (venc && venc.state !== 'closed') makeEncoder(); }
  function camPide(f) { return Object.assign({ width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: Math.max(FPS, vFps) }, resizeMode: 'none' }, f); } function camRitmo() { var vt = stream && stream.getVideoTracks()[0]; try { if (vt && vt.applyConstraints) vt.applyConstraints(camPide()).catch(function() {}); } catch (e) {} } // F-256: la cámara, al mismo paso
  function _vbitrate(w, h) { var kb = esc.activa() ? vKb : VQ_NIVELES[vq.nivel()].kbps; var n = Math.round(w * h * vFps * 0.16), b = kb || Math.max(300000, Math.min(600000, n)); return vChico && !screenOn ? Math.min(b, Math.max(80000, n)) : b; }
  var vencMadeAt = 0;
  function makeEncoder() {
    vencMadeAt = Date.now(); esc.tx.limpia(); chip.nuevoTx(); var h264 = vChip, cab = cuadro.empieza(h264) << 1;
    try { if (venc && venc.state !== 'closed') venc.close(); } catch (e) {}
    var me = venc = new window.VideoEncoder({
      output: function(chunk) {
        var b = new Uint8Array(1 + chunk.byteLength); b[0] = (chunk.type === 'key' ? 1 : 0) + cab; chunk.copyTo(b.subarray(1));
        if (me === venc) esc.tx.sale(Date.now(), chunk.timestamp); vstats.sent++; vstats.bytes += b.length; if (b[0] & 1) vstats.keys++; chip.saleTx(h264, b.length);
        if (opts.onVideoPacket) opts.onVideoPacket(b);
      },
      error: function(e) { if (me === venc) { cuadro.falla(); if (h264) chip.fallaTx((e && e.message) || 'error'); vstats.encErr++; if (vstats.encErr <= 5) console.warn('[CALL] Vídeo (codificar): ' + (e && e.message) + ': se rehace'); } }
    });
    var w = vcanvas ? vcanvas.width : VW, h = vcanvas ? vcanvas.height : VH;
    var nz = h264 ? sendSize(true) : null;
    try { venc.configure(h264 ? chipEnc(w, h, _vbitrate(nz.w, nz.h), vFps) : { codec: 'vp8', width: w, height: h, bitrate: _vbitrate(w, h), framerate: vFps, latencyMode: 'realtime' }); }
    catch (e) { if (!h264) throw e; chip.fallaTx((e && e.message) || 'no arranca'); } // i18n-ok: registro
    forceKey = true;
  }

  function encodeTick() {
    if (stopped || (!camOn && !screenOn)) return;
    var qChip = !screenOn && chip.quiere(Date.now()); // F-210: toca cambiar de formato (turno, fallo del chip, pantalla): codificador nuevo, con una completa
    if (qChip !== vChip) { vChip = qChip; if (vcanvas) { var zc = sendSize(); vcanvas.width = zc.w; vcanvas.height = zc.h; } makeEncoder(); return; }
    vq.tick(Date.now(), !!(venc && venc.encodeQueueSize > 3)); vq.sondear(Date.now(), lee); // F20
    esc.tick(Date.now(), !chipOn() && !screenOn && typeof opts.sube === 'function' ? opts.sube() : null, { cola: !!(venc && venc.encodeQueueSize > 3), quieta: vChico }); // F-256
    if (!venc || venc.state === 'closed') { if (Date.now() - vencMadeAt > 1000) makeEncoder(); return; } // ronda 2769: falló: uno nuevo (como mucho uno por segundo)
    if (screenOn) { if (wantSlides()) slideTick(); else encodeScreen(); return; }
    if (wantCamSlides()) { camSlideTick(); return; } // por relés o Bluetooth: la cámara en imágenes pequeñas
    chip.mide(Date.now(), { chip: vChip, rx: Date.now() - rxVideoAt < 3000 ? (vFmt === 1 ? 1 : 0) : -1, nivel: vq.nivel(), chico: vChico }); // F-210
    if (vChip && venc.encodeQueueSize > 3) chip.entraTx(Date.now()); // F-210: cola llena y no saca nada: también cuenta como callado
    if (venc.state !== 'configured' || !localV || localV.readyState < 2 || venc.encodeQueueSize > 3) return;
    // Ronda 2772: la cámara cambió de forma o de tamaño (al abrir, girar el teléfono, la otra cámara): codificador nuevo
    var sz = sendSize();
    if (sz.w !== vcanvas.width || sz.h !== vcanvas.height) { vcanvas.width = sz.w; vcanvas.height = sz.h; makeEncoder(); return; }
    var f = null;
    try {
      f = cuadro.toma(localV, vcanvas, vctx, Math.round(vN * 1e6 / vFps), vChip); if (cuadro.cambia()) { f.close(); makeEncoder(); return; } if (vChip) chip.entraTx(Date.now());
      esc.tx.entra(Date.now(), f.timestamp); venc.encode(f, { keyFrame: forceKey || vN % (vFps * 5) === 0 }); vN++; forceKey = false; // ronda 2772: completa cada 5 s
      lastFrameAt = Date.now(); vstats.frames++;
    } catch (e) { cuadro.falla(); }
    try { if (f) f.close(); } catch (e) {}
  }

  // 13-11: una imagen de la pantalla (si hay nueva, o la misma cada segundo), con una completa cada 10
  function encodeScreen() {
    var now = Date.now();
    if (!scrImg || venc.state !== 'configured' || venc.encodeQueueSize > 2) return;
    if (now - scrEncAt < 1000 / SCR_FPS || (!scrNew && now - scrEncAt < 1000)) return;
    var sz = sendSize();
    if (cuadro.lienzo() || sz.w !== vcanvas.width || sz.h !== vcanvas.height) { vcanvas.width = sz.w; vcanvas.height = sz.h; makeEncoder(); return; }
    var f = null;
    try {
      vctx.drawImage(scrImg, 0, 0, vcanvas.width, vcanvas.height);
      f = new window.VideoFrame(vcanvas, { timestamp: Math.round(vN * 1e6 / FPS) });
      venc.encode(f, { keyFrame: forceKey || scrN % 10 === 0 }); vN++; scrN++; forceKey = false;
      scrNew = false; scrEncAt = now; lastFrameAt = now; vstats.frames++;
    } catch (e) {}
    try { if (f) f.close(); } catch (e) {}
  }
  // Parte 3: una diapositiva de la pantalla (por Bluetooth), en partes intercaladas con la voz
  function slideTick() {
    var now = Date.now();
    if (!scrImg || slideSending || typeof opts.onSlidePacket !== 'function') return;
    if (now - slideAt < (slideNew ? SLIDE_MS : SLIDE_KEEP_MS)) return;
    var bytes = null;
    try {
      if (!slideCanvas) slideCanvas = document.createElement('canvas');
      var k = Math.min(1, SLIDE_LONG / Math.max(scrW || 1, scrH || 1));
      slideCanvas.width = Math.max(2, Math.round((scrW || SLIDE_LONG) * k)); slideCanvas.height = Math.max(2, Math.round((scrH || SLIDE_LONG) * k));
      slideCanvas.getContext('2d').drawImage(scrImg, 0, 0, slideCanvas.width, slideCanvas.height);
      var q = SLIDE_Q, url = slideCanvas.toDataURL('image/jpeg', q);
      while (url.length * 3 / 4 > SLIDE_MAX && q > 0.2) { q -= 0.1; url = slideCanvas.toDataURL('image/jpeg', q); }
      var bin = atob(url.slice(url.indexOf(',') + 1)); bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch (e) { bytes = null; }
    slideAt = now; slideNew = false;
    if (!bytes || bytes.length < 100 || bytes.length > SLIDE_MAX) return;
    sendSlide(bytes);
  }
  // Por relés (y, 3058, por Bluetooth en una videollamada): una imagen pequeña de la cámara cada camSlideMs()
  function camSlideTick() {
    var now = Date.now(), va = localV && localV.currentTime; if (va !== camVa) { camVa = va; lastFrameAt = now; }
    if (!camOn || slideSending || !localV || localV.readyState < 2 || typeof opts.onSlidePacket !== 'function' || now - camSlideAt < (Number(camSlideMs()) || CAM_SLIDE_MS)) return;
    camSlideAt = now;
    var bytes = null;
    try {
      var vw = localV.videoWidth || 320, vh = localV.videoHeight || 240, k = Math.min(1, CAM_SLIDE_LONG / Math.max(vw, vh));
      if (!slideCanvas) slideCanvas = document.createElement('canvas');
      slideCanvas.width = Math.max(2, Math.round(vw * k)); slideCanvas.height = Math.max(2, Math.round(vh * k));
      slideCanvas.getContext('2d').drawImage(localV, 0, 0, slideCanvas.width, slideCanvas.height);
      var url = slideCanvas.toDataURL('image/jpeg', CAM_SLIDE_Q), bin = atob(url.slice(url.indexOf(',') + 1));
      bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch (e) { bytes = null; }
    if (!bytes || bytes.length < 100 || bytes.length > SLIDE_MAX) return;
    if (typeof va !== 'number') lastFrameAt = now; vstats.camSlides = (vstats.camSlides || 0) + 1;
    sendSlide(bytes);
  }
  function sendSlide(bytes) {
    var id = slideId = (slideId + 1) & 255, n = Math.ceil(bytes.length / SLIDE_PART), i = 0;
    slideSending = true; vstats.slides = (vstats.slides || 0) + 1;
    (function next() {
      if (stopped || i >= n) { slideSending = false; return; }
      var part = bytes.subarray(i * SLIDE_PART, Math.min(bytes.length, (i + 1) * SLIDE_PART)), b = new Uint8Array(3 + part.length);
      b[0] = id; b[1] = i; b[2] = n; b.set(part, 3);
      try { opts.onSlidePacket(b); } catch (e) {}
      i++;
      setTimeout(next, SLIDE_GAP_MS);
    })();
  }
  // El codificador y el temporizador también sin cámara (la pantalla se puede compartir aunque la cámara no abriera)
  function ensureVideoPipe() {
    if (!vcanvas) { vcanvas = document.createElement('canvas'); vcanvas.width = VW; vcanvas.height = VH; vctx = vcanvas.getContext('2d'); }
    if (!venc || venc.state === 'closed') makeEncoder();
    if (!vTimer) vTimer = setInterval(encodeTick, Math.round(1000 / vFps));
  }

  // Vídeo propio: <video> con la cámara, codificador y temporizador (una vez; una cámara nueva entra en el mismo <video>)
  function startVideo() {
    if (stopped) return Promise.resolve(false);
    if (vTimer) return Promise.resolve(true);
    return _hasVp8().then(function(ok) {
      var vt = stream && stream.getVideoTracks()[0];
      if (stopped || !vt) return false;
      if (!ok) {
        console.warn('[CALL] Este teléfono no puede codificar vídeo (VP8): solo voz');
        stream.getVideoTracks().forEach(function(o) { stream.removeTrack(o); try { o.stop(); } catch (e) {} });
        camNextTry = Infinity; setState('none');
        return false;
      }
      if (vTimer) return true;
      if (!localV) {
        localV = document.createElement('video');
        localV.muted = true; localV.playsInline = true; localV.autoplay = true; localV.setAttribute('playsinline', '');
        media.localVideo = localV;
      }
      localV.srcObject = new MediaStream([vt]);
      playLocal();
      vcanvas = document.createElement('canvas'); vcanvas.width = VW; vcanvas.height = VH; vctx = vcanvas.getContext('2d');
      makeEncoder();
      lastFrameAt = Date.now();
      vTimer = setInterval(encodeTick, Math.round(1000 / vFps));
      return true;
    });
  }

  function resetDecoder() { esc.rx.limpia(); try { if (vdec && vdec.state !== 'closed') vdec.close(); } catch (e) {} vdec = null; vGotKey = false; chip.saleRx(); }
  function needKey(why) {
    var now = Date.now();
    if (now - lastKeyReq < KEY_REQ_MS) return;
    lastKeyReq = now; vstats.keyReq++;
    console.log('[CALL] Pido una imagen completa (' + why + ')');
    try { onNeedKey(); } catch (e) {}
  }

  // Ronda 2769: vigilante
  function watch() {
    if (stopped) return;
    // COLA 25 (diag. 18-11: videollamada contestada desde el aviso, 63 s sin imagen propia): el WebView puede seguir «hidden»
    // aunque la parte nativa ya avisó del primer plano (onAppStateChange → bleInterface._foreground); entonces vale lo nativo
    var bi = typeof window !== 'undefined' && window.bleInterface;
    var now = Date.now(), visible = typeof document === 'undefined' || document.visibilityState !== 'hidden' || !!(bi && bi._foreground === true);
    unstick(now, visible);
    // Audio en pausa (el sistema lo paró, otra app tomó el audio): se reanuda
    if (ctx && ctx.state === 'suspended' && now - lastResumeAt > 1500) { lastResumeAt = now; console.log('[CALL] Audio en pausa: se reanuda'); ctx.resume().catch(function() {}); }
    // Micrófono cortado por el sistema (o que no abrió): se vuelve a pedir
    var at = stream && stream.getAudioTracks()[0];
    if ((!at || at.readyState === 'ended') && micState !== 'none' && now >= micNextTry && !micOpening) {
      if (at) { stream.removeTrack(at); console.warn('[CALL] Micrófono cortado por el sistema'); setState(null, 'retry'); }
      openMic(false);
    }
    // Sin voz que mandar (sin micrófono, audio en pausa): un paquete vacío cada 2 s, para que el otro no corte
    if (now - lastSentAt > 2000) { lastSentAt = now; try { onPacket(_pack(codec || 2, [])); } catch (e) {} }
    if (wantVideo && camOn && camState !== 'none' && !screenOn && !reposo) watchCam(now, visible);
    // Llega vídeo del otro pero no sale imagen: imagen completa y, si sigue, decodificador nuevo
    if (chip.callaRx(now)) { chip.fallaRx('no saca imágenes', true); resetDecoder(); } // F-210: vuelve a VP8 (se lo dice al otro)
    if (rxVideoAt && now - rxVideoAt < 2000) {
      var since = lastDecodedAt || firstRxAt;
      if (now - since > STALL_MS) {
        needKey('sin imagen ' + Math.round((now - since) / 1000) + ' s');
        if (vdec && now - since > 2 * STALL_MS && now - stallResetAt > 2 * STALL_MS) { stallResetAt = now; console.warn('[CALL] Vídeo (recibir) parado: decodificador nuevo'); resetDecoder(); }
      }
    }
  }
  // 3152: lo que se pidió (o seguía pedido) con la app oculta y, ya a la vista desde hace 1 s, no contesta: se pide otra vez
  // (con la app a la vista no se toca: puede estar el aviso del permiso del sistema esperando al usuario)
  function unstick(now, visible) {
    if (!visible) { hiddenAt = now; return; }
    if (stopped || noCapture || !hiddenAt || now - hiddenAt < 1000) return;
    if (micOpening && micOpenAt <= hiddenAt) {
      console.warn('[CALL] El micrófono no contestó con la app en segundo plano (' + Math.round((now - micOpenAt) / 1000) + ' s): se pide otra vez');
      micOpening = false; micGen++; micNextTry = 0;
      openMic(false).then(function() { if (!stopped) setupAudio(); });
    }
    if (camOpening && !flipping && camOpenAt <= hiddenAt) {
      console.warn('[CALL] La cámara no contestó con la app en segundo plano (' + Math.round((now - camOpenAt) / 1000) + ' s): se pide otra vez');
      camOpening = false; camGen++; camNextTry = 0; camTries = 0;
      if (camOn && wantVideo) openCam('no contestó');
    }
  }
  function watchCam(now, visible) {
    var vt = stream && stream.getVideoTracks()[0];
    if (!vt || vt.readyState === 'ended') {
      if (vt) { stream.removeTrack(vt); console.warn('[CALL] Cámara cortada por el sistema'); setState('retry'); }
      if (visible && now >= camNextTry && !camOpening) openCam(vTimer ? 'cortada' : 'otro intento');
      return;
    }
    if (!vTimer || !localV || !visible || camOpening) return;
    // Abierta pero sin imágenes: se reanuda el <video>; si sigue igual, se vuelve a abrir
    var idle = now - (lastFrameAt || now);
    if (idle > NO_FRAMES_MS && now - playTriedAt > NO_FRAMES_MS) { console.warn('[CALL] Cámara sin imágenes ' + Math.round(idle / 1000) + ' s: se reanuda'); playLocal(); }
    if (idle > 2 * NO_FRAMES_MS && now >= camNextTry) { console.warn('[CALL] Cámara sin imágenes: se vuelve a abrir'); camNextTry = now + CAM_RETRY_MS; setState('retry'); openCam('sin imágenes', true); }
  }

  media = {
    localVideo: null,
    remoteCanvas: null,
    start: function() {
      return Promise.all([_hasOpus(), _opusConfig()]).then(function(r) {
        codec = r[0] && peerCodecs.indexOf('opus') >= 0 ? 1 : 2;
        opusCfg = r[1] || OPUS_BASE;
        if (stopped) return false;
        if (noCapture) { setupAudio(); return false; } // #128 grupo: solo reproducir (sin micrófono ni vigilante)
        stream = new MediaStream([]);
        watchTimer = setInterval(watch, WATCH_MS);
        // Ronda 2769: primero el micrófono y luego la cámara, por separado (antes juntos: si la cámara fallaba, sin voz).
        // Ronda 2772: y el audio de salida después del micrófono (ver arriba: eco); sin micrófono, igual (se oye al otro)
        // 3152: si el micrófono tarda (pedido con la app oculta), el sonido del otro no lo espera
        var slow = setTimeout(function() { if (!stopped && micOpening) { console.warn('[CALL] El micrófono tarda: el sonido del otro ya suena'); setupAudio(); } }, 3000);
        return openMic(true).then(function(ok) { clearTimeout(slow); if (!stopped) setupAudio(); return ok; });
      }).then(function(micOk) {
        var info = { codec: codec === 1 ? 'opus' : 'ulaw', mic: !!micOk, micError: micOk ? '' : micErr, video: false };
        if (stopped || !wantVideo) { if (!wantVideo) setState('none'); return info; }
        // #138 (grupo): capaz de vídeo pero la cámara empieza apagada; se abre luego con camera(true), sin re-llamar.
        if (!camStart) { camOn = false; setState('off'); return info; }
        return openCam('').then(function(vok) { info.video = !!vok; return info; });
      });
    },
    // Imagen del otro (videollamada)
    playVideo: function(bytes) {
      if (stopped || !bytes || bytes.length < 2 || typeof window.VideoDecoder !== 'function') return;
      var cab = bytes[0] >> 1, fmt = cab === 1; if (fmt ? !chip.abre() : !abreVp8(cab)) return; // F-210: H.264 que aquí no se abre: el otro ya sabe que mande VP8
      var now = Date.now();
      rxVideoAt = now; if (!firstRxAt) firstRxAt = now;
      var key = (bytes[0] & 1) === 1;
      if (vGotKey && key && cab !== vFmt) resetDecoder(); // F-210: cambia de formato con una completa: decodificador nuevo (la última imagen sigue puesta)
      if (vdec && vdec.state === 'closed') resetDecoder(); // ronda 2769: falló: uno nuevo con la siguiente imagen completa
      if (!key && (!vGotKey || cab !== vFmt)) { needKey('falta una imagen completa'); return; } // hasta la primera imagen completa no se puede
      if (!media.remoteCanvas) { var rc = document.createElement('canvas'); rc.width = VW; rc.height = VH; media.remoteCanvas = rc; }
      vFmt = cab;
      if (!vdec) {
        var rctx = media.remoteCanvas.getContext('2d');
        var d = vdec = new window.VideoDecoder({
          output: function(frame) {
            try {
              // Ronda 2772: la imagen del otro con su forma (vertical u horizontal), sin estirarla a 320x240
              var c = media.remoteCanvas, fw = frame.displayWidth, fh = frame.displayHeight;
              if (fw && fh && (c.width !== fw || c.height !== fh)) { c.width = fw; c.height = fh; }
              rctx.drawImage(frame, 0, 0, c.width, c.height);
            } catch (e) {}
            var fT = frame.timestamp; frame.close(); vstats.decoded++; lastDecodedAt = Date.now(); if (d === vdec) { /* F-256 */ esc.rx.sale(lastDecodedAt, fT); esc.recibe(lastDecodedAt, Math.max(fw || 0, fh || 0), d.decodeQueueSize || 0, document.visibilityState === 'hidden'); } if (fmt) chip.saleRx();
          },
          error: function(e) { if (d !== vdec) return; vstats.decErr++; console.warn('[CALL] Vídeo (recibir): ' + (e && e.message) + ': se rehace'); if (fmt) chip.fallaRx((e && e.message) || 'error'); resetDecoder(); needKey('fallo al decodificar'); }
        });
        try { vdec.configure(fmt ? chipDec() : abreVp8(cab)); } catch (e) { if (!fmt) throw e; chip.fallaRx((e && e.message) || 'no arranca', true); resetDecoder(); return; } // i18n-ok: registro
      }
      if (key) vGotKey = true;
      if (fmt) chip.entraRx(now); esc.rx.entra(now, Math.round(vIn * 1e6 / FPS));
      try { vdec.decode(new window.EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: Math.round(vIn++ * 1e6 / FPS), data: bytes.subarray(1) })); }
      catch (e) { if (fmt) chip.fallaRx((e && e.message) || 'error'); resetDecoder(); needKey('fallo al decodificar'); }
    },
    // Ronda 2769: el otro no tiene imagen: la siguiente que sale es completa
    requestKey: function() { forceKey = true; },
    sinChip: function() { chip.delOtro(); }, topeOtro: function(i) { esc.delOtro(i); }, // F-210: el otro no puede con H.264 · F-256: ni con más que esto
    // F-141: quien me ve me tiene en miniatura (imagen más pequeña) o ya no (entera, con una completa); encodeTick rehace el codificador
    achica: function(on) { on = !!on; if (on === vChico) return; vChico = on; forceKey = true; if (esc.activa()) calidad(esc.ahora(), 'miniatura ' + (on ? 'sí' : 'no')); console.log('[CALL] Vídeo: ' + (on ? 'me ven en miniatura, imagen pequeña' : 'me ven grande, imagen entera')); }, // i18n-ok: registro
    // 3152: la llamada saliente abre micrófono y cámara al LLAMAR (antes de saber qué recibe el otro): al contestar, μ-law si el
    // otro no tiene Opus (lo de antes de contestar no salió)
    setPeerCodecs: function(co) {
      peerCodecs = String(co || 'ulaw');
      chip.par(peerCodecs); cuadro.par(peerCodecs);
      red = _hasRed(peerCodecs); if (!red) redHist = []; // P1·F1a: sin opus2 (solo por capacidad del otro) → Opus de siempre
      if (codec !== 1 || peerCodecs.indexOf('opus') >= 0) return;
      codec = 2; pending = [];
      try { if (enc && enc.state !== 'closed') enc.close(); } catch (e) {}
      console.log('[CALL] El otro no tiene Opus: μ-law');
    },
    // 3155 (dueño 16-11): una llamada de VOZ pasa a videollamada sin colgar («Vídeo»): la misma captura pasa a tener cámara
    // (camera=true la abre ya; false = capaz de vídeo con la cámara apagada: el otro, que la enciende cuando quiere)
    enableVideo: function(camera) {
      if (stopped || !stream) return Promise.resolve(false);
      if (wantVideo) { if (camera) media.camera(true); return Promise.resolve(true); }
      wantVideo = true; camOn = !!camera; camTries = 0; camDenied = 0; camNextTry = 0;
      if (!camOn) { setState('off'); return Promise.resolve(true); }
      return openCam('').then(function(ok) { return !!ok; });
    },
    // #224 (dueño 16-11: «cuando hago una videollamada con otro contacto y luego agrego un contacto a la videollamada, no debería
    // quitarse toda la parte de video»): la 1-a-1 pasa a la de grupo SIN cortar: la misma captura (micrófono y cámara abiertos,
    // mi imagen en pantalla) y el mismo decodificador del otro (su imagen sigue en el mismo sitio). Solo cambia a dónde va lo que
    // sale (call_group_media.js); sin destinos, no va a ninguna parte.
    retarget: function(o) {
      o = o || {};
      onPacket = typeof o.onPacket === 'function' ? o.onPacket : function() {};
      opts.onVideoPacket = typeof o.onVideoPacket === 'function' ? o.onVideoPacket : null;
      opts.onSlidePacket = null;
      onState = typeof o.onState === 'function' ? o.onState : function() {};
      onNeedKey = typeof o.onNeedKey === 'function' ? o.onNeedKey : function() {};
      wantSlides = function() { return false; }; wantCamSlides = function() { return false; };
      media.reposa(false); forceKey = true; vChico = false; chip.suelta(); // F-210: en grupo, VP8
    },
    // ¿Se está viendo la imagen del otro? (si no, la pantalla muestra su foto en vez de negro)
    remoteLive: function() { var now = Date.now(); return (!!lastDecodedAt && now - lastDecodedAt < 2500) || (!!lastSlideAt && now - lastSlideAt < 2 * SLIDE_KEEP_MS); },
    // Ronda 2762: cámara de delante / de detrás (se suelta la actual antes de abrir la otra: muchos teléfonos no
    // abren dos a la vez); si la otra no abre, se vuelve a la de antes. Imagen completa al cambiar.
    facing: function() { return facing; },
    flip: function() {
      if (!stream || !wantVideo || !navigator.mediaDevices || stopped) return Promise.resolve(facing); if (flipping) return flipping; // ronda 2768: dos toques seguidos, un solo cambio (antes, dos cámaras abiertas)
      var next = facing === 'user' ? 'environment' : 'user'; if (reposo) { facing = next; return Promise.resolve(facing); } // se abrirá esa
      stream.getVideoTracks().forEach(function(t) { stream.removeTrack(t); t.stop(); });
      camOpening = true;
      flipping = openCamStream(next).then(function(s2) { facing = next; return s2; }, function() { return openCamStream(facing); }).then(function(s2) {
        camOpening = false;
        if (stopped) { _stopAll(s2); return facing; } // ronda 2768: se colgó mientras se abría (la cámara quedaba encendida)
        var nt = s2.getVideoTracks()[0];
        if (nt) { nt.enabled = camOn; stream.addTrack(nt); }
        if (localV) { localV.srcObject = new MediaStream(nt ? [nt] : []); playLocal(); }
        forceKey = true; lastFrameAt = Date.now();
        return facing;
      }).catch(function() { camOpening = false; return facing; }).then(function(f) { flipping = null; return f; });
      return flipping;
    },
    camera: function(on) {
      camOn = !!on;
      try { stream.getVideoTracks().forEach(function(t) { t.enabled = !!on; }); } catch (e) {}
      if (!wantVideo || stopped) return;
      if (!on) { setState('off'); return; }
      if (reposo) { setState('on'); return; } forceKey = true; lastFrameAt = Date.now();
      var vt = stream && stream.getVideoTracks()[0];
      // Ronda 2769: encenderla sin cámara abierta (se cortó o no abrió) la vuelve a pedir
      if (!vt || vt.readyState === 'ended') { camTries = 0; camNextTry = 0; setState('retry'); openCam('encendida'); }
      else setState('on');
    },
    reposa: function(on) { if (!!on === reposo || stopped || !stream) return; reposo = !!on; if (!on) { if (camOn && wantVideo && camState !== 'none') { camTries = 0; camNextTry = 0; openCam(''); } return; } camGen++; camOpening = false; stream.getVideoTracks().forEach(function(t) { stream.removeTrack(t); try { t.stop(); } catch (e) {} }); if (localV) localV.srcObject = null; }, // no cabe por Bluetooth (video_bt.js): la cámara, suelta de verdad; al caber se abre, si la persona la tenía encendida
    // 13-11: compartir pantalla (on) / volver a la cámara (off). La cámara se apaga mientras tanto (batería) y vuelve como estaba.
    screen: function(on) {
      if (stopped || !wantVideo || typeof window.VideoEncoder !== 'function') return false;
      screenOn = !!on; scrImg = null; scrNew = false; scrEncAt = 0; scrN = 0; scrW = scrH = 0;
      try { if (stream) stream.getVideoTracks().forEach(function(t) { t.enabled = !screenOn && camOn; }); } catch (e) {}
      if (screenOn) ensureVideoPipe();
      forceKey = true; lastFrameAt = Date.now();
      return true;
    },
    screenFrame: function(b64, w, h) {
      if (!screenOn || stopped || typeof b64 !== 'string' || !b64) return;
      var img = new window.Image();
      img.onload = function() { if (!screenOn) return; scrImg = img; scrW = img.naturalWidth || w || 0; scrH = img.naturalHeight || h || 0; scrNew = true; slideNew = true; };
      img.src = 'data:image/jpeg;base64,' + b64;
    },
    screenOn: function() { return screenOn; },
    // Parte 3: una parte de una diapositiva del otro ([id, i, n, datos…]); con todas, se pinta donde va su vídeo
    slidePart: function(b) {
      if (stopped || !b || b.length < 4) return false;
      var id = b[0], i = b[1], n = b[2];
      if (!n || n > 40 || i >= n) return false;
      var e = slidesIn.get(id);
      if (!e || e.n !== n) { e = { n: n, parts: new Array(n), got: 0, at: Date.now() }; slidesIn.set(id, e); }
      if (!e.parts[i]) { e.parts[i] = b.subarray(3); e.got++; }
      slidesIn.forEach(function(x, k) { if (k !== id && Date.now() - x.at > 30000) slidesIn.delete(k); });
      if (e.got < n) return false;
      slidesIn.delete(id);
      var len = 0; e.parts.forEach(function(p) { len += p.length; });
      var all = new Uint8Array(len), o = 0; e.parts.forEach(function(p) { all.set(p, o); o += p.length; });
      vstats.slidesIn = (vstats.slidesIn || 0) + 1; lastSlideAt = Date.now();
      try {
        var url = URL.createObjectURL(new Blob([all], { type: 'image/jpeg' })), img = new window.Image();
        img.onload = function() {
          try {
            if (!media.remoteCanvas) media.remoteCanvas = document.createElement('canvas');
            var c = media.remoteCanvas, w = img.naturalWidth || 0, h = img.naturalHeight || 0;
            if (w && h && (c.width !== w || c.height !== h)) { c.width = w; c.height = h; }
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          } catch (e2) {}
          try { URL.revokeObjectURL(url); } catch (e3) {}
        };
        img.src = url;
      } catch (e4) {}
      return true;
    },
    // 3098 (diagnóstico Honor 3055 14-11 16:16: «Cámara: NotAllowedError» tres veces → solo voz en 4 llamadas; el permiso de
    // cámara de NEXO estaba bloqueado): el usuario dio el permiso en Ajustes y vuelve: se pide la cámara otra vez, de cero
    retryCam: function() {
      if (stopped || !wantVideo) return;
      camTries = 0; camDenied = 0; camNextTry = 0; camErr = '';
      setState('retry'); openCam('permiso');
    },
    // Ronda 2769: la app vuelve a la vista (la cámara se pierde en segundo plano): se reintenta ya
    wake: function() {
      if (stopped) return;
      lastFrameAt = Date.now();
      if (camNextTry !== Infinity) camNextTry = 0;
      if (micNextTry !== Infinity) micNextTry = 0;
      if (ctx && ctx.state === 'suspended') { lastResumeAt = Date.now(); ctx.resume().catch(function() {}); }
    },
    play: function(bytes) {
      var p = unpackCallPacket(bytes);
      if (!p || !ctx) return;
      rxCodec = p.codec;
      if (!p.frames.length) { lastArr = -1; return; } // P1·F1b r2: silencio/keepalive sin tramas: ni jitter ni hueco; el siguiente real no da muestra
      if (p.codec === 1 || p.codec === 3) { // P1·F1b: jitter = |lo que tardó en llegar − lo que dura el audio que trae|
        var tn = _nowMs(), dur = p.codec === 3 ? (rxIdx >= 0 ? (p.idx + p.frames.length - rxIdx) * 0.02 : 0) : p.frames.length * 0.02;
        if (lastArr >= 0 && dur > 0) { jit.push(Math.min(0.5, Math.abs((tn - lastArr) / 1000 - dur))); if (jit.length > 50) jit.shift(); jp95 = _calcP95(); }
        if (dur > 0 || lastArr < 0) lastArr = tn;
      }
      if (p.codec === 2) {
        p.frames.forEach(function(f) { var out = new Float32Array(f.length); for (var i = 0; i < f.length; i++) out[i] = _ulawDec(f[i]); playPcm(out, 8000); });
        return;
      }
      if (p.codec === 1 || p.codec === 3) {
        if (!dec || dec.state === 'closed') {
          if (typeof window.AudioDecoder !== 'function') return;
          dec = new window.AudioDecoder({
            output: function(ad) {
              var f = new Float32Array(ad.numberOfFrames);
              try { ad.copyTo(f, { planeIndex: 0, format: 'f32-planar' }); } catch (e) { try { ad.copyTo(f, { planeIndex: 0 }); } catch (e2) {} }
              lastPcm = { f: f, rate: ad.sampleRate, at: _nowMs() };
              playPcm(f, ad.sampleRate); ad.close();
            },
            error: function(e) { console.warn('[CALL] Opus (recibir): ' + (e && e.message)); }
          });
          dec.configure({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1 });
        }
        if (p.codec === 3) { rx3(p); return; }
        decFr(p.frames);
      }
    },
    mute: function(on) { muted = !!on; },
    // 3217 (puente, call_bridge.js): fn(pcm, rate) recibe la voz del otro ya decodificada (null: nadie); mixIn la suma a lo que mando
    // 3301: lo que suena en OTRO decodificador (grupo): nivel, dentro de cuántos s y cuánto dura; se pasa al reloj de este audio
    farExt: function(level, inSec, durSec) { if (!vfx || !ctx) return; var t0 = ctx.currentTime + Math.max(0, inSec || 0); try { vfx.far(level, t0, t0 + (durSec || 0)); } catch (e) {} },
    setTap: function(fn) { tap = typeof fn === 'function' ? fn : null; if (!tap) mixClear(); },
    mixIn: function(f32, rate) { if (f32 === null) { mixClear(); return; } mixIn(f32, rate); },
    // Ronda 2772: con cascos o Bluetooth no hay eco del altavoz: no se baja el micrófono
    headset: function(on) { if (vfx && vfx.setHeadset) vfx.setHeadset(!!on); },
    // Para el diagnóstico: estado del audio, micrófono (nivel medio y pico, 0–1) y lo reproducido del otro; ronda 2769:
    // estado de las pistas, de la cámara y del vídeo de los dos sentidos
    stats: function() {
      var st = window.NEXO_callAudioStats || { seconds: 0, samples: 0, energy: 0 };
      var at = stream && stream.getAudioTracks()[0], vt = stream && stream.getVideoTracks()[0];
      var trk = function(t) { return t ? (t.readyState !== 'live' ? 'cortada' : t.muted ? 'muda' : t.enabled ? 'viva' : 'apagada') : 'no'; };
      var out = { ctx: ctx ? ctx.state : 'sin audio', codec: codec === 1 ? 'opus' : codec === 2 ? 'ulaw' : '?', micLevel: mic.blocks ? mic.energy / mic.blocks : 0, micPeak: mic.peak,
        playedS: st.seconds || 0, playedLevel: st.samples ? Math.sqrt(st.energy / st.samples) : 0, mic: !!(at && at.readyState === 'live' && at.enabled && !at.muted),
        micTrack: trk(at), micState: micState, micErr: micErr, micReopens: micReopens, fx: vfx ? vfx.stats() : null, aec: aecInfo,
        jitterMs: Math.round(jitterP95() * 1000), colchonMs: Math.round(colchon() * 1000), plc: plcN, recortes: recortes, vozTirada: vozTirada, tarde: tardeN, // P1·F1b
        opus: codec === 1 ? (opusCfg.opus ? 'voz' : 'normal') : '',
        bridge: tap || mixStat.s ? { mixedS: Math.round(mixStat.s * 10) / 10, droppedS: Math.round(mixStat.drop / RATE * 10) / 10 } : null }; // 3217
      if (wantVideo || rxVideoAt) {
        out.video = { camS: camAt && camState === 'on' ? Math.round((Date.now() - camAt) / 1000) : -1, cam: wantVideo ? camState : 'none', track: trk(vt), local: localV ? localV.readyState : -1, enc: venc ? venc.state : 'no', frames: vstats.frames,
          sent: vstats.sent, keys: vstats.keys, decoded: vstats.decoded, dec: vdec ? vdec.state : 'no', keyReq: vstats.keyReq, encErr: vstats.encErr,
          decErr: vstats.decErr, err: camErr, reopens: camReopens, facing: facing,
          // ronda 2772: tamaños (cámara → lo que se manda; lo que llega del otro)
          camSize: localV && localV.videoWidth ? localV.videoWidth + 'x' + localV.videoHeight : '', size: vcanvas ? vcanvas.width + 'x' + vcanvas.height + (vChip ? ' por chip' : cuadro.texto()) : '',
          rxSize: media.remoteCanvas && lastDecodedAt ? media.remoteCanvas.width + 'x' + media.remoteCanvas.height : '' };
      }
      return out;
    },
    stop: function() {
      if (!stopped) chip.cierra(); // F-210: la línea de la medida
      stopped = true; tap = null; mixClear(); // 3217
      if (heldTimer) { clearTimeout(heldTimer); heldTimer = null; } held = null;
      flush(true);
      clearInterval(vTimer); clearInterval(watchTimer);
      try { if (venc && venc.state !== 'closed') venc.close(); if (vdec && vdec.state !== 'closed') vdec.close(); } catch (e) {}
      try { if (cap) cap.close(); if (src) src.disconnect(); } catch (e) {} // P1·F1c: también el puerto del worklet
      try { if (enc && enc.state !== 'closed') enc.close(); if (dec && dec.state !== 'closed') dec.close(); } catch (e) {}
      try { if (stream) stream.getTracks().forEach(function(t) { t.stop(); }); } catch (e) {}
      try { if (ctx) ctx.close(); } catch (e) {}
      ctx = null;
    }
  };
  return media;
}
