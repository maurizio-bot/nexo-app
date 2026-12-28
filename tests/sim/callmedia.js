// Rondas 2768 y 2769 (revisión de llamadas; informe del dueño: en videollamadas Vivo ↔ S24 a veces el S24 salía "sin
// cámara", el otro veía negro y no se le oía, y al apagar y encender la cámara volvía): src/ui/call_media.js, el de
// verdad, con micrófono, cámara, audio y vídeo falsos que fallan como los de un teléfono.
//  2768: colgar mientras se abre el micrófono (quedaba abierto), videollamada sin cámara (no había ni voz), girar y
//        colgar (cámara encendida), dos toques en "Girar" (dos cámaras), ráfaga de voz (trozos superpuestos).
//  2769: cámara ocupada al empezar (unos instantes, o varios segundos), micrófono ocupado al empezar, cámara cortada por
//        el sistema en plena llamada, cámara abierta sin imágenes, audio en pausa, fallo del codificador de vídeo, fallo
//        del decodificador del otro (quedaba negro hasta colgar), vídeo sin imagen completa (pedirla), pedir imagen
//        completa al otro, fallo del codificador de voz (Opus; quedaba sin voz hasta colgar) y del decodificador de voz,
//        sin micrófono (permiso quitado: no salía nada y el otro cortaba a los 12 s), codificador de vídeo que falla
//        siempre (se rehacía sin parar y llenaba el registro), decodificador parado (llega vídeo y no sale imagen).
//  2772: girar el teléfono en plena videollamada (la imagen de la cámara cambia de forma: codificador nuevo con la
//        forma nueva y la siguiente imagen completa); eco en la llamada (la voz del otro que suena vuelve al micrófono:
//        con los filtros de voz, lo que se manda baja; si uno habla a la vez, su voz pasa).
// Uso: node callmedia.js <dir_build>   (lee <dir_build>/src/ui/call_media.js)
'use strict';
const fs = require('fs');
const path = require('path');
const leer = (f) => fs.readFileSync(path.join(path.resolve(process.argv[2]), 'src', 'ui', f), 'utf8').replace(/^export /gm, '').replace(/^import .*$/gm, '');
const src = leer('call_video_q.js') + '\n' + leer('call_escala.js') + '\n' + leer('call_power.js') + '\n' + leer('call_chip.js') + '\n' + leer('call_cuadro.js') + '\n' + leer('call_capture.js') + '\n' + leer('call_media.js'); // F20: call_media importa crearVq y readPower (rojo rev/8efe390)
// // P1·F1c: la captura vive en call_capture.js (se juntan sin import)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (c, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (c()) return Date.now() - t0; await sleep(50); } return c() ? ms : null; };

// Navegador falso. o: gumDelay (ms o función n→ms), cameraDenied, camFail(n, ms) / micFail(n, ms) → nombre del error o
// null (n = intento de cámara o de micrófono, ms = desde que empezó), stuckCam(n) → esa cámara no da imágenes,
// suspended → el audio empieza en pausa y el primer resume() no basta, encErrAfter / decErrAt → fallo del codificador
// (tras N imágenes) o del decodificador (en la N.ª), encErrAlways → el codificador falla siempre, decSilent → el primer
// decodificador acepta el vídeo pero no da imágenes, vp8 → hay WebCodecs de vídeo, opus → hay WebCodecs de voz
// (aEncErrAfter / aDecErrAt: fallo del codificador o del decodificador de voz)
function env(o) {
  const t0 = Date.now(), tracks = [], ctxs = [], starts = [], encoded = [], decoded = [], videos = [];
  let camN = 0, micN = 0, decN = 0;
  function mkTrack(kind, extra) { const t = Object.assign({ kind, readyState: 'live', enabled: true, muted: false, stopped: false, _l: [], stop() { this.stopped = true; this.readyState = 'ended'; }, addEventListener(ev, f) { if (ev === 'ended') this._l.push(f); } }, extra || {}); tracks.push(t); return t; }
  const endTrack = (t) => { t.readyState = 'ended'; if (typeof t.onended === 'function') t.onended(); t._l.forEach((f) => f()); };
  class FakeStream {
    constructor(ts) { this.ts = (ts || []).slice(); }
    getTracks() { return this.ts.slice(); } getAudioTracks() { return this.ts.filter((t) => t.kind === 'audio'); } getVideoTracks() { return this.ts.filter((t) => t.kind === 'video'); }
    removeTrack(t) { this.ts = this.ts.filter((x) => x !== t); } addTrack(t) { this.ts.push(t); }
  }
  const navigator = { mediaDevices: { getUserMedia(c) {
    const ms = Date.now() - t0, wantV = !!c.video, wantA = !!c.audio;
    const vn = wantV ? ++camN : 0, an = wantA ? ++micN : 0;
    const delay = typeof o.gumDelay === 'function' ? o.gumDelay(vn || an) : (o.gumDelay || 0);
    return new Promise((res, rej) => setTimeout(() => {
      const fail = (name) => { const e = new Error(name); e.name = name; rej(e); };
      if (wantV && o.cameraDenied) return fail('NotAllowedError');
      if (wantV && o.camFail) { const f = o.camFail(vn, ms); if (f) return fail(f); }
      if (wantA && o.micFail) { const f = o.micFail(an, ms); if (f) return fail(f); }
      const ts = [];
      if (wantA) ts.push(mkTrack('audio'));
      if (wantV) ts.push(mkTrack('video', { stuck: !!(o.stuckCam && o.stuckCam(vn)) }));
      res(new FakeStream(ts));
    }, delay));
  } } };
  class AC {
    constructor() {
      this.state = o.suspended ? 'suspended' : 'running'; this.closed = false; this.destination = {}; this.resumes = 0; ctxs.push(this);
      if (o.worklet) this.audioWorklet = { addModule: (u) => { this.modulos = (this.modulos || []).concat(u); return o.workletFalla ? Promise.reject(new Error('sin módulo')) : o.workletRetiene ? new Promise((ok) => { this.soltarModulo = ok; }) : Promise.resolve(); } }; // P1·F1c
      if (o.clock) Object.defineProperty(this, 'currentTime', { get: () => 10 + (Date.now() - t0) / 1000 }); else this.currentTime = 10; // (2772: o.clock, reloj que avanza)
    }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createScriptProcessor(n) { const p = { onaudioprocess: null, connect() {}, disconnect() {} }; this.proc = p; (this.spSizes = this.spSizes || []).push(n); return p; }
    createBuffer(ch, n, rate) { const d = new Float32Array(n); return { duration: n / rate, rate, data: d, copyToChannel(f) { d.set(f); }, getChannelData() { return d; } }; }
    createBufferSource() { const s = { buffer: null, connect() {}, start(t) { starts.push({ t, d: s.buffer ? s.buffer.duration : 0, buf: s.buffer }); } }; return s; }
    resume() { this.resumes++; if (!o.suspended || this.resumes >= 2) this.state = 'running'; return Promise.resolve(); }
    close() { this.closed = true; this.state = 'closed'; return Promise.resolve(); }
  }
  // <video>: tiene imagen (readyState 4) si su cámara está viva y no está "atascada"
  function mkVideo() {
    const v = { muted: false, plays: 0, setAttribute() {}, srcObject: null, play() { v.plays++; return Promise.resolve(); } };
    Object.defineProperty(v, 'readyState', { get() { const t = v.srcObject && v.srcObject.getVideoTracks()[0]; return t && t.readyState === 'live' && !t.stuck ? 4 : 0; } });
    videos.push(v); return v;
  }
  const document = { visibilityState: 'visible', createElement(tag) { if (tag === 'canvas') return { width: 0, height: 0, getContext() { return { drawImage() {} }; } }; return mkVideo(); } };
  const window = { AudioContext: AC, MediaStream: FakeStream };
  if (o.worklet) { // P1·F1c: AudioWorklet falso (el nodo expone un puerto; el test empuja cuantos de 128)
    window.Blob = class { constructor(p) { this.parts = p; } };
    window.URL = { createObjectURL: (b) => 'blob:fake/' + b.parts.length, revokeObjectURL() { window._revocadas = (window._revocadas || 0) + 1; } };
    window.AudioWorkletNode = class { constructor(c, name) { this.name = name; this.port = { onmessage: null, closed: false, close() { this.closed = true; } }; this.disc = 0; c.wnode = this; c.nodosCreados = (c.nodosCreados || 0) + 1; } connect() {} disconnect() { this.disc++; } };
  }
  if (o.vp8) {
    let encN = 0;
    window.VideoEncoder = class {
      constructor(init) { this.state = 'unconfigured'; this.init = init; this.encodeQueueSize = 0; window._encs = (window._encs || 0) + 1; }
      configure(c) { this.state = 'configured'; (window._cfgs = window._cfgs || []).push(c || {}); }
      encode(f, opt) {
        if (this.state !== 'configured') { const e = new Error('InvalidStateError'); e.name = 'InvalidStateError'; throw e; }
        encN++;
        if (o.encErrAlways || (o.encErrAfter && encN === o.encErrAfter)) { this.state = 'closed'; this.init.error(new Error('Encoding error')); return; }
        const key = !!(opt && opt.keyFrame);
        encoded.push({ at: Date.now(), key });
        this.init.output({ type: key ? 'key' : 'delta', byteLength: 10, copyTo(b) { b.fill(7); } });
      }
      close() { this.state = 'closed'; }
      static isConfigSupported() { return Promise.resolve({ supported: true }); }
    };
    window.VideoDecoder = class {
      constructor(init) { this.state = 'unconfigured'; this.init = init; window._decs = (window._decs || 0) + 1; }
      configure() { this.state = 'configured'; }
      decode(ch) {
        if (this.state !== 'configured') { const e = new Error('InvalidStateError'); e.name = 'InvalidStateError'; throw e; }
        decN++;
        if (o.decErrAt && decN === o.decErrAt) { this.state = 'closed'; setTimeout(() => this.init.error(new Error('Decoding error')), 0); return; }
        if (o.decSilent && window._decs === 1) return; // el primer decodificador se queda parado: acepta y no da imágenes
        decoded.push({ at: Date.now(), type: ch.type });
        this.init.output({ close() {} });
      }
      close() { this.state = 'closed'; }
    };
    window.VideoFrame = class { close() {} };
    // 13-11 (compartir pantalla): <img> del JPEG que manda el nativo; carga al momento con el tamaño que diga window._imgSize
    window.Image = class { set src(v) { this._src = v; const sz = window._imgSize || [1080, 2340]; this.naturalWidth = sz[0]; this.naturalHeight = sz[1]; setTimeout(() => this.onload && this.onload(), 0); } get src() { return this._src; } };
    window.EncodedVideoChunk = class { constructor(i) { Object.assign(this, i); } };
  }
  if (o.opus) {
    let aEncN = 0, aDecN = 0;
    const closedErr = () => { const e = new Error('InvalidStateError'); e.name = 'InvalidStateError'; return e; };
    window.AudioEncoder = class {
      constructor(init) { this.state = 'unconfigured'; this.init = init; window._aencs = (window._aencs || 0) + 1; }
      configure() { this.state = 'configured'; }
      encode() {
        if (this.state !== 'configured') throw closedErr();
        aEncN++; const tag = aEncN & 255;
        if (o.aEncErrAfter && aEncN === o.aEncErrAfter) { this.state = 'closed'; setTimeout(() => this.init.error(new Error('Encoding error')), 0); return; }
        this.init.output({ byteLength: 40, copyTo(b) { b.fill(o.aTag ? tag : 5); } }); // (o.aTag: cada trama lleva su número)
      }
      close() { this.state = 'closed'; }
      static isConfigSupported() { return Promise.resolve({ supported: true }); }
    };
    window.AudioDecoder = class {
      constructor(init) { this.state = 'unconfigured'; this.init = init; window._adecs = (window._adecs || 0) + 1; }
      configure() { this.state = 'configured'; }
      decode(ch) {
        if (this.state !== 'configured') throw closedErr();
        aDecN++; (window._adecLog = window._adecLog || []).push(ch && ch.data ? ch.data[0] : null);
        if (o.aDecErrAt && aDecN === o.aDecErrAt) { this.state = 'closed'; setTimeout(() => this.init.error(new Error('Decoding error')), 0); return; }
        this.init.output({ numberOfFrames: 960, sampleRate: 48000, copyTo(f) { f.fill(typeof o.aDecFill === 'function' ? o.aDecFill() : 0.1); }, close() {} });
      }
      close() { this.state = 'closed'; }
      static isConfigSupported() { return Promise.resolve({ supported: true }); }
    };
    window.AudioData = class { constructor(i) { Object.assign(this, i); (window._adLog = window._adLog || []).push(i.numberOfFrames); (window._adData = window._adData || []).push(Float32Array.from(i.data)); } close() {} };
    window.EncodedAudioChunk = class { constructor(i) { Object.assign(this, i); } };
  }
  const mod = new Function('window', 'navigator', 'document', 'MediaStream', src + '\nreturn { createCallMedia, unpackCallPacket };')(window, navigator, document, FakeStream);
  const live = (kind) => tracks.filter((t) => t.kind === kind && !t.stopped && t.readyState === 'live').length;
  return { mod, tracks, ctxs, starts, encoded, decoded, videos, live, endTrack, window, document };
}
// Paquete de vídeo como los que manda call_media.js: [1 = imagen completa / 0 = diferencia][datos]
const vpk = (key) => { const b = new Uint8Array(12); b[0] = key ? 1 : 0; b.fill(9, 1); return b; };
const mk = (e, extra) => e.mod.createCallMedia(Object.assign({ onPacket() {}, codecs: 'ulaw' }, extra || {}));

(async () => {
  const r = {};
  // --- 2768 ---
  // 1. Se cuelga mientras el micrófono aún se abre (diálogo de permiso, teléfono lento) y luego el micrófono da audio
  {
    const e = env({ gumDelay: 400 });
    const packets = [];
    const m = mk(e, { onPacket: (b) => packets.push(b) });
    const p = m.start().then(() => 'ok', (er) => 'error ' + er.message);
    await sleep(50); m.stop();
    await p; await sleep(100);
    const ctx = e.ctxs[0];
    if (ctx && ctx.proc && ctx.proc.onaudioprocess) for (let i = 0; i < 30; i++) ctx.proc.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.1) } });
    r.colgar_mientras_abre_el_micro = { micros_abiertos: e.live('audio'), audio_abierto: e.ctxs.filter((c) => !c.closed).length, voz_tras_colgar: packets.length };
  }
  // 2. Videollamada SIN cámara de verdad (NotFoundError, fallo duro): al menos voz, y el estado lo dice al instante
  // ('none', sin reintentar — no hay cámara que esperar). El permiso denegado (NotAllowedError), que en Android suele
  // ser transitorio, se reintenta y se prueba aparte en 7b/7c.
  {
    const e = env({ camFail: () => 'NotFoundError', vp8: true });
    const states = [];
    const m = mk(e, { video: true, onVideoPacket() {}, onState: (s) => states.push(s && s.cam) });
    r.video_sin_camara = await m.start().then((i) => ({ empieza: true, video: !!i.video, micros: e.live('audio') }), () => ({ empieza: false, micros: e.live('audio') }));
    await sleep(300);
    r.video_sin_camara.estado = states[states.length - 1] || null;
    m.stop();
  }
  // 3. Girar la cámara y colgar antes de que abra la otra
  {
    const e = env({ vp8: true, gumDelay: (n) => (n <= 1 ? 0 : 400) });
    const m = mk(e, { video: true, onVideoPacket() {} });
    await m.start();
    const f = m.flip(); await sleep(50); m.stop(); await f; await sleep(50);
    r.girar_y_colgar = { camaras_encendidas: e.live('video'), micros_abiertos: e.live('audio') };
  }
  // 4. Dos toques seguidos en "Girar"
  {
    const e = env({ vp8: true, gumDelay: (n) => (n <= 1 ? 0 : 300) });
    const m = mk(e, { video: true, onVideoPacket() {} });
    await m.start();
    const f1 = m.flip(); await sleep(20); const f2 = m.flip();
    await Promise.all([f1, f2]);
    r.girar_dos_veces = { camaras_a_la_vez: e.live('video') };
    m.stop();
    r.girar_dos_veces.camaras_tras_colgar = e.live('video');
  }
  // 5. Ráfaga de 20 paquetes de voz a la vez (tras un atasco de la radio)
  {
    const e = env({});
    const m = mk(e);
    await m.start();
    const pk = () => { const p = new Uint8Array(4 + 800); p[0] = 2; p[1] = 1; p[2] = 800 >> 8; p[3] = 800 & 255; p.fill(0xff, 4); return p; };
    for (let i = 0; i < 20; i++) m.play(pk(), i);
    const iv = e.starts.map((s) => [s.t, s.t + s.d]);
    let maxAtOnce = iv.length ? 1 : 0;
    for (let i = 0; i < iv.length; i++) { let c = 1; for (let j = 0; j < iv.length; j++) if (j !== i && iv[j][0] < iv[i][1] - 1e-9 && iv[j][1] > iv[i][0] + 1e-9) c++; maxAtOnce = Math.max(maxAtOnce, c); }
    r.rafaga = { suenan: iv.length, a_la_vez_max: maxAtOnce };
    m.stop();
  }
  // --- 2769 ---
  // 6. Cámara ocupada un momento al empezar (p. ej. aún soltándose de la llamada anterior): 2 intentos fallan
  {
    const e = env({ vp8: true, camFail: (n) => (n <= 2 ? 'NotReadableError' : null) });
    const sent = [];
    const m = mk(e, { video: true, onVideoPacket: (b) => sent.push(b) });
    const i = await m.start().catch(() => ({}));
    await sleep(1200);
    r.camara_ocupada_un_momento = { video: !!i.video, imagenes_enviadas: sent.length, micros: e.live('audio') };
    m.stop();
  }
  // 7. Cámara ocupada ~5 s: se empieza con voz y entra el vídeo cuando la cámara se libera
  {
    const e = env({ vp8: true, camFail: (n, ms) => (ms < 5000 ? 'NotReadableError' : null) });
    const sent = [], states = [];
    const m = mk(e, { video: true, onVideoPacket: (b) => sent.push(b), onState: (s) => states.push(s && s.cam) });
    const i = await m.start().catch(() => ({}));
    const voz = e.live('audio');
    const t = await until(() => sent.length > 0, 14000);
    r.camara_ocupada_5s = { al_empezar_video: !!i.video, voz_al_empezar: voz, video_entra_ms: t, estados: states.filter((x, k) => x !== states[k - 1]) };
    m.stop();
  }
  // 7b. #dueño 01-11 (diagnóstico de videollamada «Cámara: NotAllowedError: solo voz»): un permiso denegado TRANSITORIO
  // al activar la cámara (ocupada por la llamada anterior / app recién en primer plano) se reintenta y el vídeo entra.
  // Antes NotAllowedError era final → camNextTry=Infinity → quedaba en «solo voz» toda la llamada (sin vídeo nunca).
  {
    const e = env({ vp8: true, camFail: (n, ms) => (ms < 3000 ? 'NotAllowedError' : null) });
    const sent = [], states = [];
    const m = mk(e, { video: true, onVideoPacket: (b) => sent.push(b), onState: (s) => states.push(s && s.cam) });
    const i = await m.start().catch(() => ({}));
    const voz = e.live('audio');
    const t = await until(() => sent.length > 0, 14000);
    r.camara_permiso_transitorio = { al_empezar_video: !!i.video, voz_al_empezar: voz, video_entra_ms: t, estados: states.filter((x, k) => x !== states[k - 1]) };
    m.stop();
  }
  // 7c. Permiso de cámara denegado SIEMPRE (de verdad): se reintenta unas pocas veces (no gira para siempre) y cae a
  // «solo voz» ('none'); la voz sigue. (El micro no se toca: su NotAllowedError sigue siendo final al instante.)
  {
    const e = env({ vp8: true, camFail: () => 'NotAllowedError' });
    const sent = [], states = [];
    const m = mk(e, { video: true, onVideoPacket: (b) => sent.push(b), onState: (s) => states.push(s && s.cam) });
    await m.start().catch(() => ({}));
    await sleep(10000);
    r.camara_permiso_denegado = { micros: e.live('audio'), imagenes: sent.length, estado_final: states[states.length - 1], hubo_retry: states.indexOf('retry') >= 0 };
    m.stop();
  }
  // 8. Micrófono ocupado al empezar (otra app lo soltaba): el primer intento falla
  {
    const e = env({ micFail: (n) => (n === 1 ? 'NotReadableError' : null) });
    const packets = [];
    const m = mk(e, { onPacket: (b) => { if (b.length > 2) packets.push(b); } }); // (los de 2 bytes son "sigo aquí", sin voz)
    const st = await m.start().then(() => 'ok', (er) => 'error ' + er.message);
    await sleep(100);
    const ctx = e.ctxs[e.ctxs.length - 1];
    if (ctx && ctx.proc && ctx.proc.onaudioprocess) for (let k = 0; k < 10; k++) ctx.proc.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.1) } });
    await sleep(200);
    r.micro_ocupado_un_momento = { empieza: st, micros: e.live('audio'), voz_enviada: packets.length };
    m.stop();
  }
  // 9. El sistema corta la cámara en plena llamada (otra app, segundo plano y vuelta): se vuelve a abrir sola
  {
    const e = env({ vp8: true });
    const sent = [];
    const m = mk(e, { video: true, onVideoPacket: (b) => sent.push(b) });
    await m.start();
    await sleep(600);
    const cam = e.tracks.find((t) => t.kind === 'video' && t.readyState === 'live');
    if (cam) e.endTrack(cam);
    const n0 = sent.length;
    await sleep(200);
    const n1 = sent.length;
    const t = await until(() => sent.length > n1 + 3, 6000);
    r.camara_cortada = { imagenes_antes: n0, vuelve_ms: t, camaras_vivas: e.live('video') };
    m.stop();
  }
  // 9b. COLA 25 (diag. 18-11): videollamada contestada desde el aviso: el WebView sigue «hidden» pero Android ya está en primer
  //     plano (bleInterface._foreground). La cámara cortada se vuelve a abrir igual (antes: 63 s sin imagen propia).
  {
    const e = env({ vp8: true });
    const sent = [];
    const m = mk(e, { video: true, onVideoPacket: (b) => sent.push(b) });
    await m.start();
    await sleep(600);
    e.document.visibilityState = 'hidden'; e.window.bleInterface = { _foreground: true };
    const cam = e.tracks.find((t) => t.kind === 'video' && t.readyState === 'live');
    if (cam) e.endTrack(cam);
    await sleep(200);
    const n1 = sent.length;
    const t = await until(() => sent.length > n1 + 3, 6000);
    r.camara_cortada_aviso = { vuelve_ms: t, camaras_vivas: e.live('video') };
    m.stop();
  }
  // 10. Cámara abierta pero sin imágenes (el <video> no arranca): se reanuda y, si no, se vuelve a abrir
  {
    const e = env({ vp8: true, stuckCam: (n) => n === 1 });
    const sent = [];
    const m = mk(e, { video: true, onVideoPacket: (b) => sent.push(b) });
    await m.start();
    const t = await until(() => sent.length > 3, 10000);
    r.camara_sin_imagenes = { imagenes_ms: t, camaras_vivas: e.live('video') };
    m.stop();
  }
  // 11. Audio en pausa al empezar (el primer resume() no basta): se insiste
  {
    const e = env({ suspended: true });
    const m = mk(e);
    await m.start();
    const t = await until(() => e.ctxs[0] && e.ctxs[0].state === 'running', 5000);
    r.audio_en_pausa = { reanudado_ms: t, intentos: e.ctxs[0] ? e.ctxs[0].resumes : 0 };
    m.stop();
  }
  // 12. Falla el codificador de vídeo a media llamada: se rehace
  {
    const e = env({ vp8: true, encErrAfter: 8 });
    const sent = [];
    const m = mk(e, { video: true, onVideoPacket: (b) => sent.push(b) });
    await m.start();
    await sleep(1200);
    const n1 = sent.length;
    const t = await until(() => sent.length > n1 + 5, 4000);
    r.codificador_falla = { imagenes_antes: n1, sigue_ms: t };
    m.stop();
  }
  // 13. Falla el decodificador del otro (imagen dañada): antes quedaba cerrado y en negro hasta colgar
  {
    const e = env({ vp8: true, decErrAt: 3 });
    let keyReq = 0;
    const m = mk(e, { onNeedKey: () => keyReq++ });
    m.playVideo(vpk(true)); m.playVideo(vpk(false)); m.playVideo(vpk(false)); // la 3.ª falla
    await sleep(50);
    const before = e.decoded.length;
    for (let k = 0; k < 4; k++) { m.playVideo(vpk(false)); await sleep(20); }
    m.playVideo(vpk(true)); for (let k = 0; k < 4; k++) { m.playVideo(vpk(false)); await sleep(20); }
    r.decodificador_falla = { imagenes_tras_el_fallo: e.decoded.length - before, pide_imagen_completa: keyReq };
    m.stop();
  }
  // 14. Llega vídeo pero sin imagen completa (se perdió): se pide al otro enseguida
  {
    const e = env({ vp8: true });
    let keyReq = 0;
    const m = mk(e, { onNeedKey: () => keyReq++ });
    for (let k = 0; k < 10; k++) { m.playVideo(vpk(false)); await sleep(100); }
    r.sin_imagen_completa = { pide_imagen_completa: keyReq };
    m.stop();
  }
  // 15. El otro pide una imagen completa: la siguiente que sale lo es
  {
    const e = env({ vp8: true });
    const m = mk(e, { video: true, onVideoPacket() {} });
    await m.start();
    await sleep(300);
    const n0 = e.encoded.length;
    if (typeof m.requestKey === 'function') m.requestKey();
    await sleep(200);
    r.pedir_imagen_completa = { siguiente_completa: !!(e.encoded[n0] && e.encoded[n0].key) };
    m.stop();
  }
  // 16. Falla el codificador de voz (Opus) a media llamada: se rehace (antes quedaba cerrado: sin voz hasta colgar)
  {
    const e = env({ opus: true, aEncErrAfter: 5 });
    const packets = [];
    const m = mk(e, { codecs: 'opus,ulaw', onPacket: (b) => { if (b.length > 2) packets.push(b); } }); // (los de 2 bytes son "sigo aquí")
    const i = await m.start().catch(() => ({}));
    const ctx = e.ctxs[e.ctxs.length - 1];
    const feed = async (n) => { for (let k = 0; k < n; k++) { if (ctx && ctx.proc && ctx.proc.onaudioprocess) ctx.proc.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.1) } }); await sleep(43); } };
    await feed(10); // el 5.º bloque falla
    const n1 = packets.length;
    await feed(50); // ~2 s más de voz
    r.opus_falla = { codec: i.codec || null, voz_antes: n1, voz_despues: packets.length - n1, codificadores: e.window._aencs || 0 };
    m.stop();
  }
  // 17. Falla el decodificador de voz (lo que llega del otro): con el siguiente paquete se rehace
  {
    const e = env({ opus: true, aDecErrAt: 3 });
    const m = mk(e, { codecs: 'opus,ulaw' });
    await m.start().catch(() => ({}));
    const pk = () => { const p = new Uint8Array(4 + 40); p[0] = 1; p[1] = 1; p[2] = 0; p[3] = 40; p.fill(3, 4); return p; };
    for (let k = 0; k < 3; k++) { m.play(pk()); await sleep(20); } // el 3.º falla
    const n0 = e.starts.length;
    for (let k = 0; k < 5; k++) { m.play(pk()); await sleep(20); }
    r.opus_recibir_falla = { suenan_tras_el_fallo: e.starts.length - n0, decodificadores: e.window._adecs || 0 };
    m.stop();
  }
  // 18. Sin micrófono (permiso quitado): la llamada sigue, sale un "sigo aquí" sin voz cada ~2 s y el estado lo dice
  {
    const e = env({ micFail: () => 'NotAllowedError' });
    const packets = [], states = [];
    const m = mk(e, { onPacket: (b) => packets.push({ n: b.length, at: Date.now() }), onState: (s) => states.push(s && s.mic) });
    const i = await m.start().then((x) => x, () => null);
    await sleep(5500);
    const vacios = packets.filter((x) => x.n <= 2);
    const gaps = vacios.slice(1).map((x, k) => x.at - vacios[k].at);
    r.sin_micro = { empieza: !!i, mic: i ? i.mic : null, estado: states[states.length - 1] || null, sigo_aqui: vacios.length, hueco_max_ms: gaps.length ? Math.max(...gaps) : null, micros: e.live('audio') };
    m.stop();
  }
  // 19. El codificador de vídeo falla siempre (teléfono con el codificador roto): se rehace como mucho una vez por segundo y
  //     el registro no se llena (antes, unas 7 por segundo y un aviso por cada una); la voz sigue
  {
    const e = env({ vp8: true, encErrAlways: true });
    const warns = [], ow = console.warn;
    console.warn = (...a) => { warns.push(a.join(' ')); };
    const m = mk(e, { video: true, onVideoPacket() {} });
    const i = await m.start().catch(() => ({}));
    const n0 = e.window._encs || 0;
    await sleep(3000);
    console.warn = ow;
    r.codificador_siempre_falla = { empieza: !!i.codec, codificadores_en_3s: (e.window._encs || 0) - n0, avisos: warns.filter((w) => /codificar/.test(w)).length, micros: e.live('audio') };
    m.stop();
  }
  // 20. Llega vídeo pero el decodificador se queda parado (no da imágenes): a los 3 s se pide una imagen completa y, si
  //     sigue, a los 6 s un decodificador nuevo (con la siguiente imagen completa, ya se ve)
  {
    const e = env({ vp8: true, decSilent: true });
    let keyReq = 0;
    const m = mk(e, { onNeedKey: () => keyReq++ });
    await m.start().catch(() => ({}));
    const t0 = Date.now();
    let keyAt = null, n = 0;
    while (Date.now() - t0 < 8500) { m.playVideo(vpk(n % 30 === 0)); n++; if (keyReq && keyAt === null) keyAt = Date.now() - t0; await sleep(66); }
    r.decodificador_parado = { pide_completa_ms: keyAt, decodificadores: e.window._decs || 0, se_ve: e.decoded.length > 0, en_vivo: typeof m.remoteLive === 'function' ? m.remoteLive() : null };
    m.stop();
  }
  // --- P1·F1a (llamada ~300 ms, 15-12) ---
  // 22-24. Paquetes de 40 ms con el primero ya; RED (formato 3: las 2 tramas anteriores) con 'opus2'; sin 'opus2' el formato de siempre
  {
    const emod = env({}).mod;
    // P1·F1c: un lote = 960 muestras (antes bloques de 2048: cada uno daba una trama; ahora 2 por bloque)
    const alimentar = async (e, n) => { const ctx = e.ctxs[e.ctxs.length - 1]; for (let k = 0; k < n; k++) { ctx.proc.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(960).fill(0.1) } }); await sleep(43); } };
    const emisor = async (co, n) => {
      const e = env({ opus: true, aTag: true }), packets = [];
      const m = mk(e, { codecs: co, onPacket: (b) => { if (b.length > 2) packets.push({ b, at: Date.now() }); } });
      await m.start().catch(() => ({}));
      const ctx = e.ctxs[e.ctxs.length - 1];
      ctx.proc.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(960).fill(0.1) } });
      const primero = packets.length; // la primera trama sale sin esperar los 40 ms
      await sleep(43); await alimentar(e, n - 1);
      m.stop();
      return { packets: packets.map((p) => p.b), primero };
    };
    // (a) sin RED: ningún paquete con más de 2 tramas nuevas (antes hasta 100 ms ≈ 5) y el primero sale al momento
    const a = await emisor('opus,ulaw', 14);
    const ua = a.packets.map((b) => emod.unpackCallPacket(b));
    r.f1a_paquete_40ms = { primero: a.primero, max_tramas: Math.max(...ua.map((u) => u.frames.length)), paquetes: a.packets.length };
    // (b) con RED: formato 3, índices seguidos con las 2 tramas anteriores repetidas; se pierde un paquete del medio y el receptor decodifica
    //     cada trama una sola vez y en orden (sin hueco ni repetidas)
    const b = await emisor('opus2,opus,ulaw', 16);
    const ub = b.packets.map((x) => emod.unpackCallPacket(x));
    let seguidos = true;
    ub.forEach((u, i) => { if (u.codec !== 3) seguidos = false; if (i) { const fin = ub[i - 1].idx + ub[i - 1].frames.length; if (!(u.idx >= fin - 2 && u.idx < fin && u.idx + u.frames.length > fin)) seguidos = false; } });
    const er = env({ opus: true, aTag: true });
    const mr = mk(er, { codecs: 'opus2,opus,ulaw' });
    await mr.start().catch(() => ({}));
    const perdido = 3;
    b.packets.forEach((x, i) => { if (i !== perdido) mr.play(x); });
    await sleep(100);
    const dec = er.window._adecLog || [], total = ub[ub.length - 1].idx + ub[ub.length - 1].frames.length;
    const esperado = []; for (let k = 1; k <= total; k++) esperado.push(k);
    r.f1a_red = { codec3: ub.every((u) => u.codec === 3), seguidos, paquetes: b.packets.length, total, decodificadas: dec.length, igual: JSON.stringify(dec) === JSON.stringify(esperado) };
    mr.stop();
    // (c) el otro sin 'opus2' (teléfono con la versión anterior): paquetes de siempre (codec 1, sin índice), que él sabe decodificar
    const c = await emisor('opus,ulaw', 8);
    const uc = c.packets.map((x) => emod.unpackCallPacket(x));
    r.f1a_sin_opus2 = { todos_codec1: uc.length > 0 && uc.every((u) => u.codec === 1 && u.idx === undefined), paquetes: uc.length };
    // setPeerCodecs sin opus2 a media llamada también apaga RED (el otro adoptado, p. ej. en grupo)
    const e2 = env({ opus: true, aTag: true }), p2 = [];
    const m2 = mk(e2, { codecs: 'opus2,opus,ulaw', onPacket: (x) => { if (x.length > 2) p2.push(x); } });
    await m2.start().catch(() => ({}));
    m2.setPeerCodecs('opus,ulaw');
    await alimentar(e2, 6); m2.stop();
    r.f1a_sin_opus2.set_peer = p2.length > 0 && p2.every((x) => x[0] === 1);
  }
  // --- P1·F1b (colchón adaptativo, PLC, recorte de silencio; 15-12) ---
  {
    const emod = env({}).mod;
    // paquetes reales de 40 ms con RED (formato 3), una sola vez
    const eg = env({ opus: true, aTag: true }), pk = [];
    const mg = mk(eg, { codecs: 'opus2,opus,ulaw', onPacket: (b) => { if (b.length > 2) pk.push(b); } });
    await mg.start().catch(() => ({}));
    const cg = eg.ctxs[eg.ctxs.length - 1];
    { const dn = Date.now; let fk = dn.call(Date); Date.now = () => fk; // P1·F1b r2: reloj falso (sin sleep real): 43 ms por bloque
      try { for (let k = 0; k < 34; k++) { cg.proc.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.1) } }); fk += 43; } } finally { Date.now = dn; } }
    mg.stop();
    const rx = (extra) => { const e = env(Object.assign({ opus: true, aTag: true }, extra || {})); let t = 1000; const m = mk(e, { codecs: 'opus2,opus,ulaw', now: () => t }); return { e, m, avance: (ms) => { t += ms; }, ctx: () => e.ctxs[e.ctxs.length - 1] }; };
    // (a) colchón: tras un corte, el colchón sigue al jitter (llegadas parejas → bajo; muy irregulares → alto, nunca > 200 ms)
    const colchon = async (deltas) => {
      const x = rx(); await x.m.start().catch(() => ({}));
      const n = Math.min(pk.length - 1, deltas.length);
      for (let k = 0; k < n; k++) { x.avance(deltas[k]); x.m.play(pk[k]); }
      const c = x.ctx(); c.currentTime = 100; const n0 = x.e.starts.length;
      x.avance(deltas[0]); x.m.play(pk[n]);
      const s = x.m.stats(); x.m.stop();
      return { pre: x.e.starts[n0] ? x.e.starts[n0].t - 100 : null, st: s };
    };
    const par = await colchon(new Array(30).fill(40));
    const irr = await colchon(Array.from({ length: 30 }, (_, k) => (k % 2 ? 5 : 120)));
    r.f1b_colchon_adaptativo = { parejo_pre: par.pre, parejo_ms: par.st.colchonMs, irreg_pre: irr.pre, irreg_ms: irr.st.colchonMs, irreg_jitter_ms: irr.st.jitterMs };
    // (b) PLC: se pierden 2 paquetes seguidos (sus tramas ni vienen en RED) → UN trozo de la última voz a la mitad; con 1 solo perdido, RED lo cubre y no hay PLC
    const plc = async (perdidos) => {
      const x = rx(); await x.m.start().catch(() => ({}));
      for (let k = 0; k < 12; k++) { if (!perdidos.includes(k)) { x.avance(40); x.m.play(pk[k]); } }
      const medio = x.e.starts.filter((q) => q.buf && Math.abs(q.buf.data[0] - 0.05) < 1e-6).length;
      const s = x.m.stats(); x.m.stop();
      return { plc: s.plc, medio };
    };
    r.f1b_plc = { dos: await plc([5, 6]), uno: await plc([5]) };
    // (c) recorte: muy por delante, un trozo en silencio se tira y uno con voz se queda
    {
      let nivel = 0.1;
      const x = rx({ aDecFill: () => nivel }); await x.m.start().catch(() => ({}));
      for (let k = 0; k < 5; k++) { x.avance(40); x.m.play(pk[k]); }
      const n0 = x.e.starts.length;
      nivel = 0; x.avance(40); x.m.play(pk[5]);
      const tras = x.e.starts.length, rec = x.m.stats().recortes;
      nivel = 0.1; x.avance(40); x.m.play(pk[6]);
      r.f1b_recorte_solo_silencio = { silencio_agendado: tras - n0, recortes: rec, voz_agendada: x.e.starts.length - tras, recortes_final: x.m.stats().recortes };
      x.m.stop();
    }
    // P1·F1b r2: (d) desorden: llega el 7 antes que el 6 (dentro de la espera): sin PLC, en orden; uno que llega ya pasado el plazo → PLC y el tarde se cuenta
    {
      const x = rx(); await x.m.start().catch(() => ({}));
      for (let k = 0; k < 5; k++) { x.avance(40); x.m.play(pk[k]); }
      x.avance(20); x.m.play(pk[7]); x.avance(10); x.m.play(pk[6]); x.avance(10); x.m.play(pk[8]);
      const s1 = x.m.stats();
      x.avance(40); x.m.play(pk[11]); x.avance(100); x.m.play(pk[12]); x.avance(10); x.m.play(pk[9]); // 9-10 se pierden y llegan tarde
      const s2 = x.m.stats(); x.m.stop();
      r.f1b_desorden = { plc_orden: s1.plc, tarde_orden: s1.tarde, plc_final: s2.plc, tarde_final: s2.tarde };
    }
    // (e) silencio/keepalive vacío (0 tramas) no mete muestras de jitter y el siguiente real tampoco; muestra ≤ 0,5 s
    {
      const x = rx(); await x.m.start().catch(() => ({}));
      for (let k = 0; k < 12; k++) { x.avance(40); x.m.play(pk[k]); }
      const j0 = x.m.stats().jitterMs;
      x.avance(2000); x.m.play(Uint8Array.from([3, 0, 0, 0, 0, 12])); x.avance(2000); x.m.play(pk[12]); x.avance(40); x.m.play(pk[13]);
      const j1 = x.m.stats().jitterMs; x.m.stop();
      r.f1b_keepalive = { j0, j1 };
    }
    // (f) PLC solo con voz fresca (< 200 ms): hueco tras 1 s sin llegadas no tapa con voz vieja
    {
      const x = rx(); await x.m.start().catch(() => ({}));
      for (let k = 0; k < 5; k++) { x.avance(40); x.m.play(pk[k]); }
      x.avance(1000); x.m.play(pk[9]); x.avance(60); x.m.play(pk[10]);
      r.f1b_plc_fresco = { plc: x.m.stats().plc }; x.m.stop();
    }
    // (g) tope: la voz se guarda hasta 0,6 s por delante (F-126); lo que pase de ahí se tira aunque suene (el retraso queda acotado)
    {
      const x = rx(); await x.m.start().catch(() => ({}));
      x.avance(40); x.m.play(pk[0]); const c = x.ctx(); c.currentTime = 100;
      const vt0 = x.m.stats().vozTirada, manda = Math.min(pk.length - 1, 24);
      for (let k = 1; k <= manda; k++) { x.avance(1); x.m.play(pk[k]); } // ráfaga con voz: se acumula por delante
      const maxAdel = Math.max.apply(null, x.e.starts.map((q) => q.t - 100).filter((v) => v > -50));
      r.f1b_recorte_forzado = { mandados: manda, tirados: x.m.stats().vozTirada - vt0, max_adelanto: maxAdel }; x.m.stop();
    }
  }
  // --- 2772 ---
  // 21. Girar el teléfono en plena videollamada: la imagen de la cámara pasa de vertical (480x640) a apaisada (640x480):
  //     codificador nuevo con la forma nueva (antes siempre 320x240: recortada o estirada) y la siguiente imagen completa
  {
    const e = env({ vp8: true });
    const m = mk(e, { video: true, onVideoPacket() {} });
    await m.start();
    const vid = e.videos[e.videos.length - 1];
    vid.videoWidth = 480; vid.videoHeight = 640;
    await sleep(400);
    const cfg1 = (e.window._cfgs || []).slice(-1)[0] || {};
    const n0 = e.encoded.length;
    vid.videoWidth = 640; vid.videoHeight = 480;
    await sleep(400);
    const cfg2 = (e.window._cfgs || []).slice(-1)[0] || {};
    r.girar_telefono = { vertical: cfg1.width + 'x' + cfg1.height, apaisada: cfg2.width + 'x' + cfg2.height, siguiente_completa: !!(e.encoded[n0] && e.encoded[n0].key), tiempo_real: cfg2.latencyMode || null };
    m.stop();
  }
  // 22. Eco en la llamada: suena la voz del otro (μ-law, como la manda su teléfono) y vuelve al micrófono a los 80 ms con
  //     la mitad de fuerza (altavoz). Con los filtros de voz (call_voice_fx.js), lo que se manda baja al menos 10 dB
  //     frente a la misma llamada sin filtros; desde los 5 s uno habla a la vez y su voz pasa (como mucho −6 dB).
  {
    const fxFile = path.join(path.resolve(process.argv[2]), 'src', 'ui', 'call_voice_fx.js');
    const fxMod = fs.existsSync(fxFile) ? new Function(fs.readFileSync(fxFile, 'utf8').replace(/^export /gm, '') + '\nreturn { createVoiceFx };')() : null;
    const ulawEnc = (x) => { x = Math.max(-1, Math.min(1, x)) * 32635; const sign = x < 0 ? 0x80 : 0; if (sign) x = -x; x += 132; let ex = 7; for (let mk2 = 0x4000; (x & mk2) === 0 && ex > 0; mk2 >>= 1) ex--; return ~(sign | (ex << 4) | ((x >> (ex + 3)) & 0x0f)) & 0xff; };
    const ulawDec = (u) => { u = ~u & 0xff; const sign = u & 0x80, ex = (u >> 4) & 7, man = u & 0x0f; let x = ((man << 3) + 132) << ex; x -= 132; return (sign ? -x : x) / 32635; };
    // Voz sintética con sílabas al azar (como voicefx.js)
    const voice = (f0, amp, seed) => {
      let x = Math.floor(seed * 1e6) % 2147483646 + 1; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647; const segs = [];
      for (let t = 0; t < 30;) { const d = 0.08 + 0.22 * rnd(), on = rnd() > 0.25; segs.push([t, t + d, on ? 0.5 + 0.5 * rnd() : 0]); t += d; }
      return (t) => { if (t < 0) return 0; const g = segs.find((q) => t >= q[0] && t < q[1]); if (!g || !g[2]) return 0; const env1 = g[2] * Math.sin(Math.PI * (t - g[0]) / (g[1] - g[0])); let sm = 0; for (let k = 1; k <= 12; k++) sm += Math.sin(2 * Math.PI * f0 * k * t + k * seed) / k; return amp * 0.6 * sm * env1; };
    };
    const echoCall = async (withFx) => {
      const e = env({ clock: true });
      const sent = [];
      const m = mk(e, { onPacket: (b) => sent.push({ at: Date.now(), b }), voiceFx: withFx && fxMod ? fxMod.createVoiceFx : undefined });
      await m.start();
      const ctx = e.ctxs[e.ctxs.length - 1];
      const T0 = Date.now(), farV = voice(140, 0.5, 0.31), nearV = voice(220, 0.4, 0.77), NEAR_AT = 5;
      // Lo que sonaba en el altavoz en el instante τ (reloj del audio): de lo que call_media.js programó de verdad
      const played = (tau) => { for (let i = e.starts.length - 1; i >= 0; i--) { const q = e.starts[i]; if (q.t <= tau && tau < q.t + q.d && q.buf && q.buf.data) return q.buf.data[Math.floor((tau - q.t) * q.buf.rate)] || 0; } return 0; };
      let farT = 0, nearE = 0, nearN = 0;
      while (Date.now() - T0 < 9000) {
        const el = (Date.now() - T0) / 1000;
        while (farT <= el + 0.1) { const pk = new Uint8Array(804); pk[0] = 2; pk[1] = 1; pk[2] = 800 >> 8; pk[3] = 800 & 255; for (let i = 0; i < 800; i++) pk[4 + i] = ulawEnc(farV(farT + i / 8000)); m.play(pk); farT += 0.1; }
        const now = ctx.currentTime, inp = new Float32Array(2048);
        for (let i = 0; i < 2048; i++) { const w = el - (2048 - i) / 48000, nv = w >= NEAR_AT ? nearV(w) : 0; inp[i] = 0.5 * played(now - (2048 - i) / 48000 - 0.08) + nv; if (w >= NEAR_AT + 0.5) { nearE += nv * nv; nearN++; } }
        ctx.proc.onaudioprocess({ inputBuffer: { getChannelData: () => inp } });
        await sleep(43);
      }
      m.stop();
      const lvl = (a, b) => { let e2 = 0, n = 0; sent.forEach((x) => { const t = (x.at - T0) / 1000; if (t < a || t >= b) return; const p = e.mod.unpackCallPacket(x.b); if (!p || p.codec !== 2) return; p.frames.forEach((f) => { for (let i = 0; i < f.length; i++) { const v2 = ulawDec(f[i]); e2 += v2 * v2; n++; } }); }); return Math.sqrt(e2 / (n || 1)); };
      return { eco: lvl(2, 5), ambos: lvl(NEAR_AT + 0.5, 9), voz: Math.sqrt(nearE / (nearN || 1)) };
    };
    const sinF = await echoCall(false), conF = await echoCall(true);
    const dbr = (a, b) => (a > 0 && b > 0 ? Math.round(20 * Math.log10(a / b) * 10) / 10 : null);
    r.eco_en_llamada = { filtros: !!fxMod, eco_baja_dB: dbr(sinF.eco, conF.eco), voz_propia_dB: dbr(conF.ambos, conF.voz) };
  }
  // --- 13-11 (dueño): compartir pantalla ---
  // 23. En plena videollamada se comparte la pantalla (1080x2340): codificador nuevo con la forma de la pantalla y el lado
  //     largo en 960 (las letras se leen), la cámara se apaga mientras tanto, con la pantalla quieta ~1 imagen por segundo
  //     (no 15); al dejar de compartir vuelve la cámara con su forma (360x480) y la siguiente imagen es completa.
  {
    const e = env({ vp8: true });
    const m = mk(e, { video: true, onVideoPacket() {} });
    await m.start();
    const vid = e.videos[e.videos.length - 1];
    vid.videoWidth = 480; vid.videoHeight = 640;
    await sleep(400);
    const vt = () => e.tracks.find((t) => t.kind === 'video' && !t.stopped);
    const okApi = typeof m.screen === 'function' && typeof m.screenFrame === 'function';
    let cfgS = {}, porSeg = null, camApagada = null, primeraCompleta = false;
    if (okApi) {
      m.screen(true);
      e.window._imgSize = [1080, 2340];
      m.screenFrame('AAAA', 1080, 2340);
      await sleep(400);
      cfgS = (e.window._cfgs || []).slice(-1)[0] || {};
      camApagada = !!(vt() && vt().enabled === false);
      const n0 = e.encoded.length;
      await sleep(400); // la primera imagen ya salió
      primeraCompleta = !!(e.encoded[n0 - 1] && e.encoded[n0 - 1].key) || !!(e.encoded[n0] && e.encoded[n0].key);
      const n1 = e.encoded.length; await sleep(3000); porSeg = Math.round((e.encoded.length - n1) / 3 * 10) / 10;
      m.screen(false);
      await sleep(400);
    }
    const cfgC = (e.window._cfgs || []).slice(-1)[0] || {};
    r.compartir_pantalla = { api: okApi, pantalla: cfgS.width + 'x' + cfgS.height, imagenes_por_s_quieta: porSeg, camara_apagada: camApagada, primera_completa: primeraCompleta,
      vuelve_camara: cfgC.width + 'x' + cfgC.height, camara_encendida: !!(vt() && vt().enabled !== false) };
    m.stop();
  }
  const c1 = r.colgar_mientras_abre_el_micro, v = r.video_sin_camara, p6 = r.camara_ocupada_un_momento, p7 = r.camara_ocupada_5s;
  // --- P1·F1c: captura con AudioWorklet (cuantos de 128 → lotes de 960) y respaldo ScriptProcessor de 512 ---
  {
    const e = env({ opus: true, worklet: true });
    const m = mk(e, { codecs: 'opus,ulaw' });
    await m.start().catch(() => ({})); await sleep(50);
    const ctx = e.ctxs[e.ctxs.length - 1], wn = ctx.wnode;
    let recibidos = 0;
    if (wn && wn.port.onmessage) for (let k = 0; k < 15; k++) { wn.port.onmessage({ data: new Float32Array(128).fill(0.1) }); recibidos += 128; } // 1920 = 2 lotes
    const lotes = (e.window._adLog || []).slice();
    m.stop();
    r.f1c_worklet = { usa_worklet: !!wn && wn.name === 'nx-cap', modulo: (ctx.modulos || []).length, sin_script: !ctx.spSizes, lotes, recibidos, puerto_cerrado: !!wn && wn.port.closed, desconectado: !!wn && wn.disc >= 1 };
  }
  {
    const e = env({ opus: true });
    const m = mk(e, { codecs: 'opus,ulaw' });
    await m.start().catch(() => ({})); await sleep(50);
    const ctx = e.ctxs[e.ctxs.length - 1];
    if (ctx.proc && ctx.proc.onaudioprocess) for (let k = 0; k < 4; k++) ctx.proc.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(512).fill(0.1) } }); // 2048 = 2 lotes + resto
    const lotes = (e.window._adLog || []).slice();
    m.stop();
    // y si el módulo no carga: también cae a 512
    const e2 = env({ opus: true, worklet: true, workletFalla: true });
    const m2 = mk(e2, { codecs: 'opus,ulaw' });
    await m2.start().catch(() => ({})); await sleep(50);
    const c2 = e2.ctxs[e2.ctxs.length - 1]; m2.stop();
    r.f1c_respaldo_512 = { tamanos: ctx.spSizes || [], lotes, falla_modulo_tamanos: c2.spSizes || [] };
  }
  // P1·F1c r2: processorerror → respaldo 512 en la misma llamada; colgar antes del módulo; revoke una sola vez; rampa íntegra
  {
    const e = env({ opus: true, worklet: true });
    const m = mk(e, { codecs: 'opus,ulaw' });
    await m.start().catch(() => ({})); await sleep(50);
    const ctx = e.ctxs[e.ctxs.length - 1], wn = ctx.wnode;
    if (wn && wn.onprocessorerror) wn.onprocessorerror({}); // el worklet muere en plena llamada
    await sleep(10);
    const sp = ctx.proc;
    const antes = (e.window._adLog || []).length;
    if (sp && sp.onaudioprocess) for (let k = 0; k < 2; k++) sp.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(512).fill(0.1) } }); // 1024 → 1 lote
    const tras = (e.window._adLog || []).length - antes;
    m.stop();
    r.f1c_processorerror = { tenia_manejador: !!wn && typeof wn.onprocessorerror === 'function', tamanos: ctx.spSizes || [], lotes_tras: tras, nodo_muerto_desconectado: !!wn && wn.disc >= 1, puerto_cerrado: !!wn && wn.port.closed };
  }
  {
    const e = env({ opus: true, worklet: true, workletRetiene: true });
    const m = mk(e, { codecs: 'opus,ulaw' });
    await m.start().catch(() => ({})); await sleep(50);
    const ctx = e.ctxs[e.ctxs.length - 1];
    m.stop();
    if (ctx.soltarModulo) ctx.soltarModulo();
    await sleep(50);
    r.f1c_colgar_antes_modulo = { nodos: ctx.nodosCreados || 0, scripts: (ctx.spSizes || []).length, revocadas: e.window._revocadas || 0 };
  }
  {
    const e = env({ opus: true, worklet: true });
    const m = mk(e, { codecs: 'opus,ulaw' });
    await m.start().catch(() => ({})); await sleep(50); m.stop(); await sleep(20);
    const e2 = env({ opus: true, worklet: true, workletFalla: true });
    const m2 = mk(e2, { codecs: 'opus,ulaw' });
    await m2.start().catch(() => ({})); await sleep(50); m2.stop();
    r.f1c_revoke = { normal: e.window._revocadas || 0, falla: e2.window._revocadas || 0 };
  }
  {
    const rampa = new Float32Array(2560); for (let k = 0; k < rampa.length; k++) rampa[k] = (k + 1) / 4000; // valores todos distintos
    const e = env({ opus: true, worklet: true });
    const m = mk(e, { codecs: 'opus,ulaw' });
    await m.start().catch(() => ({})); await sleep(50);
    const wn = e.ctxs[e.ctxs.length - 1].wnode;
    if (wn && wn.port.onmessage) for (let k = 0; k < 20; k++) wn.port.onmessage({ data: rampa.slice(k * 128, k * 128 + 128) });
    const lotes = (e.window._adData || []).slice(); m.stop();
    const e2 = env({ opus: true });
    const m2 = mk(e2, { codecs: 'opus,ulaw' });
    await m2.start().catch(() => ({})); await sleep(50);
    const sp = e2.ctxs[e2.ctxs.length - 1].proc;
    if (sp && sp.onaudioprocess) for (let k = 0; k < 5; k++) sp.onaudioprocess({ inputBuffer: { getChannelData: () => rampa.slice(k * 512, k * 512 + 512) } });
    const lotes2 = (e2.window._adData || []).slice(); m2.stop();
    const igual = (ls) => { if (ls.length !== 2) return false; for (let b = 0; b < 2; b++) for (let k = 0; k < 960; k++) if (ls[b][k] !== rampa[b * 960 + k]) return false; return true; };
    r.f1c_rampa = { worklet: igual(lotes), script512: igual(lotes2), n: lotes.length, n2: lotes2.length };
  }
  const checks = {
    colgar_mientras_abre_el_micro: c1.micros_abiertos === 0 && c1.audio_abierto === 0 && c1.voz_tras_colgar === 0,
    video_sin_camara: v.empieza && v.micros >= 1 && !v.video && v.estado === 'none',
    girar_y_colgar: r.girar_y_colgar.camaras_encendidas === 0 && r.girar_y_colgar.micros_abiertos === 0,
    girar_dos_veces: r.girar_dos_veces.camaras_a_la_vez <= 1 && r.girar_dos_veces.camaras_tras_colgar === 0,
    rafaga: r.rafaga.suenan >= 1 && r.rafaga.a_la_vez_max === 1,
    camara_ocupada_un_momento: p6.video && p6.imagenes_enviadas > 3 && p6.micros >= 1,
    camara_ocupada_5s: !p7.al_empezar_video && p7.voz_al_empezar >= 1 && p7.video_entra_ms !== null && p7.estados.indexOf('retry') >= 0 && p7.estados[p7.estados.length - 1] === 'on',
    camara_permiso_transitorio: r.camara_permiso_transitorio.video_entra_ms !== null && r.camara_permiso_transitorio.estados.indexOf('retry') >= 0 && r.camara_permiso_transitorio.estados[r.camara_permiso_transitorio.estados.length - 1] === 'on',
    camara_permiso_denegado: r.camara_permiso_denegado.micros >= 1 && r.camara_permiso_denegado.imagenes === 0 && r.camara_permiso_denegado.estado_final === 'none' && r.camara_permiso_denegado.hubo_retry,
    micro_ocupado_un_momento: r.micro_ocupado_un_momento.empieza === 'ok' && r.micro_ocupado_un_momento.micros >= 1 && r.micro_ocupado_un_momento.voz_enviada > 0,
    camara_cortada: r.camara_cortada.vuelve_ms !== null && r.camara_cortada.camaras_vivas === 1,
    camara_cortada_aviso: r.camara_cortada_aviso.vuelve_ms !== null && r.camara_cortada_aviso.camaras_vivas === 1,
    camara_sin_imagenes: r.camara_sin_imagenes.imagenes_ms !== null && r.camara_sin_imagenes.camaras_vivas === 1,
    audio_en_pausa: r.audio_en_pausa.reanudado_ms !== null,
    codificador_falla: r.codificador_falla.sigue_ms !== null,
    decodificador_falla: r.decodificador_falla.imagenes_tras_el_fallo > 0 && r.decodificador_falla.pide_imagen_completa > 0,
    sin_imagen_completa: r.sin_imagen_completa.pide_imagen_completa > 0,
    pedir_imagen_completa: r.pedir_imagen_completa.siguiente_completa,
    opus_falla: r.opus_falla.codec === 'opus' && r.opus_falla.voz_antes > 0 && r.opus_falla.voz_despues > 5 && r.opus_falla.codificadores >= 2,
    opus_recibir_falla: r.opus_recibir_falla.suenan_tras_el_fallo >= 4 && r.opus_recibir_falla.decodificadores >= 2,
    codificador_siempre_falla: r.codificador_siempre_falla.empieza && r.codificador_siempre_falla.codificadores_en_3s <= 4 && r.codificador_siempre_falla.avisos <= 5 && r.codificador_siempre_falla.micros >= 1,
    decodificador_parado: r.decodificador_parado.pide_completa_ms !== null && r.decodificador_parado.pide_completa_ms < 4500 && r.decodificador_parado.decodificadores >= 2 && r.decodificador_parado.se_ve && r.decodificador_parado.en_vivo === true,
    girar_telefono: r.girar_telefono.vertical === '360x480' && r.girar_telefono.apaisada === '480x360' && r.girar_telefono.siguiente_completa,
    eco_en_llamada: r.eco_en_llamada.eco_baja_dB >= 9 && r.eco_en_llamada.voz_propia_dB >= -6,
    compartir_pantalla: r.compartir_pantalla.api && r.compartir_pantalla.pantalla === '444x960' && r.compartir_pantalla.imagenes_por_s_quieta !== null && r.compartir_pantalla.imagenes_por_s_quieta >= 0.6 && r.compartir_pantalla.imagenes_por_s_quieta <= 1.7 && r.compartir_pantalla.camara_apagada && r.compartir_pantalla.primera_completa && r.compartir_pantalla.vuelve_camara === '360x480' && r.compartir_pantalla.camara_encendida,
    f1a_paquete_40ms: r.f1a_paquete_40ms.primero === 1 && r.f1a_paquete_40ms.max_tramas <= 2 && r.f1a_paquete_40ms.paquetes >= 5,
    f1a_red: r.f1a_red.codec3 && r.f1a_red.seguidos && r.f1a_red.paquetes >= 5 && r.f1a_red.igual,
    f1a_sin_opus2: r.f1a_sin_opus2.todos_codec1 && r.f1a_sin_opus2.set_peer,
    f1b_colchon_adaptativo: r.f1b_colchon_adaptativo.parejo_pre !== null && r.f1b_colchon_adaptativo.parejo_pre >= 0.039 && r.f1b_colchon_adaptativo.parejo_pre <= 0.081 && r.f1b_colchon_adaptativo.irreg_pre >= 0.079 && r.f1b_colchon_adaptativo.irreg_pre <= 0.201 && r.f1b_colchon_adaptativo.irreg_ms > r.f1b_colchon_adaptativo.parejo_ms,
    f1b_plc: r.f1b_plc.dos.plc === 1 && r.f1b_plc.dos.medio === 1 && r.f1b_plc.uno.plc === 0 && r.f1b_plc.uno.medio === 0,
    f1b_recorte_solo_silencio: r.f1b_recorte_solo_silencio.silencio_agendado === 0 && r.f1b_recorte_solo_silencio.recortes === 2 && r.f1b_recorte_solo_silencio.voz_agendada === 2 && r.f1b_recorte_solo_silencio.recortes_final === 2,
    f1b_desorden: r.f1b_desorden.plc_orden === 0 && r.f1b_desorden.tarde_orden === 0 && r.f1b_desorden.plc_final === 1 && r.f1b_desorden.tarde_final >= 1,
    f1b_keepalive: r.f1b_keepalive.j1 <= r.f1b_keepalive.j0 + 5,
    f1b_plc_fresco: r.f1b_plc_fresco.plc === 0,
    f1b_recorte_forzado: r.f1b_recorte_forzado.tirados >= 1 && r.f1b_recorte_forzado.max_adelanto > 0.41 && r.f1b_recorte_forzado.max_adelanto <= 0.61,
    f1c_worklet: r.f1c_worklet.usa_worklet && r.f1c_worklet.modulo === 1 && r.f1c_worklet.sin_script && r.f1c_worklet.lotes.length === 2 && r.f1c_worklet.lotes.every((n) => n === 960) && r.f1c_worklet.puerto_cerrado && r.f1c_worklet.desconectado,
    f1c_respaldo_512: r.f1c_respaldo_512.tamanos.length === 1 && r.f1c_respaldo_512.tamanos[0] === 512 && r.f1c_respaldo_512.lotes.length === 2 && r.f1c_respaldo_512.lotes.every((n) => n === 960) && r.f1c_respaldo_512.falla_modulo_tamanos[0] === 512,
    f1c_processorerror: r.f1c_processorerror.tenia_manejador && r.f1c_processorerror.tamanos.length === 1 && r.f1c_processorerror.tamanos[0] === 512 && r.f1c_processorerror.lotes_tras === 1 && r.f1c_processorerror.nodo_muerto_desconectado && r.f1c_processorerror.puerto_cerrado,
    f1c_colgar_antes_modulo: r.f1c_colgar_antes_modulo.nodos === 0 && r.f1c_colgar_antes_modulo.scripts === 0 && r.f1c_colgar_antes_modulo.revocadas === 1,
    f1c_revoke_una_vez: r.f1c_revoke.normal === 1 && r.f1c_revoke.falla === 1,
    f1c_rampa: r.f1c_rampa.worklet && r.f1c_rampa.script512,
    sin_micro: r.sin_micro.empieza && r.sin_micro.mic === false && r.sin_micro.estado === 'none' && r.sin_micro.sigo_aqui >= 2 && r.sin_micro.hueco_max_ms !== null && r.sin_micro.hueco_max_ms < 3500,
  };
  r.fallan = Object.keys(checks).filter((k) => !checks[k]);
  r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('CALLMEDIA ' + JSON.stringify(r));
  process.exit(r.fallan.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
