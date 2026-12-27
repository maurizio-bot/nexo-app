// F-210 (dueño 26-12: «SÍ» a que la videollamada use el chip de vídeo y a medir si gasta menos): dos teléfonos con calls.js, call_media.js y
// call_chip.js de verdad (oferta, respuesta, cifrado y paquetes), WebCodecs falso que apunta qué formato se le pide, y RELOJ FALSO (sin esperas ni azar).
//  C1 el otro con la versión anterior (no dice h264): los dos en VP8 (360x480, bytes 0/1) y sin «por chip»
//  C2 los dos nuevos: H.264 annexb por hardware, 384x512, mismos kb/s que en VP8; a los 2 min los dos a VP8 y a los 4 otra vez al chip; se abre lo que llega
//  C3 medidas múltiplos de 16 y sin deformar: girado, en miniatura y con calor · C4 pantalla compartida: VP8
//  C5 el chip da error al comprimir, C6 se calla 2 s, C7 falla al abrir en el otro: VP8 los dos en la misma llamada, sin cortar, apuntado
//  C8 internet no directo: VP8 · C9 este teléfono no comprime por chip: no lo anuncia · C10 línea «Vídeo por formato» con la corriente de cada uno
//  C11 registro: una tanda por minuto; si algo cambia, al momento; el estado 'c' sigue cada 5 s
// Uso: node chipvideo.js [dir_build]
// Con «pantalla» (node chipvideo.js <dir_build> pantalla): el chip apagado (como sale en la app) y los turnos de 2 min comparan la pantalla normal con
// la de 60 Hz, solo con la videollamada a la vista:
//  P1 sin chip: no se anuncia y todo VP8 · P2 normal, 60 Hz a los 2 min y normal a los 4 · P3 minimizada, en la ventanita, detrás o sin cámara: se
//  suelta al momento, no se mide, y vuelve · P4 al colgar se suelta · P5 la línea · P6 el teléfono no la acepta: se pide una vez y se dice
//  P7 la acepta pero sigue a 120: no se cuenta y se dice · P8 sin la función en el nativo: nada
'use strict';
const { importSrc } = require('./srcmod');
const { webcrypto } = require('crypto');
const olog = console.log, PANTALLA = process.argv.includes('pantalla'); if (!PANTALLA) global.NEXO_CHIP = true; // el chip va apagado en la app: aquí se sigue probando entero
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
const S = { chipEnc: true, chipDec: true, cam: [480, 640], fallaEn: 0, calla: false, abreMal: false, ua: { 1: -700000, 0: -900000 }, termico: 0 };
let encs = [], decs = [], pedidos = 0;
class Pista { constructor(k) { this.kind = k; this.readyState = 'live'; this.enabled = true; this.muted = false; } stop() { this.readyState = 'ended'; } addEventListener() {} getSettings() { return {}; } }
class Flujo { constructor(t) { this.t = (t || []).slice(); } getTracks() { return this.t.slice(); } getAudioTracks() { return this.t.filter((x) => x.kind === 'audio'); } getVideoTracks() { return this.t.filter((x) => x.kind === 'video'); } removeTrack(x) { this.t = this.t.filter((y) => y !== x); } addTrack(x) { this.t.push(x); } }
const el = (tag) => tag === 'canvas' ? { width: 0, height: 0, isConnected: true, getBoundingClientRect: () => ({ width: 400, height: 500 }), getContext: () => ({ drawImage() {} }) }
  : { setAttribute() {}, play: () => Promise.resolve(), readyState: 4, get videoWidth() { return S.cam[0]; }, get videoHeight() { return S.cam[1]; } };
const h264 = (c) => /^avc1\./.test(c.codec);
class VEnc {
  constructor(i) { this.i = i; this.state = 'unconfigured'; this.encodeQueueSize = 0; this.n = 0; encs.push(this); }
  configure(c) { this.c = c; this.state = 'configured'; }
  encode(f, op) {
    this.n++;
    if (h264(this.c) && S.fallaEn && this.n >= S.fallaEn) { this.state = 'closed'; this.i.error(new Error('Encoding error')); return; }
    if (h264(this.c) && S.calla) { this.encodeQueueSize++; return; }
    const cod = h264(this.c) ? 9 : 8; this.i.output({ type: op.keyFrame ? 'key' : 'delta', byteLength: 1000, copyTo(b) { b.fill(cod); } });
  }
  close() { this.state = 'closed'; }
  static isConfigSupported(c) { pedidos++; return Promise.resolve({ supported: !h264(c) || (S.chipEnc && c.hardwareAcceleration === 'prefer-hardware' && c.avc.format === 'annexb') }); }
}
class VDec {
  constructor(i) { this.i = i; this.state = 'unconfigured'; this.ok = 0; this.mal = 0; decs.push(this); }
  configure(c) { this.c = c; this.state = 'configured'; this.primera = true; }
  decode(ch) {
    if (this.primera && ch.type !== 'key') throw new Error('falta completa'); this.primera = false;
    if (ch.data[0] !== (h264(this.c) ? 9 : 8)) { this.mal++; return; } // otro formato: basura
    if (h264(this.c) && S.abreMal) return;
    this.ok++; this.i.output({ displayWidth: 384, displayHeight: 512, close() {} });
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
global.Capacitor = { Plugins: { NexoBLE: { getPowerStatus: (o) => { if (o && o.corriente) { lecturas.push(ahora); return Promise.resolve({ charging: false, ua: S.ua[ultFmt()], temp: 30 + lecturas.length / 100 }); } return Promise.resolve({ level: 60, charging: false, temp: 30, thermal: S.termico }); } } } };
// La pantalla del teléfono: 120 Hz y, si la app se lo pide y la acepta, 60 (gasta menos)
const P = { hz: 120, pide: [], no: '', sorda: false };
if (PANTALLA) { const b = global.Capacitor.Plugins.NexoBLE;
  b.callHz = (o) => { P.pide.push([ahora, o.hz]); if (o.hz && P.no) return Promise.resolve({ ok: false, por: P.no }); P.hz = o.hz && !P.sorda ? 60 : 120; return Promise.resolve({ ok: true }); };
  b.getPowerStatus = (o) => { if (o && o.corriente) { lecturas.push(ahora); return Promise.resolve({ charging: false, ua: P.hz === 60 ? -700000 : -900000, temp: 30, hz: P.hz }); } return Promise.resolve({ level: 60, charging: false, temp: 30, thermal: 0 }); }; }
let reg = []; ['log', 'warn'].forEach((k) => { console[k] = (...a) => { reg.push([ahora, a.join(' ')]); }; });
global.setTimeout = (f, ms) => pon(f, ms); global.setInterval = (f, ms) => pon(f, ms, Math.max(1, ms)); global.clearTimeout = global.clearInterval = (id) => { cola.delete(id); };

(async () => {
  const r = { prueba: 'chipvideo' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + ' ' + JSON.stringify(info === undefined ? null : info).slice(0, 400)); };
  const M = await importSrc('ui/call_media.js'), { createCalls } = await importSrc('ui/calls.js');
  // Dos teléfonos por el mismo Wi-Fi (o por el enlace que diga cfg.link). cfg.viejo: B anuncia lo de la versión anterior
  async function llama(cfg) {
    cfg = cfg || {};
    const T = {}, link = cfg.link || 'lan';
    const mk = (yo, otro) => {
      const t = T[yo] = { v: [], c: [], fin: null };
      const ble = { localNexoId: yo, _quietOut: new Set(), _callOut: new Set(), _bleReadyFor: () => null,
        lan: { quality: () => ({ up: link === 'lan' }), canReach: () => link === 'lan' }, net: { canReach: () => link === 'net', mailboxOk: () => false, via: () => 'tor', tor: { ready: true }, peers: new Map(), ensureTor() {} },
        sendChatMessage(to, s) { pon(() => { const o = JSON.parse(s); T[otro].calls.onSignal(yo, o.call || o, 'm' + nT); }, 5); return Promise.resolve(); },
        _sendMessageNative(l, tx) { const p = JSON.parse(tx); pon(() => T[otro].calls.onFrame(p, l), 5); return Promise.resolve(); } };
      const mf = (o) => { if (cfg.viejo && yo === 'nxb0000002') o = Object.assign({}, o, { chip: null }); /* la anterior no sabe mandarlo */ const ov = o.onVideoPacket; const m = M.createCallMedia(Object.assign({}, o, { onVideoPacket: (b) => { t.v.push([ahora, b[0], b[1]]); ov(b); } })); t.media = m; return m; };
      mf.codecs = () => cfg.viejo && yo === 'nxb0000002' ? 'opus2,opus,ulaw' : M.callCodecs();
      t.calls = createCalls(ble, mf); return t;
    };
    encs = []; decs = []; reg = []; lecturas = [];
    const A = mk('nxa0000001', 'nxb0000002'), B = mk('nxb0000002', 'nxa0000001');
    A.calls.start('nxb0000002', true).catch((e) => reg.push([ahora, 'ERR ' + e.message])); await quieto(); await pasa(300); B.calls.accept(); for (let i = 0; i < 50 && !(A.calls.call && A.calls.call.state === 'active'); i++) await pasa(100);
    return { A, B, activos: () => !!(A.calls.call && B.calls.call && A.calls.call.state === 'active' && B.calls.call.state === 'active'),
      cuelga: async () => { A.calls.hangup ? A.calls.hangup() : A.calls._finish('ended', true); await pasa(3000); } };
  }
  const cfg = () => encs.map((e) => e.c).filter(Boolean), chips = () => cfg().filter(h264);
  const bytes = (t, d, h) => [...new Set(t.v.filter((x) => x[0] >= d && x[0] < h).map((x) => x[1]))].sort().join();
  const de16 = (c) => c.width % 16 === 0 && c.height % 16 === 0;
  const dice = (re) => reg.filter((l) => re.test(l[1])).map((l) => l[1]);
  if (PANTALLA) {
    try {
      // las órdenes de los dos teléfonos van a la misma pantalla de mentira: se miran las distintas, en orden
      const ord = (d) => P.pide.filter((x) => x[0] >= d).map((x) => x[1]).filter((x, i, l) => !i || x !== l[i - 1]).join(), nueva = () => { P.pide = []; P.hz = 120; P.no = ''; P.sorda = false; marcas.clear(); document.visibilityState = 'visible'; };
      const linea = () => dice(/Pantalla por turnos/);
      let L = await llama(), t0 = L.A.calls.call.startedAt; await pasa(110000);
      ok('P1_sin_chip', (await M.callCodecs()) === 'ulaw,vcol' && chips().length === 0 && /^(0,)?1$/.test(bytes(L.A, 0, ahora)) && L.A.v.length > 1000, [await M.callCodecs(), chips().length]);
      ok('P2a_empieza_normal', P.pide.length === 0, P.pide);
      await pasa(20000); ok('P2b_a_los_2_min_60', P.pide.length === 2 && ord(0) === '60' && P.pide.every((x) => x[0] - t0 >= 119000 && x[0] - t0 <= 122000) /* el otro empezó a contar hasta medio segundo antes */, P.pide.map((x) => [x[0] - t0, x[1]]));
      // P3: deja de verse de cada manera
      for (const [k, sale, entra] of [['minimizada', () => { marcas.add('nc-minimized'); avisa('nexo:callMin'); }, () => { marcas.clear(); avisa('nexo:callMin'); }],
        ['mini', () => marcas.add('nc-appmini'), () => marcas.clear()], ['ventanita', () => marcas.add('nx-pip'), () => marcas.clear()],
        ['detras', () => { document.visibilityState = 'hidden'; avisa('visibilitychange'); }, () => { document.visibilityState = 'visible'; avisa('visibilitychange'); }],
        ['sin_camara', () => { L.A.media.camera(false); L.B.media.camera(false); }, () => { L.A.media.camera(true); L.B.media.camera(true); }]]) {
        const d = ahora; sale(); await pasa(k === 'sin_camara' ? 5000 : 1100); const fuera = ord(d), nl = lecturas.length; await pasa(4000); const lee = lecturas.length - nl; const e = ahora; entra(); await pasa(1500);
        ok('P3_' + k, fuera === '0' && lee === 0 && ord(e) === '60', [fuera, lee, ord(e)]);
      }
      await pasa(t0 + 235000 - ahora); const d2 = ahora; await pasa(10000); ok('P2c_a_los_4_normal', ord(d2) === '0' && P.hz === 120, ord(d2));
      await pasa(t0 + 400000 - ahora); const d4 = ahora; ok('P4a_colgando_en_60', P.hz === 60, P.hz); await L.cuelga(); await pasa(5000);
      ok('P4b_al_colgar_se_suelta', ord(d4) === '0' && P.hz === 120, ord(d4)); const n4 = P.pide.length; await pasa(300000); ok('P4c_colgada_no_pide', P.pide.length === n4 && (oye['nexo:callMin'] || []).length === 0, [P.pide.length - n4]);
      ok('P5_linea', linea().length === 2 && linea().every((x) => /Pantalla por turnos: 60 Hz 700 mAh\/h en \d+,\d min · normal 900 mAh\/h en \d+,\d min \(a 60 Hz gasta 22,2 % menos/.test(x)) && dice(/Vídeo por formato/).length === 0, linea());
      nueva(); P.no = 'no tiene 60 Hz'; L = await llama(); await pasa(500000); await L.cuelga();
      ok('P6_no_la_acepta', P.pide.length === 2 && linea().length === 2 && linea().every((x) => /no la acepta: no tiene 60 Hz/.test(x)), [P.pide.length, linea()]);
      nueva(); P.sorda = true; L = await llama(); await pasa(300000); await L.cuelga();
      ok('P7_sigue_a_120', linea().length === 2 && linea().every((x) => /60 Hz sin medir/.test(x) && /siguió a 120 Hz/.test(x)), linea());
      nueva(); delete global.Capacitor.Plugins.NexoBLE.callHz; L = await llama(); await pasa(150000); const viva = L.activos(); await L.cuelga();
      ok('P8_sin_la_funcion', viva && P.pide.length === 0 && linea().length === 0 && lecturas.length === 0, [viva, linea(), lecturas.length]);
    } catch (e) { fallos.push('EXC ' + (e && e.stack)); }
    r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; olog('CHIPVIDEO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
  }
  try {
    // C2 primero: los dos nuevos
    let L = await llama(), t0 = L.A.calls.call && L.A.calls.call.startedAt; await pasa(20000);
    const c0 = chips()[chips().length - 1] || {}, v0 = cfg().filter((c) => c.codec === 'vp8' && c.width === 360).pop();
    ok('C2a_dos_nuevos_h264', L.activos() && bytes(L.A, t0 + 5000, t0 + 20000) === '2,3' && bytes(L.B, t0 + 5000, t0 + 20000) === '2,3', [bytes(L.A, t0 + 5000, t0 + 20000), L.activos(), cfg().slice(-2)]);
    ok('C2b_por_hardware_annexb_384x512', c0.width === 384 && c0.height === 512 && c0.hardwareAcceleration === 'prefer-hardware' && !!c0.avc && c0.avc.format === 'annexb' && c0.latencyMode === 'realtime', c0);
    await pasa(120000);
    const v1 = cfg().filter((c) => c.codec === 'vp8').pop();
    ok('C2c_turno_vp8_los_dos', bytes(L.A, t0 + 121000, t0 + 139000) === '0,1' && bytes(L.B, t0 + 121000, t0 + 139000) === '0,1' && v1.width === 360 && v1.height === 480, [bytes(L.A, t0 + 121000, t0 + 139000), v1]);
    ok('C2d_mismos_kbs', !!v1 && c0.bitrate === v1.bitrate && c0.framerate === v1.framerate, [c0.bitrate, v1 && v1.bitrate]);
    await pasa(120000);
    ok('C2e_turno_chip_otra_vez', bytes(L.A, t0 + 241000, t0 + 259000) === '2,3', bytes(L.A, t0 + 241000, t0 + 259000));
    ok('C2f_se_abre_lo_que_llega', decs.length >= 6 && decs.every((d) => d.mal === 0) && decs.reduce((a, d) => a + d.ok, 0) >= L.A.v.length + L.B.v.length - 40, [decs.map((d) => [d.ok, d.mal]), L.A.v.length + L.B.v.length]);
    ok('C2g_se_pregunta_una_vez', pedidos > 0 && encs.length > 0 && (await M.callCodecs()) === 'ulaw,h264,vcol', await M.callCodecs());
    // C11: el registro de esos ~4,3 min en calma, por teléfono
    const tandas = reg.filter((l) => /\[CALL\] \d+ s: voz enviada/.test(l[1])).map((l) => Math.round((l[0] - t0) / 1000)).sort((a, b) => a - b);
    ok('C11a_una_tanda_por_minuto', tandas.length >= 8 && tandas.length <= 12, tandas);
    const nC = L.A.calls.call.cSeq; await pasa(20000);
    ok('C11b_estado_sigue_cada_5s', L.A.calls.call.cSeq - nC >= 3 && L.A.calls.call.cSeq - nC <= 5, L.A.calls.call.cSeq - nC);
    const n1 = dice(/\[CALL\] \d+ s: voz enviada/).length; L.A.calls.call.reconnecting = false; L.B.media.camera(false); await pasa(6000);
    const n2 = dice(/\[CALL\] \d+ s: voz enviada/).length; ok('C11c_si_cambia_al_momento', n2 > n1 && n2 - n1 <= 4, [n1, n2]);
    L.B.media.camera(true); await pasa(1000);
    // C3: girado, miniatura, calor
    S.cam = [640, 480]; await pasa(1000); const g = chips().pop() || {}; ok('C3a_girado', g.width === 512 && g.height === 384, g);
    S.cam = [480, 640]; L.A.media.achica(true); L.B.media.achica(true); await pasa(1000); const m = chips().pop() || {}; ok('C3b_miniatura', de16(m) && m.width === 192 && m.height === 256 && m.bitrate <= 110000, m);
    L.A.media.achica(false); L.B.media.achica(false); await pasa(1000);
    S.termico = 3; await pasa(17000); const k = chips().pop() || {}; ok('C3c_calor', de16(k) && k.width === 192 && k.framerate === 5, k); S.termico = 0;
    ok('C3d_todas_de_16', chips().length > 0 && chips().every(de16), chips().filter((c) => !de16(c)));
    // C4: pantalla compartida
    L.A.media.screen(true); L.A.media.screenFrame('AAAA'); await pasa(3000); const ts = ahora; await pasa(3000);
    ok('C4_pantalla_vp8', bytes(L.A, ts, ahora).replace(/,/g, '').length > 0 && !/[23]/.test(bytes(L.A, ts, ahora)), bytes(L.A, ts, ahora));
    await L.cuelga();
    // C10: la línea
    const li = dice(/Vídeo por formato/);
    ok('C10_linea_con_la_medida', li.length === 2 && li.every((x) => /chip 700 mAh\/h en \d+,\d min · normal 900 mAh\/h en \d+,\d min \(el chip gasta 22,2 % menos/.test(x) && /fallos: ninguno/.test(x) && /H\.264 por chip comprime sí y abre sí/.test(x)), li);
    ok('C10b_lee_cada_10s_como_mucho', lecturas.length > 20 && lecturas.length <= 2 * (320 / 10 + 8), lecturas.length);

    // C1: el otro, versión anterior
    L = await llama({ viejo: true }); t0 = ahora; await pasa(20000);
    ok('C1_version_anterior_vp8', L.activos() && L.A.v.length > 200 && L.B.v.length > 200 && chips().length === 0 && /^(0,)?1$/.test(bytes(L.A, 0, ahora)) && cfg().filter((c) => c.codec === 'vp8').pop().width === 360, [bytes(L.A, 0, ahora), chips().length, L.A.v.length]);
    ok('C1b_no_lee_la_bateria', lecturas.length === 0, lecturas.length); await L.cuelga();

    // C5 / C6 / C7: el chip falla
    const falla = async (k, prepara, texto) => {
      L = await llama(); await pasa(10000); const usaba = /2/.test(bytes(L.A, ahora - 3000, ahora)); prepara(); const tf = ahora; await pasa(6000); const ta = ahora; await pasa(8000);
      const sinHueco = [L.A, L.B].every((t) => { const x = t.v.filter((y) => y[0] >= tf - 1000).map((y) => y[0]); let h = 0; for (let i = 1; i < x.length; i++) h = Math.max(h, x[i] - x[i - 1]); return h < 3500; });
      const ap = dice(/por chip fuera/);
      ok(k, usaba && L.activos() && bytes(L.A, ta, ahora) === '0,1' && bytes(L.B, ta, ahora) === '0,1' && sinHueco && ap.some((x) => texto.test(x)) && decs.filter((d) => d.state === 'configured').every((d) => !h264(d.c) && d.ok > 50), [usaba, L.activos(), bytes(L.A, ta, ahora), bytes(L.B, ta, ahora), sinHueco, ap]);
      S.fallaEn = 0; S.calla = false; S.abreMal = false; await L.cuelga();
      const l2 = dice(/Vídeo por formato/); ok(k + '_linea', l2.length === 2 && l2.every((x) => !/fallos: ninguno/.test(x)), l2);
    };
    await falla('C5_error_al_comprimir', () => { S.fallaEn = 1; }, /al comprimir: Encoding error/);
    await falla('C6_se_calla', () => { S.calla = true; }, /al comprimir: no saca imágenes/);
    await falla('C7_no_abre', () => { S.abreMal = true; }, /al abrir: no saca imágenes/);

    // C8: internet no directo (Tor)
    L = await llama({ link: 'net' }); await pasa(10000);
    ok('C8_no_directo_vp8', L.activos() && L.A.v.length > 100 && chips().length === 0, [L.activos(), L.A.v.length, chips().length]); await L.cuelga();
    // C9: sin chip en este teléfono (arranque nuevo: se vuelve a preguntar)
    S.chipEnc = false; global.VideoEncoder = class extends VEnc { static isConfigSupported(c) { return VEnc.isConfigSupported(c); } };
    const co = await M.callCodecs(); L = await llama(); await pasa(10000);
    ok('C9_sin_chip_no_se_anuncia', co === 'ulaw,vcol' && L.activos() && L.A.v.length > 100 && chips().length === 0, [co, L.A.v.length]); await L.cuelga();
  } catch (e) { fallos.push('EXC ' + (e && e.stack)); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  olog('CHIPVIDEO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
