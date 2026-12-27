// Dueño 13-11: «no me gusta que solo con Tor se habilite el vídeo; debería de ser siempre» → «sí, directo por defecto».
// Videollamada por INTERNET entre A y B (lejos, sin Bluetooth): se abre una conexión DIRECTA entre los dos (WebRTC; aquí un
// RTCPeerConnection falso que une los dos teléfonos del proceso) y la voz y el vídeo van por ella (antes: por relés, sin vídeo).
// Si la red no deja la conexión directa, sigue por los relés sin cortarse; con «Usar Tor siempre» no se intenta.
// Contraprueba 3056: no hay conexión directa (el vídeo no llega por internet sin Tor).
// Uso: node callp2p.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown', 'onWifiDirectReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, wifiDirect: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
// Sin antena: ningún relé contesta (como un teléfono sin datos ni Wi-Fi con salida)
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({}); }, 30); } send() { throw new Error('sin red'); } close() {} }
// RTCPeerConnection falso: los dos teléfonos del proceso se encuentran por un registro común. FAKE.block = la red no deja la
// conexión directa (nunca abre); FAKE.msgs cuenta lo que pasa por el canal directo
const FAKE = { reg: new Map(), block: false, msgs: 0, bin: 0, txt: 0, bytes: 0, pierde: 0, made: 0, candMs: 20 }; // candMs: lo que tarda en dar sus direcciones
function makeRTC() {
  return class FakePC {
    constructor(cfg) { this.turn = ((cfg && cfg.iceServers) || []).some((x) => [].concat(x.urls).some((u) => /^turns?:/.test(u)) && x.username && x.credential); this.id = Math.random().toString(36).slice(2, 10); this.iceGatheringState = 'new'; this.connectionState = 'new'; this.localDescription = null; this.dc = null; FAKE.reg.set(this.id, this); FAKE.made++; }
    createDataChannel() { this.dc = new FakeDC(this); return this.dc; }
    createOffer() { return Promise.resolve({ type: 'offer', sdp: 'v=0 fake-offer ' + this.id }); }
    createAnswer() { return Promise.resolve({ type: 'answer', sdp: 'v=0 fake-answer ' + this.id + ' ' + this.peerId }); }
    setLocalDescription(d) { this.localDescription = d; setTimeout(() => { this.iceGatheringState = 'complete'; if (this.onicegatheringstatechange) this.onicegatheringstatechange(); }, 50);
      // F-76: como el de verdad, va dando sus direcciones (una de la red local y otra de internet)
      setTimeout(() => { ['1 1 udp 2113937151 192.168.1.5 5000 typ host', '2 1 udp 1677729535 189.1.2.3 5000 typ srflx raddr 0.0.0.0 rport 0'].forEach((c) => { if (this.onicecandidate) this.onicecandidate({ candidate: { candidate: 'candidate:' + c, sdpMid: '0', sdpMLineIndex: 0 } }); }); }, FAKE.candMs);
      return Promise.resolve(); }
    setRemoteDescription(d) {
      const m = /fake-(offer|answer) (\w+)/.exec(d.sdp || '');
      if (!m) return Promise.reject(new Error('sdp'));
      this.peerId = m[2];
      const other = FAKE.reg.get(this.peerId);
      if (d.type === 'answer' && (!FAKE.block || (other && (this.turn || other.turn)))) { // F-76b: con servidor de paso abre aunque la red cierre la directa
        if (other && this.dc) {
          const theirs = new FakeDC(other); this.dc.peer = theirs; theirs.peer = this.dc;
          setTimeout(() => { if (other.ondatachannel) other.ondatachannel({ channel: theirs }); setTimeout(() => { this.dc.open(); theirs.open(); }, 50); }, 300);
        }
      }
      return Promise.resolve();
    }
    addIceCandidate() { return Promise.resolve(); }
    close() { this.connectionState = 'closed'; if (this.dc) this.dc.close(); FAKE.reg.delete(this.id); }
  };
}
class FakeDC {
  constructor(pc) { this.pc = pc; this.readyState = 'connecting'; this.bufferedAmount = 0; this.peer = null; }
  open() { if (this.readyState !== 'connecting') return; this.readyState = 'open'; if (this.onopen) this.onopen(); }
  send(s) { if (this.readyState !== 'open') throw new Error('cerrado'); FAKE.msgs++; if (typeof s === 'string') { FAKE.txt++; FAKE.bytes += Buffer.byteLength(s); } else { FAKE.bin++; s = Uint8Array.from(s).buffer; FAKE.bytes += s.byteLength; if (FAKE.pierde > 0 && s.byteLength > 800) { FAKE.pierde--; return; } } const p = this.peer; setTimeout(() => { if (p && p.readyState === 'open' && p.onmessage) p.onmessage({ data: s }); }, 5); }
  close() { if (this.readyState === 'closed') return; this.readyState = 'closed'; if (this.onclose) this.onclose(); if (this.peer) this.peer.close(); }
}
async function boot(name, native) {
  native.listeners = new Map();
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      // internet que se puede quitar y devolver (win.__noNet)
      win.RTCPeerConnection = makeRTC();
      // medios de prueba (como calls2.js): voz cada 100 ms y, en videollamada, una imagen cada 200 ms
      const media = win.__media = { sentV: 0, gotV: 0, played: 0, vistas: [], pedidas: 0, clave: false };
      win.NEXO_callMediaFactory = (o) => {
        let t = null, tv = null;
        return { opts: o, start() { t = setInterval(() => { const p = new Uint8Array(46); p[0] = 1; p[1] = 1; p[3] = 42; p.fill(0x5a, 4); o.onPacket(p); }, 100);
            if (o.video) tv = setInterval(() => { const v = new Uint8Array(900), n = media.sentV++; v[0] = !n || media.clave ? 1 : 0; media.clave = false; v[1] = n >> 8; v[2] = n & 255; o.onVideoPacket(v); }, 200);
            return Promise.resolve({ codec: 'opus', video: !!o.video }); },
          play() { media.played++; }, playVideo(b) { media.gotV++; media.vistas.push(b[1] * 256 + b[2]); }, mute() {}, requestKey() { media.clave = true; media.pedidas++; }, remoteLive() { return true; },
          screen() { return true; }, screenFrame() {}, slidePart() {}, stop() { clearInterval(t); clearInterval(tv); } };
      };
      const Real = win.WebSocket; win.__noNet = true;
      win.WebSocket = function (u) { return win.__noNet ? new NoNetWS(u) : new Real(u); };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
// F-76b: el servicio de avisos da credenciales del servidor de paso (contrato del Worker: push-sender/cloudflare/worker.js, turnpaso.js)
const SK = require('crypto').randomBytes(32).toString('base64url'), PASO = { modo: 'bien', pide: [], fin: [], mal: 0 };
const hmac16 = (m) => require('crypto').createHmac('sha256', Buffer.from(SK, 'base64url')).update(m).digest().subarray(0, 16).toString('base64url');
function pasoFetch(name) {
  return (url, init) => {
    const b = JSON.parse(init.body), res = (status, o) => Promise.resolve({ status, ok: status < 300, json: () => Promise.resolve(o || {}) });
    if (b.turnEnd) { if (b.turnEnd === 's1.' + name && b.m === hmac16('nexo-turn-e1|' + b.ts + '|' + b.u)) PASO.fin.push(b.u); else PASO.mal++; return res(200, { ok: true }); }
    if (!b.turn) return res(200, { ok: true });
    if (b.turn !== 's1.' + name || !Number.isInteger(b.ts) || b.m !== hmac16('nexo-turn-t1|' + b.ts)) { PASO.mal++; return res(403, { error: 'petición no válida' }); }
    const ahora = Math.floor(Date.now() / 1000) + (PASO.modo === 'hora' ? 5000 : 0);
    if (Math.abs(b.ts - ahora) > 600) { PASO.horas = (PASO.horas || 0) + 1; return res(403, { error: 'hora', ahora }); }
    const u = name + PASO.pide.length; PASO.pide.push(u);
    if (PASO.modo === 'tope') return res(429, { error: 'tope de todos' });
    return res(200, { ok: true, ttl: 3600, iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }, { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: u, credential: 'c' }] });
  };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2500);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }
const st = (p) => { const c = p.win.bleInterface.calls.call; return c ? c.state : null; };

// P2·F2 (b): trickle ICE negociado, prueba de UNIDAD de call_p2p.js con un RTCPeerConnection de mano (sin build): orden de
// setRemoteDescription / addIceCandidate, intento vigente, Tor, límites y compatibilidad (sin tr, la oferta espera las direcciones).
async function unitTrickle() {
  const u = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = []; let pcs = [];
  class PC {
    constructor() { this.iceGatheringState = 'new'; this.connectionState = 'new'; this.localDescription = null; pcs.push(this); }
    createDataChannel() { return { close() {}, readyState: 'connecting' }; }
    createOffer() { return Promise.resolve({ type: 'offer', sdp: 'v=0 o' }); }
    createAnswer() { return Promise.resolve({ type: 'answer', sdp: 'v=0 a' }); }
    setLocalDescription(d) { this.localDescription = d; this.iceGatheringState = 'gathering'; return Promise.resolve(); }
    setRemoteDescription(d) { return wait(30).then(() => { log.push('srd:' + d.type); }); }
    addIceCandidate(c) { log.push('aic:' + (c && c.candidate)); return Promise.resolve(); }
    close() {}
  }
  global.window = { RTCPeerConnection: PC };
  const CAND = (n) => ({ candidate: 'candidate:' + n + ' 1 udp 2113937151 192.168.1.5 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 });
  const { createCallP2P } = await import('../../src/ui/call_p2p.js');
  const mk = (tr, priv) => { const sent = []; const p2p = createCallP2P({ signal(nx, o) { sent.push(o); }, onMessage() {}, trickle: () => !!tr, privacy: () => !!(priv && priv.on) }); return { p2p, sent }; };
  const NX = 'nxb0000002';
  // 1) con tr en ambos: la oferta sale ya (sin esperar direcciones), con intento y tr; cada candidato sale por la señal; fin = c:null
  { pcs = []; log.length = 0; const { p2p, sent } = mk(true); p2p.start(NX); await wait(20);
    const o = sent[0];
    u.tr_oferta_sin_esperar = !!o && o.t === 'offer' && o.tr === 1 && typeof o.a === 'string' && o.a.length >= 6;
    pcs[0].onicecandidate({ candidate: CAND(1) }); pcs[0].onicecandidate({ candidate: null });
    u.tr_cand_salen = sent.length === 3 && sent[1].t === 'cand' && sent[1].a === o.a && /^candidate:1 /.test(sent[1].c.candidate) && sent[1].c.sdpMid === '0' && sent[1].c.sdpMLineIndex === 0 && sent[2].t === 'cand' && sent[2].c === null && sent[2].a === o.a;
    // candidato que llega ANTES de la respuesta: se encola; tras setRemoteDescription(answer) se aplica (nunca antes)
    p2p.onSignal(NX, { t: 'cand', a: o.a, c: CAND(7) }); await wait(5);
    u.tr_no_aplica_sin_remota = !log.some((x) => /^aic:/.test(x));
    p2p.onSignal(NX, { t: 'answer', sdp: 'v=0 a', a: o.a, tr: 1 }); await wait(60);
    u.tr_cola_tras_remota = log.join('|') === 'srd:answer|aic:' + CAND(7).candidate;
    p2p.onSignal(NX, { t: 'cand', a: o.a, c: CAND(8) }); await wait(5);
    u.tr_aplica_directo_despues = log[log.length - 1] === 'aic:' + CAND(8).candidate;
    // otro intento: tirado y contado
    const d0 = p2p.stats.candDropped | 0, n0 = log.length;
    p2p.onSignal(NX, { t: 'cand', a: 'otro-intento', c: CAND(9) }); p2p.onSignal(NX, { t: 'cand', c: CAND(9) }); await wait(5);
    u.tr_otro_intento_tirado = log.length === n0 && (p2p.stats.candDropped | 0) === d0 + 2;
    // límites: 601 caracteres, sin «candidate:», 41.º por intento: tirados sin romper
    const d1 = p2p.stats.candDropped | 0, n1 = log.length;
    p2p.onSignal(NX, { t: 'cand', a: o.a, c: { candidate: 'candidate:' + 'x'.repeat(600), sdpMid: '0', sdpMLineIndex: 0 } });
    p2p.onSignal(NX, { t: 'cand', a: o.a, c: { candidate: 'a=ice 1 1 udp', sdpMid: '0', sdpMLineIndex: 0 } });
    p2p.onSignal(NX, { t: 'cand', a: o.a, c: 'basura' });
    u.tr_limites_formato = log.length === n1 && (p2p.stats.candDropped | 0) === d1 + 3;
    for (let i = 0; i < 45; i++) p2p.onSignal(NX, { t: 'cand', a: o.a, c: CAND(100 + i) });
    await wait(10);
    const aplicados = log.filter((x) => /^aic:/.test(x)).length; // 2 de antes + hasta el tope de 40 por intento (los dos ya contados cuentan)
    u.tr_tope_40 = aplicados <= 40 && aplicados >= 38 && (p2p.stats.candDropped | 0) > d1 + 3;
    p2p.close(NX); }
  // 2) quien responde: con tr:1 en la oferta contesta con tr y el mismo intento, y encola lo que llegue antes de la remota
  { pcs = []; log.length = 0; const { p2p, sent } = mk(true);
    p2p.onSignal(NX, { t: 'offer', sdp: 'v=0 o', a: 'ATT1', tr: 1 });
    p2p.onSignal(NX, { t: 'cand', a: 'ATT1', c: CAND(3) }); await wait(5);
    u.tr_resp_encola = !log.some((x) => /^aic:/.test(x));
    await wait(80);
    const ans = sent.find((x) => x.t === 'answer');
    u.tr_resp_answer = !!ans && ans.tr === 1 && ans.a === 'ATT1' && log.join('|') === 'srd:offer|aic:' + CAND(3).candidate;
    pcs[0].onicecandidate({ candidate: CAND(4) });
    u.tr_resp_cand_con_intento = sent.some((x) => x.t === 'cand' && x.a === 'ATT1' && /^candidate:4 /.test(x.c.candidate));
    // una oferta nueva (otro intento) deja los candidatos del anterior fuera
    const n0 = log.length, d0 = p2p.stats.candDropped | 0;
    p2p.onSignal(NX, { t: 'offer', sdp: 'v=0 o2', a: 'ATT2', tr: 1 }); p2p.onSignal(NX, { t: 'cand', a: 'ATT1', c: CAND(5) }); await wait(80);
    u.tr_resp_intento_viejo = !log.slice(n0).some((x) => x === 'aic:' + CAND(5).candidate) && (p2p.stats.candDropped | 0) === d0 + 1;
    p2p.close(NX); }
  // 3) compat: sin tr la oferta espera las direcciones (como hoy), sin tr en la oferta ni candidatos; la respuesta de antes sigue valiendo
  { pcs = []; log.length = 0; const { p2p, sent } = mk(false); p2p.start(NX); await wait(40);
    u.tr_compat_espera = sent.length === 0;
    pcs[0].iceGatheringState = 'complete'; pcs[0].onicegatheringstatechange(); await wait(10);
    u.tr_compat_oferta = sent.length === 1 && sent[0].t === 'offer' && !sent[0].tr;
    pcs[0].onicecandidate({ candidate: CAND(1) }); u.tr_compat_sin_cand = sent.length === 1;
    p2p.onSignal(NX, { t: 'cand', a: sent[0].a, c: CAND(2) }); await wait(5); u.tr_compat_cand_tirado = !log.some((x) => /^aic:/.test(x));
    p2p.onSignal(NX, { t: 'answer', sdp: 'v=0 a' }); await wait(60); u.tr_compat_answer_vieja = log[0] === 'srd:answer';
    p2p.close(NX);
    const r2 = mk(false); r2.p2p.onSignal(NX, { t: 'offer', sdp: 'v=0 o' }); await wait(60); // oferta sin tr: respuesta de siempre tras las direcciones
    u.tr_compat_resp = !r2.sent.some((x) => x.t === 'answer'); pcs[pcs.length - 1].iceGatheringState = 'complete'; pcs[pcs.length - 1].onicegatheringstatechange(); await wait(10);
    u.tr_compat_resp = u.tr_compat_resp && r2.sent.length === 1 && r2.sent[0].t === 'answer' && !r2.sent[0].tr;
    r2.p2p.close(NX); }
  // 4) «Usar Tor siempre» (privacidad) activa: ni salen ni entran candidatos
  { pcs = []; log.length = 0; const priv = { on: false }; const { p2p, sent } = mk(true, priv); p2p.start(NX); await wait(20);
    const a = sent[0].a; priv.on = true;
    pcs[0].onicecandidate({ candidate: CAND(1) }); pcs[0].onicecandidate({ candidate: null });
    u.tr_tor_no_salen = sent.length === 1;
    p2p.onSignal(NX, { t: 'answer', sdp: 'v=0 a', a, tr: 1 }); await wait(60);
    p2p.onSignal(NX, { t: 'cand', a, c: CAND(2) }); await wait(5);
    u.tr_tor_no_entran = !log.some((x) => /^aic:/.test(x));
    p2p.close(NX);
    const t2 = mk(true, { on: true }); t2.p2p.onSignal(NX, { t: 'offer', sdp: 'v=0 o', a: 'Z', tr: 1 }); t2.p2p.onSignal(NX, { t: 'cand', a: 'Z', c: CAND(1) }); await wait(60);
    u.tr_tor_oferta_ignorada = t2.sent.length === 0 && pcs.length === 1; }
  // 5) F-76 (lectura en frío): los candidatos que llegan ANTES que su oferta (se repitió, o el relé los desordena) se aplican con ella; los de otro intento, no
  { pcs = []; log.length = 0; const { p2p } = mk(true);
    p2p.onSignal(NX, { t: 'cand', a: 'NUEVO', c: CAND(61) }); p2p.onSignal(NX, { t: 'cand', a: 'OTRO', c: CAND(62) }); p2p.onSignal(NX, { t: 'cand', a: 'NUEVO', c: CAND(63) });
    p2p.onSignal(NX, { t: 'offer', sdp: 'v=0 o', a: 'NUEVO', tr: 1 }); await wait(80);
    u.tr_cand_antes_oferta = log.join('|') === 'srd:offer|aic:' + CAND(61).candidate + '|aic:' + CAND(63).candidate;
    p2p.close(NX); }
  // 6) F-76: una señal que no salió (signal resuelve false) se repite con el MISMO id mientras el intento siga vivo; cerrado, no
  { pcs = []; let n = 0; const ids = []; const p2p = createCallP2P({ signal(nx, o, rep) { n++; if (rep) { rep.mid = rep.mid || 'id' + n; ids.push(rep.mid); } return Promise.resolve(n < 3 ? false : undefined); }, onMessage() {}, trickle: () => true, privacy: () => false });
    global.window.NEXO_P2P_REINT_MS = 40; p2p.start(NX); await wait(200);
    u.tr_senal_se_repite = n === 3 && ids.join() === 'id1,id1,id1';
    p2p.close(NX); n = 0; p2p.start(NX); await wait(20); p2p.close(NX); const n1 = n; await wait(120);
    u.tr_senal_cerrada_no = n1 === 1 && n === 1; }
  // 7) F-76b: colgar mientras se piden las credenciales no abre nada y las devuelve; una oferta nueva mientras tanto manda sobre la vieja
  { pcs = []; let da = null, pedidas = 0; const fin = [], sent = [], down = []; const CR = (n) => ({ u: n, exp: Date.now() + 3600000, iceServers: [{ urls: ['turn:x'], username: n, credential: 'c' }] });
    const p2p = createCallP2P({ signal(nx, o) { sent.push(o); }, onMessage() {}, trickle: () => true, privacy: () => false, onDown(nx, w, was, paso) { down.push(!!paso); }, turn: { pide: () => { pedidas++; return new Promise((ok) => { da = ok; }); }, fin: (x) => fin.push(x) } });
    u.tr_paso = typeof p2p.end === 'function';
    if (u.tr_paso) { p2p.start(NX); await wait(20); pcs[0].connectionState = 'failed'; pcs[0].onconnectionstatechange(); p2p.start(NX); await wait(10);
    u.tr_paso_pide = pedidas === 1 && pcs.length === 1 && down.join() === 'true' && p2p.trying(NX);
    p2p.end(NX); da(CR('u1')); await wait(20);
    u.tr_paso_colgar = pcs.length === 1 && fin.join() === 'u1' && !p2p.trying(NX);
    sent.length = 0; p2p.onSignal(NX, { t: 'offer', sdp: 'v=0 o', a: 'P1', tr: 1, ps: 1 }); p2p.onSignal(NX, { t: 'cand', a: 'P2', c: CAND(71) }); p2p.onSignal(NX, { t: 'offer', sdp: 'v=0 o', a: 'P2', tr: 1, ps: 1 }); await wait(5); log.length = 0; da(CR('u2')); await wait(80);
    u.tr_paso_oferta_nueva = pedidas === 2 && pcs.length === 2 && sent.filter((x) => x.t === 'answer').map((x) => x.a).join() === 'P2' && log.includes('aic:' + CAND(71).candidate);
    p2p.end(NX); } }
  delete global.window;
  return u;
}

(async () => {
  const r = { prueba: 'callp2p', build: path.basename(buildDir) };
  Object.assign(r, await unitTrickle());
  const unitOk = Object.keys(r).filter((k) => /^tr_/.test(k)).every((k) => r[k] === true);
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel();
  if (!(await addFound(A, 'B'))) { console.log('CALLP2P ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); process.exit(1); }
  A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); typeSend(A, 'hola'); await sleep(3000); await openChatWith(B, 'A'); await sleep(500);
  // lejos (sin Bluetooth) y los dos con internet
  radio.block(nA, nB);
  [A, B].forEach((p) => { p.win.__noNet = false; p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); });
  r.por_internet_s = await waitFor(() => A.win.bleInterface.calls.canVideo(idB) && B.win.bleInterface.calls.canVideo(idA) && /^net/.test(A.win.bleInterface.calls._link(idB) || ''), 60000);
  // F-76 (lectura en frío): la señal de llamada (también de grupo) no se junta con otros y lleva su prioridad; respeta el tope de un relé si hay otro
  // libre; un «no» a lo que no es un mensaje (presencia) no cuenta para apartar al relé
  { const n = A.win.bleInterface.net, now = Date.now(), L = Array.from(n.relays.values()).filter((x) => x.open), sob = (m) => '{"type":"chat","msgId":"' + m + '","c":"x"}';
    n.state.peerJv = n.state.peerJv || {}; const jv = n.state.peerJv[idB]; n.state.peerJv[idB] = jv || 1;
    r.f76_no_junta = n._joinable(idB, sob('msg_1'), {}) === true && n._joinable(idB, sob('cs0123456789ab'), {}) === false && n._joinable(idB, sob('gcs0123456789ab'), {}) === false;
    if (!jv) delete n.state.peerJv[idB];
    r.f76_prio = ['cs', 'gcs'].every((k) => n._prioPaquete(idB, sob(k + '0123456789ab'), null, 'x') === 'llamada');
    const cap0 = n._relayCap; n._relayCap = (u) => (u === L[0].url ? 1 : 0); const t0 = L[0]._sentT; L[0]._sentT = [now, now];
    r.f76_tope = L.length === 2 && n._dropFull(L, now, 'llamada').length === 1 && n._dropFull([L[0]], now, 'llamada').length === 1 && n._dropFull([L[0]], now, 'alta').length === 0;
    n._relayCap = cap0; L[0]._sentT = t0;
    for (let i = 0; i < 15; i++) n._relayNoSeguido(L[0].url, L[0], 'error: kind', 'presencia' + i);
    r.f76_presencia_no_cuenta = !n.relayCooling(L[0]); L[0]._noN = 0; L[0]._noVez = 0; L[0].coolUntil = 0; L[0].limitKind = ''; }
  async function videoCall() {
    click(A.win, A.win.document.getElementById('nexo-video-btn'));
    await waitFor(() => st(B) === 'ringing', 30000);
    click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept'));
    return waitFor(() => st(A) === 'active' && st(B) === 'active', 20000);
  }
  async function hangup() { A.win.bleInterface.calls.hangup(); await waitFor(() => !A.win.bleInterface.calls.call && !B.win.bleInterface.calls.call, 15000); await sleep(1500); }
  // 0. (23-12) mientras suena, una oferta de conexión directa y sus candidatos no abren nada ni sacan ninguna señal; al contestar se atiende
  { const cB = B.win.bleInterface.calls, cA = A.win.bleInterface.calls, salen = []; const s0 = cB._signal;
    cB._signal = function (nx, op, o) { if (op === 'rtc') salen.push(o && o.t); return s0.apply(this, arguments); };
    click(A.win, A.win.document.getElementById('nexo-video-btn')); await waitFor(() => st(B) === 'ringing', 30000);
    let llega = 0; const on0 = cB.onSignal; cB.onSignal = function (f, o) { if (o && o.op === 'rtc') llega++; return on0.apply(this, arguments); };
    const made = FAKE.made;
    await cA._signal(idB, 'rtc', { t: 'offer', sdp: 'v=0 fake-offer antes', a: 'antes1', tr: 1 });
    await cA._signal(idB, 'rtc', { t: 'cand', a: 'antes1', c: { candidate: 'candidate:1 1 udp 1 192.168.1.9 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 } });
    r.antes_llega_s = await waitFor(() => llega >= 2, 20000); await sleep(1500);
    r.antes_nada_sale = st(B) === 'ringing' && FAKE.made === made && salen.length === 0;
    click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept'));
    r.antes_contesta = (await waitFor(() => st(A) === 'active' && st(B) === 'active', 20000)) !== null;
    r.antes_se_atiende = (await waitFor(() => salen.includes('answer'), 5000)) !== null;
    r.antes_directa_s = await waitFor(() => /^p2p:/.test(cA._link(idB) || '') && /^p2p:/.test(cB._link(idA) || ''), 30000);
    cB._signal = s0; cB.onSignal = on0; await hangup(); }
  // 1. videollamada por internet: se abre la conexión DIRECTA y el vídeo va por ahí (antes: por relés sin vídeo)
  FAKE.candMs = 1500; // en la primera, la conexión abre antes de tener las direcciones (en el CI, con carga): su línea del registro sale a medias
  r.llamada1 = await videoCall();
  r.directa_s = await waitFor(() => /^p2p:/.test(A.win.bleInterface.calls._link(idB) || '') && /^p2p:/.test(B.win.bleInterface.calls._link(idA) || ''), 30000);
  // F-141: por la directa el paquete va en binario (en JSON con base64 pesaba un tercio más). util = lo que dan el micrófono y la cámara
  const mideDirecta = async () => { FAKE.bin = FAKE.txt = FAKE.bytes = 0; const g0 = [A, B].map((p) => [p.win.__media.gotV, p.win.__media.played]); await waitFor(() => [A, B].every((p, i) => p.win.__media.gotV - g0[i][0] >= 10), 15000);
    const util = [A, B].reduce((n, p, i) => n + (p.win.__media.gotV - g0[i][0]) * 900 + (p.win.__media.played - g0[i][1]) * 46, 0); return { bin: FAKE.bin, txt: FAKE.txt, sobra: Math.round((FAKE.bytes / util - 1) * 100) }; };
  const v0 = B.win.__media.gotV, m0 = FAKE.msgs;
  await sleep(4000);
  r.video_llega = B.win.__media.gotV - v0;
  r.por_el_canal_directo = FAKE.msgs - m0;
  r.f141_directa = await mideDirecta();
  // F-232: por la directa nada se repite solo: cinco imágenes sueltas perdidas llegan igual, en orden y sin pedir una completa
  { const M = [A, B].map((p) => p.win.__media), d0 = M.map((m) => m.vistas.length), k0 = M.map((m) => m.pedidas); for (let i = 0; i < 5; i++) { FAKE.pierde = 1; await sleep(700); } await sleep(600);
    const huecos = M.map((m, i) => m.vistas.slice(d0[i] - 1).filter((n, j, l) => j && n !== l[j - 1] + 1).length); r.f232 = { huecos, pedidas: M.map((m, i) => m.pedidas - k0[i]), vistas: M.map((m, i) => m.vistas.length - d0[i]) }; }
  r.diag_directo = logs.some((l) => /\[A\].*\[P2P\] Conexión DIRECTA por internet/.test(l));
  await hangup();
  r.cierra_al_colgar = FAKE.reg.size === 0;
  // F-141 (0): al colgar, el diagnóstico dice cuánto gastó la imagen y cuánto la voz, por camino
  r.f141_cuenta = /p2p: mandado imagen 0\.0[1-9] MB y voz 0\.0\d MB, recibido imagen 0\.0[1-9] MB/.test(logs.filter((l) => /\[A\].*\[CALL\] Datos de la llamada/.test(l)).pop() || '');
  // F-141: B con una versión anterior (no dice que entiende el binario, ni lo entiende): JSON en los dos sentidos y todo sigue llegando
  { const sin = (o) => { const x = Object.assign({}, o); delete x.b; return x; }, pB = B.win.bleInterface.calls.p2p, sg = pB.opts.signal, on = pB.onSignal, ob = pB.opts.onBin; let binB = 0;
    pB.opts.signal = (nx, o, rep) => sg(nx, sin(o), rep); pB.onSignal = function (nx, o) { return on.call(this, nx, sin(o)); }; pB.opts.onBin = () => { binB++; };
    r.f141_viejo_llamada = await videoCall();
    await waitFor(() => /^p2p:/.test(A.win.bleInterface.calls._link(idB) || '') && /^p2p:/.test(B.win.bleInterface.calls._link(idA) || ''), 30000);
    r.f141_viejo = Object.assign(await mideDirecta(), { binB }); await hangup();
    pB.opts.signal = sg; pB.onSignal = on; pB.opts.onBin = ob; }
  // 2. la red no deja la conexión directa: sigue por los relés (voz) sin quedarse colgada
  FAKE.block = true; FAKE.candMs = 20; const l2 = logs.length;
  r.llamada2 = await videoCall();
  r.sin_directa_aviso_s = await waitFor(() => logs.some((l) => /\[A\].*\[P2P\] Sin conexión directa/.test(l)), 40000);
  const p0 = B.win.__media.played;
  await sleep(3000);
  r.voz_por_reles = B.win.__media.played - p0;
  r.sigue_activa = st(A) === 'active' && st(B) === 'active';
  // F-76 (a): al no abrir, el registro dice qué direcciones hubo de cada lado (tipos, nunca la IP)
  const lineaCand = logs.slice(l2).find((l) => /\[A\].*\[P2P\] Direcciones/.test(l)) || ''; // la de esta llamada, no la de la primera
  r.f76_candidatos = /m[ií]as: .*host v4.*srflx v4.* · suyas: .*host v4.*srflx v4/.test(lineaCand) && !logs.some((l) => /\[P2P\] Direcciones/.test(l) && /189\.1|192\.168/.test(l));
  // F-76 (c): sin directa y con los relés holgados, una imagen por segundo (tras un límite, cada 2 s: más abajo)
  const cadaMs = () => A.win.bleInterface.calls._camSlideMs('net:' + idB, idB);
  r.f76_imagen_ms = cadaMs();
  // F-76 (b): un relé que rechaza TODO con un «no» que no es un límite deja de recibir sobres; la voz sigue por el otro
  r2.opts.refuse = () => 'error: no guardo esto';
  r.f76_rele_apartado_s = await waitFor(() => [A, B].every((p) => Array.from(p.win.bleInterface.net.relays.values()).some((x) => p.win.bleInterface.net.relayCooling(x))), 15000);
  await sleep(1000);
  const no0 = r2.stats.rejected.length, p1 = B.win.__media.played;
  await sleep(4000);
  r.f76_rechazos_4s = r2.stats.rejected.length - no0;
  r.f76_voz_sigue = B.win.__media.played - p1;
  r2.opts.refuse = null;
  [A, B].forEach((p) => p.win.bleInterface.net.relays.forEach((x) => { x.coolUntil = 0; }));
  await hangup();
  FAKE.block = false;
  // 2b. F-76 (a): con los relés de siempre EN PAUSA por límite, la señal de la conexión directa llega igual (cambio de red en la llamada)
  r.llamada2b = await videoCall();
  await waitFor(() => /^p2p:/.test(A.win.bleInterface.calls._link(idB) || '') && /^p2p:/.test(B.win.bleInterface.calls._link(idA) || ''), 30000);
  [r1, r2].forEach((x) => { x.opts.refuse = () => 'rate-limited: slow down'; });
  const enPausa = (p) => Array.from(p.win.bleInterface.net.relays.values()).filter((x) => x.open).every((x) => p.win.bleInterface.net.relayCooling(x));
  typeSend(A, 'uno'); typeSend(B, 'dos');
  r.f76_en_pausa_s = await waitFor(() => enPausa(A) && enPausa(B), 15000);
  [r1, r2].forEach((x) => { x.opts.refuse = null; });
  r.f76_imagen_limitado_ms = cadaMs();
  const cb0 = B.win.bleInterface.calls.p2p.stats.candApplied;
  nA.emit('onNetChange', { type: 'cellular' });
  await waitFor(() => !/^p2p:/.test(A.win.bleInterface.calls._link(idB) || ''), 3000);
  r.f76_directa_en_pausa_s = await waitFor(() => /^p2p:/.test(A.win.bleInterface.calls._link(idB) || '') && /^p2p:/.test(B.win.bleInterface.calls._link(idA) || ''), 12000);
  r.f76_seguian_en_pausa = enPausa(A) && enPausa(B);
  r.f76_cand_llegan = B.win.bleInterface.calls.p2p.stats.candApplied - cb0;
  await hangup();
  [A, B].forEach((p) => p.win.bleInterface.net.relays.forEach((x) => { x.coolUntil = 0; }));
  // 2c. F-76b: la red no deja la directa → primero se intenta directa y, al fallar, por el servidor de paso; pasa vídeo de verdad
  [A, B].forEach((p) => { p.win.fetch = pasoFetch(p.name); p.win.bleInterface.net._wakeSeal({ token: 'tok' + p.name, sealed: 's1.' + p.name, sk: SK }); });
  FAKE.block = true;
  const enPaso = () => /^p2p:/.test(A.win.bleInterface.calls._link(idB) || '') && /^p2p:/.test(B.win.bleInterface.calls._link(idA) || '');
  r.llamada2c = await videoCall();
  await waitFor(() => A.win.bleInterface.calls.p2p.trying(idB), 10000);
  r.paso_primero_directa = PASO.pide.length === 0;
  r.paso_abre_s = await waitFor(enPaso, 45000);
  const v2 = B.win.__media.gotV, v2a = A.win.__media.gotV; await sleep(3000);
  r.paso_video = Math.min(B.win.__media.gotV - v2, A.win.__media.gotV - v2a);
  r.paso_una_por_telefono = PASO.pide.slice().sort().map((x) => x[0]).join('') === 'AB' && PASO.mal === 0;
  await hangup();
  await waitFor(() => PASO.fin.length >= 2, 5000);
  r.paso_se_devuelve = PASO.fin.slice().sort().join() === PASO.pide.slice().sort().join() && PASO.fin.length === 2;
  // tope: sigue como hoy por los relés, sin insistir; y con el reloj del teléfono mal, se corrige con la hora del servicio
  PASO.modo = 'tope'; PASO.pide.length = 0; PASO.fin.length = 0;
  r.llamada2d = await videoCall();
  const pA = () => A.win.bleInterface.calls.p2p.peers.get(idB); await waitFor(() => !!pA(), 10000); { const pc = pA().pc; pc.connectionState = 'failed'; pc.onconnectionstatechange(); } // la red dice que no enseguida
  await waitFor(() => PASO.pide.length > 0, 15000); const p2 = B.win.__media.played; await sleep(9000);
  r.paso_tope_sigue = PASO.pide.length === 1 && B.win.__media.played - p2 >= 5 && st(A) === 'active' && st(B) === 'active';
  await hangup(); FAKE.block = false; PASO.modo = 'hora';
  const pideA = async () => { const n = A.win.bleInterface.net; return n.turnPide ? n.turnPide() : undefined; }, cr = await pideA(); r.paso_hora = !!cr && PASO.horas === 1 && cr.iceServers.length === 2;
  PASO.modo = 'bien'; PASO.pide.length = 0;
  // 3. «Usar Tor siempre» en A (no quiere que vean su IP): sin conexión directa
  A.win.bleInterface.net.state.tor = true;
  const made0 = FAKE.made;
  r.llamada3 = await videoCall();
  await sleep(6000);
  r.paso_tor_no = PASO.pide.length === 0 && (await pideA()) === null && PASO.pide.length === 0;
  r.tor_sin_directa = FAKE.made === made0 && !/^p2p:/.test(A.win.bleInterface.calls._link(idB) || '');
  await hangup();
  A.win.bleInterface.net.state.tor = undefined;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const pasoOk = r.llamada2c !== null && r.paso_primero_directa && r.paso_abre_s !== null && r.paso_video >= 8 && r.paso_una_por_telefono && r.paso_se_devuelve && r.llamada2d !== null && r.paso_tope_sigue && r.paso_hora && r.paso_tor_no;
  const antesOk = r.antes_llega_s !== null && r.antes_nada_sale && r.antes_contesta && r.antes_se_atiende && r.antes_directa_s !== null;
  const f141Ok = r.f141_directa.bin > 20 && r.f141_directa.txt === 0 && r.f141_directa.sobra <= 25 && r.f141_cuenta && r.f141_viejo_llamada !== null && r.f141_viejo.txt > 20 && r.f141_viejo.bin === 0 && r.f141_viejo.binB === 0;
  const f232Ok = !!r.f232 && r.f232.huecos.every((x) => x === 0) && r.f232.pedidas.every((x) => x === 0) && r.f232.vistas.every((x) => x > 10);
  const ok = f232Ok && unitOk && f141Ok && pasoOk && antesOk && r.por_internet_s !== null && r.llamada1 !== null && r.directa_s !== null && r.video_llega >= 10 && r.por_el_canal_directo >= 20 && r.diag_directo && r.cierra_al_colgar &&
    r.llamada2 !== null && r.sin_directa_aviso_s !== null && r.voz_por_reles >= 5 && r.sigue_activa && r.f76_candidatos && r.f76_no_junta && r.f76_prio && r.f76_tope && r.f76_presencia_no_cuenta && r.f76_imagen_ms === 1000 && r.f76_imagen_limitado_ms === 2000 && r.f76_rele_apartado_s !== null && r.f76_rechazos_4s <= 3 && r.f76_voz_sigue >= 5 &&
    r.f76_en_pausa_s !== null && r.f76_directa_en_pausa_s !== null && r.f76_seguian_en_pausa && r.f76_cand_llegan >= 2 && r.llamada3 !== null && r.tor_sin_directa && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('CALLP2P ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_callp2p.txt'), logs.join('\n'));
  [A, B].forEach(shutdown);
  await r1.stop(); await r2.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('CALLP2P ' + JSON.stringify({ prueba: 'callp2p', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_callp2p.txt'), logs.join('\n')); process.exit(1); });
