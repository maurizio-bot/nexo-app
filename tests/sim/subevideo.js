// F-256 (dueño 28-12, por escrito: videollamada fluida y de buena calidad sin gastar de más, también en teléfonos baratos). Dos teléfonos con calls.js y
// call_media.js de verdad (oferta, respuesta, cifrado y paquetes), codificador y decodificador que tardan lo que se les diga, y RELOJ FALSO.
//  E1 sobra todo: empieza sin gastar más que antes y llega a 640 y 24 por segundo, y ahí se queda · E2 un teléfono justo para comprimir: baja el tamaño,
//  no la fluidez, y no va y viene · E3 comprime bien pero el OTRO no alcanza a abrirlo: el otro lo dice y quien manda baja · E4 calor: baja y vuelve
//  E5 batería baja: no sube; al cargar, sí · E6 me ven en miniatura: no sube · E7 la conexión se llena: baja · E8 por Tor: como siempre (480 a 15)
// Uso: node subevideo.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { webcrypto } = require('crypto');
const olog = console.log, PANTALLA = false; // sin chip, como sale en la app
// ── Reloj falso ──
let ahora = 1_700_000_000_000, nT = 1; const cola = new Map();
Date.now = () => ahora;
const rSet = global.setImmediate;
const pon = (fn, ms, cada) => { const id = nT++; cola.set(id, { fn, a: ahora + Math.max(1, ms || 0), cada }); return id; };
let faltan = 0; // operaciones de cifrado en curso (van por hilos): se esperan todas
const cuenta = (f) => (...a) => { faltan++; const p = f(...a); const fin = () => { faltan--; }; p.then(fin, fin); return p; };
const quieto = async () => { let n = 0; while (n < 3) { await new Promise((r) => rSet(r)); n = faltan ? 0 : n + 1; } };
const PASO = 1000 / 15;
async function pasa(ms) { // avanza el reloj por saltos hasta el siguiente temporizador
  const fin = ahora + ms;
  for (;;) {
    let id = 0, t = null; cola.forEach((x, k) => { if (x.a <= fin && (!t || x.a < t.a)) { t = x; id = k; } });
    if (!t) break;
    ahora = Math.max(ahora, t.a);
    if (t.cada) t.a = ahora + t.cada; else cola.delete(id);
    t.fn(); await quieto();
  }
  ahora = fin;
}
// ── Navegador falso ──
const S = { chipEnc: true, chipDec: true, cam: [480, 640], fallaEn: 0, calla: false, abreMal: false, ua: { 1: -700000, 0: -900000 }, termico: 0, nivel: 60, carga: false, enc: 4, dec: 3, lat: 5, girada: false };
let encs = [], decs = [], pedidos = 0;
class Pista { constructor(k) { this.kind = k; this.readyState = 'live'; this.enabled = true; this.muted = false; } stop() { this.readyState = 'ended'; } addEventListener() {} getSettings() { return {}; } }
class Flujo { constructor(t) { this.t = (t || []).slice(); } getTracks() { return this.t.slice(); } getAudioTracks() { return this.t.filter((x) => x.kind === 'audio'); } getVideoTracks() { return this.t.filter((x) => x.kind === 'video'); } removeTrack(x) { this.t = this.t.filter((y) => y !== x); } addTrack(x) { this.t.push(x); } }
const el = (tag) => tag === 'canvas' ? { width: 0, height: 0, isConnected: true, getBoundingClientRect: () => ({ width: 400, height: 500 }), getContext: () => ({ drawImage() {} }) }
  : { setAttribute() {}, play: () => Promise.resolve(), readyState: 4, get videoWidth() { return S.cam[0]; }, get videoHeight() { return S.cam[1]; } };
const h264 = (c) => /^avc1\./.test(c.codec);
class VEnc {
  constructor(i) { this.i = i; this.state = 'unconfigured'; this.encodeQueueSize = 0; this.n = 0; encs.push(this); }
  configure(c) { this.c = c; this.state = 'configured'; }
  encode(f, op) { // tarda lo que diga S.enc (ms por imagen de 360x480), una detrás de otra
    this.n++; this.encodeQueueSize++; const w = this.c.width, a = this.c.height, t = Math.max(ahora, this.libre || 0) + S.enc * w * a / 172800; this.libre = t;
    pon(() => { this.encodeQueueSize--; if (this.state === 'configured') this.i.output({ type: op.keyFrame ? 'key' : 'delta', byteLength: 1000, copyTo(b) { b.fill(8); b[1] = w / 4; b[2] = a / 4; } }); }, t - ahora);
  }
  close() { this.state = 'closed'; }
  static isConfigSupported(c) { pedidos++; return Promise.resolve({ supported: !h264(c) || (S.chipEnc && c.hardwareAcceleration === 'prefer-hardware' && c.avc.format === 'annexb') }); }
}
class VDec {
  constructor(i) { this.i = i; this.state = 'unconfigured'; this.ok = 0; this.mal = 0; decs.push(this); }
  configure(c) { this.c = c; this.state = 'configured'; this.primera = true; }
  decode(ch) {
    if (this.primera && ch.type !== 'key') throw new Error('falta completa'); this.primera = false;
    const w = ch.data[1] * 4, a = ch.data[2] * 4, t = Math.max(ahora, this.libre || 0) + S.dec * w * a / 172800; this.libre = t; this.decodeQueueSize = (this.decodeQueueSize || 0) + 1;
    pon(() => { this.decodeQueueSize--; this.ok++; if (this.state === 'configured') this.i.output({ displayWidth: w, displayHeight: a, close() {} }); }, t - ahora);
  }
  close() { this.state = 'closed'; }
  static isConfigSupported(c) { return Promise.resolve({ supported: !h264(c) || S.chipDec }); }
}
const poner = (k, v) => Object.defineProperty(global, k, { value: v, configurable: true, writable: true });
global.window = global; const oye = {}; const marcas = new Set(), pant = { isConnected: true, classList: { contains: (c) => marcas.has(c) } }, avisa = (n) => (oye[n] || []).slice().forEach((f) => f({ type: n }));
const pon1 = (n, f) => { (oye[n] = oye[n] || []).push(f); }, quita1 = (n, f) => { oye[n] = (oye[n] || []).filter((x) => x !== f); };
poner('document', { visibilityState: 'visible', createElement: el, getElementById: (i) => (i === 'nexo-call-screen' ? pant : null), documentElement: { classList: { contains: (c) => marcas.has(c) } }, addEventListener: pon1, removeEventListener: quita1 });
poner('navigator', { mediaDevices: { getUserMedia: (c) => Promise.resolve(new Flujo([].concat(c.audio ? [new Pista('audio')] : [], c.video ? [new Pista('video')] : []))) } });
global.addEventListener = pon1; global.removeEventListener = quita1; global.dispatchEvent = () => true;
poner('CustomEvent', class { constructor(t, i) { this.type = t; this.detail = i && i.detail; } }); global.MediaStream = Flujo;
global.VideoEncoder = VEnc; global.VideoDecoder = VDec; global.VideoFrame = class { close() {} }; global.EncodedVideoChunk = class { constructor(i) { Object.assign(this, i); } };
global.Image = class { set src(v) { this.naturalWidth = 1080; this.naturalHeight = 2340; pon(() => this.onload(), 1); } };
const sub = {}; ['encrypt', 'decrypt', 'importKey', 'digest'].forEach((k) => { sub[k] = cuenta(webcrypto.subtle[k].bind(webcrypto.subtle)); });
poner('crypto', { subtle: sub, getRandomValues: (a) => webcrypto.getRandomValues(a) });
const mem = {}; poner('localStorage', { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } });
let lecturas = [];
const ultFmt = () => { const e = encs.filter((x) => x.state === 'configured').pop(); return e && h264(e.c) ? 1 : 0; };
global.Capacitor = { Plugins: { NexoBLE: { getPowerStatus: (o) => { if (o && o.corriente) { lecturas.push(ahora); return Promise.resolve({ charging: false, ua: S.ua[ultFmt()], temp: 30 + lecturas.length / 100 }); } return Promise.resolve({ level: S.nivel, charging: S.carga, temp: S.temp, thermal: S.termico }); } } } };
// La pantalla del teléfono: 120 Hz y, si la app se lo pide y la acepta, 60 (gasta menos)
const P = { hz: 120, pide: [], no: '', sorda: false };
if (PANTALLA) { const b = global.Capacitor.Plugins.NexoBLE;
  b.callHz = (o) => { P.pide.push([ahora, o.hz]); if (o.hz && P.no) return Promise.resolve({ ok: false, por: P.no }); P.hz = o.hz && !P.sorda ? 60 : 120; return Promise.resolve({ ok: true }); };
  b.getPowerStatus = (o) => { if (o && o.corriente) { lecturas.push(ahora); return Promise.resolve({ charging: false, ua: P.hz === 60 ? -700000 : -900000, temp: 30, hz: P.hz }); } return Promise.resolve({ level: 60, charging: false, temp: 30, thermal: 0 }); }; }
let reg = []; ['log', 'warn'].forEach((k) => { console[k] = (...a) => { reg.push([ahora, a.join(' ')]); }; });
global.setTimeout = (f, ms) => pon(f, ms); global.setInterval = (f, ms) => pon(f, ms, Math.max(1, ms)); global.clearTimeout = global.clearInterval = (id) => { cola.delete(id); };

(async () => {
  const r = { prueba: 'subevideo' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + ' ' + JSON.stringify(info === undefined ? null : info).slice(0, 400)); };
  const M = await importSrc('ui/call_media.js'), { createCalls } = await importSrc('ui/calls.js');
  // Dos teléfonos por el mismo Wi-Fi (o por el enlace que diga cfg.link). cfg.viejo: B anuncia lo de la versión anterior
  async function llama(cfg) {
    cfg = cfg || {};
    const T = {}, link = cfg.link || 'lan';
    const mk = (yo, otro) => {
      const t = T[yo] = { v: [], c: [], fin: null };
      const ble = { localNexoId: yo, _quietOut: new Set(), _callOut: new Set(), _bleReadyFor: () => null,
        lan: { quality: () => ({ up: link === 'lan' }), canReach: () => link === 'lan' }, net: { bothWifi: () => S.wifi, canReach: () => link === 'net', mailboxOk: () => false, via: () => 'tor', tor: { ready: true }, peers: new Map(), ensureTor() {} },
        sendChatMessage(to, s) { pon(() => { const o = JSON.parse(s); T[otro].calls.onSignal(yo, o.call || o, 'm' + nT); }, 5); return Promise.resolve(); },
        _sendMessageNative(l, tx) { const p = JSON.parse(tx); pon(() => T[otro].calls.onFrame(p, l), S.lat); return Promise.resolve(); } };
      const mf = (o) => { if (cfg.viejo && yo === 'nxb0000002') o = Object.assign({}, o, { chip: null }); /* la anterior no sabe mandarlo */ const ov = o.onVideoPacket; const m = M.createCallMedia(Object.assign({}, o, { onVideoPacket: (b) => { t.v.push([ahora, b[2] * 4, b[3] * 4]); ov(b); } })); t.media = m; return m; };
      mf.codecs = () => cfg.viejo && yo === 'nxb0000002' ? 'opus2,opus,ulaw' : M.callCodecs();
      t.calls = createCalls(ble, mf); return t;
    };
    encs = []; decs = []; reg = []; lecturas = [];
    const A = mk('nxa0000001', 'nxb0000002'), B = mk('nxb0000002', 'nxa0000001');
    A.calls.start('nxb0000002', true).catch((e) => reg.push([ahora, 'ERR ' + e.message])); await quieto(); await pasa(300); B.calls.accept(); for (let i = 0; i < 50 && !(A.calls.call && A.calls.call.state === 'active'); i++) await pasa(100);
    return { A, B, activos: () => !!(A.calls.call && B.calls.call && A.calls.call.state === 'active' && B.calls.call.state === 'active'),
      cuelga: async () => { A.calls.hangup ? A.calls.hangup() : A.calls._finish('ended', true); await pasa(3000); } };
  }
  const dice = (re) => reg.filter((l) => re.test(l[1])).map((l) => l[1]);
  const lado = (x) => Math.max(x[1], x[2]);
  /** Lo que salió de t en ese rato: [lado más frecuente, imágenes/s] */
  const sale = (t, ms) => { const d = t.v.filter((x) => x[0] >= ahora - ms), n = {}; d.forEach((x) => { n[lado(x)] = (n[lado(x)] || 0) + 1; }); return [+(Object.keys(n).sort((a, b) => n[b] - n[a])[0] || 0), Math.round(d.length * 1000 / ms)]; };
  /** Cuántas veces cambió de tamaño */
  const cambios = (t, d) => { let c = 0, u = 0; t.v.filter((x) => x[0] >= d).forEach((x) => { if (u && u !== lado(x)) c++; u = lado(x); }); return c; };
  const nuevo = (o) => { Object.assign(S, { cam: [480, 640], temp: 30, wifi: true, termico: 0, nivel: 60, carga: false, enc: 4, dec: 3, lat: 5 }, o || {}); };
  const casos = {
    E1: async () => {
      const L = await llama(); await pasa(3000); const c0 = encs.filter((e) => e.c).map((e) => e.c.width * e.c.height * e.c.framerate), p = sale(L.A, 2000); await pasa(60000); const a = sale(L.A, 5000), b = sale(L.B, 5000), t1 = ahora; await pasa(120000);
      const br = Math.max(...encs.filter((e) => e.c).map((e) => e.c.bitrate));
      ok('E1a_empieza_como_antes', p[0] > 0 && Math.max(...c0) <= 360 * 480 * 15 * 1.05, [p, Math.max(...c0)]);
      ok('E1b_llega_a_640_y_24', a[0] === 640 && a[1] >= 23 && b[0] === 640 && b[1] >= 23, [a, b]); ok('E1c_ahi_se_queda', cambios(L.A, t1) === 0 && L.activos(), cambios(L.A, t1)); ok('E1d_tope_800', br <= 800000, br); await L.cuelga();
    },
    E2: async () => {
      nuevo({ enc: 26 }); const L = await llama(); await pasa(40000); const t1 = ahora; await pasa(560000); const a = sale(L.A, 20000), n = cambios(L.A, t1);
      ok('E2a_baja_el_tamano_no_la_fluidez', a[0] <= 480 && a[0] >= 240 && a[1] >= 22, a); ok('E2b_sin_ir_y_venir', n <= 6, n); await L.cuelga();
    },
    E3: async () => {
      nuevo({ dec: 26 }); const L = await llama(); await pasa(120000); const a = sale(L.A, 10000), v = decs.filter((d) => d.state === 'configured').map((d) => d.decodeQueueSize || 0);
      ok('E3a_el_otro_no_alcanza', a[0] <= 480 && a[0] >= 240 && a[1] >= 22, a); ok('E3b_el_otro_va_al_dia', v.length > 0 && v.every((x) => x <= 3), v); await pasa(300000); ok('E3c_sin_ir_y_venir', cambios(L.A, ahora - 300000) <= 6, cambios(L.A, ahora - 300000));
      nuevo(); S.dec = 60; await pasa(30000); const b = sale(L.A, 5000); ok('E3d_si_empeora_baja_mas', b[0] === 240 || b[0] < a[0], b); await L.cuelga();
    },
    E4: async () => {
      nuevo(); const L = await llama(); await pasa(60000); const a = sale(L.A, 5000); S.termico = 2; await pasa(17000); const b = sale(L.A, 1000); S.termico = 3; await pasa(17000); const c = sale(L.A, 2000); S.termico = 0; await pasa(180000); const d = sale(L.A, 5000);
      ok('E4_calor', a[0] === 640 && b[0] === 240 && b[1] >= 20 && c[0] === 240 && c[1] <= 13 && d[0] === 640, [a, b, c, d]); await L.cuelga();
    },
    // Dueño 28-12: «que no caliente de más el teléfono ni drene la batería»: se cuida por la temperatura, antes de que Android avise; y nítida, solo sin gastar datos móviles
    EC: async () => {
      nuevo(); const L = await llama(); await pasa(60000); const f = []; for (const t of [30, 37.5, 39.5, 42.5, 41.5, 38.5, 35]) { S.temp = t; await pasa(t === 38.5 || t === 35 ? 300000 : 17000); f.push(sale(L.A, 1000)[0]); }
      ok('EC_temperatura', f.join() === '640,480,360,240,240,360,640', f); await L.cuelga();
    },
    ED: async () => {
      nuevo({ wifi: false }); const L = await llama(); [L.A, L.B].forEach((t, i) => { const o = i ? L.A : L.B, l = 'p2p:' + (i ? 'nxa0000001' : 'nxb0000002'); t.calls._link = () => l; Object.assign(t.calls.p2p, { ready: () => true, bin: () => false, send: (nx, x) => { pon(() => o.calls.onFrame(JSON.parse(x), 'p2p:de'), S.lat); return true; } }); }); await pasa(120000); const a = sale(L.A, 5000); S.wifi = true; await pasa(120000); const b = sale(L.A, 5000); S.wifi = false; await pasa(5000); const c = sale(L.A, 1000);
      ok('ED_con_datos_mediana', a[0] === 480 && a[1] >= 23 && b[0] === 640 && c[0] === 480, [a, b, c]); await L.cuelga();
    },
    E5: async () => {
      nuevo({ nivel: 15 }); const L = await llama(); await pasa(90000); const a = sale(L.A, 5000); S.carga = true; await pasa(90000); const b = sale(L.A, 5000);
      ok('E5_bateria_baja', a[0] === 360 && a[1] >= 23 && b[0] === 640, [a, b]); await L.cuelga();
    },
    E6: async () => {
      nuevo(); const L = await llama(); L.A.media.achica(true); await pasa(90000); const a = sale(L.A, 5000); L.A.media.achica(false); await pasa(60000); const b = sale(L.A, 5000);
      ok('E6_miniatura', a[0] <= 256 && a[1] <= 15 && b[0] === 640, [a, b]); await L.cuelga();
    },
    E7: async () => {
      nuevo(); const L = await llama({ viejo: true }); /* B anuncia opus2: con eso A mide la ida y vuelta */ await pasa(60000); const a = sale(L.A, 5000); S.lat = 400; await pasa(40000); const b = sale(L.A, 5000);
      ok('E7_conexion_llena', a[0] === 640 && b[0] <= 360 && b[0] > 0 && L.activos(), [a, b]); await L.cuelga();
    },
    E8: async () => { nuevo(); const L = await llama({ link: 'net' }); await pasa(60000); const a = sale(L.A, 5000); ok('E8_por_tor_como_siempre', a[0] === 480 && a[1] >= 14 && a[1] <= 16, a); await L.cuelga(); }
  };
  for (const k of Object.keys(casos)) { nuevo(); try { await casos[k](); } catch (e) { fallos.push(k + ' EXC ' + (e && e.stack).slice(0, 400)); } }
  if (process.env.DICE) olog(dice(/calidad|lado \d/).slice(-40).join('\n'));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; olog('SUBEVIDEO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
