// F-210 (dueño: batería y calor en videollamada): con los dos en el MISMO Wi-Fi la llamada iba por el Wi-Fi local (lan:), que cruza cada voz e
// imagen de la web al nativo y vuelve como texto, aunque la conexión directa (WebRTC) no cruza nada y viaja igual por dentro del Wi-Fi.
//  U   mismaRed(): solo vale el par con la dirección propia del otro y en la misma subred; ni router, ni servidor de paso, ni otra red;
//  D1  mismo Wi-Fi, sin internet: se abre la directa y la voz de los dos pasa a ella (0 cruces de voz con el nativo);
//  D2  la directa se queda muda sin cerrarse: los dos vuelven al Wi-Fi local en ≤ 1 s, sin hueco de voz de más de 900 ms, en llamada;
//  D3  vuelve a servir: regresan a ella (≤ 25 s);   D4  se cierra: Wi-Fi local, hueco ≤ 500 ms, y se rehace;
//  D5  si el par sale a internet, aunque esté abierta la voz sigue por el Wi-Fi local;
//  D6  si no abre, sigue por el Wi-Fi local y no pide servidor de paso;   D7  la llamada de grupo no toma la directa de la de dos;
//  D8  pasar a vídeo con la voz ya por la directa se puede.
// Uso: node directawifi.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, supervisionMs: 3000, noTor: true, wifi: 'casa' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
// WebRTC falso: une los dos teléfonos. RTC.muda = abierta pero no llega nada; RTC.no = no abre; RTC.par = las direcciones del par en uso
const RTC = { reg: new Map(), vivas: [], muda: false, no: false, par: ['192.168.1.5', '192.168.1.6', 'host'] };
class DC {
  constructor() { this.readyState = 'connecting'; this.bufferedAmount = 0; }
  abre() { this.readyState = 'open'; if (this.onopen) this.onopen(); }
  send(s) { if (this.readyState !== 'open') throw new Error('cerrado'); if (RTC.muda) return; const d = typeof s === 'string' ? s : Uint8Array.from(s).buffer; setTimeout(() => { if (this.otro.onmessage) this.otro.onmessage({ data: d }); }, 3); }
  close() { if (this.readyState === 'closed') return; this.readyState = 'closed'; if (this.onclose) this.onclose(); if (this.otro) this.otro.close(); }
}
class PC {
  constructor() { this.id = Math.random().toString(36).slice(2, 10); this.iceGatheringState = 'complete'; this.connectionState = 'new'; RTC.reg.set(this.id, this); }
  createDataChannel() { return (this.dc = new DC()); }
  createOffer() { return Promise.resolve({ type: 'offer', sdp: 'v=0 of ' + this.id }); }
  createAnswer() { return Promise.resolve({ type: 'answer', sdp: 'v=0 an ' + this.id }); }
  setLocalDescription(d) { this.localDescription = d; return Promise.resolve(); }
  setRemoteDescription(d) {
    const o = RTC.reg.get(/ (?:of|an) (\w+)/.exec(d.sdp)[1]);
    if (d.type === 'answer' && !RTC.no) { const a = this.dc, b = new DC(); a.otro = b; b.otro = a; RTC.vivas.push(a); setTimeout(() => { o.ondatachannel({ channel: b }); setTimeout(() => { a.abre(); b.abre(); }, 20); }, 50); }
    return Promise.resolve();
  }
  addIceCandidate() { return Promise.resolve(); }
  getStats() { return Promise.resolve(pares(RTC.par[0], RTC.par[1], RTC.par[2])); }
  close() { if (this.dc) this.dc.close(); }
}
function pares(a, b, tipo, tipoMio) {
  return new Map([['T', { type: 'transport', selectedCandidatePairId: 'P' }], ['X', { id: 'X', type: 'candidate-pair', nominated: true, state: 'succeeded', localCandidateId: 'R', remoteCandidateId: 'R' }],
    ['P', { id: 'P', type: 'candidate-pair', nominated: true, state: 'succeeded', currentRoundTripTime: 0.004, localCandidateId: 'L', remoteCandidateId: 'M' }],
    ['L', { type: 'local-candidate', candidateType: tipoMio || 'host', address: a }], ['M', { type: 'remote-candidate', candidateType: tipo, address: b }], ['R', { candidateType: 'relay', address: '5.5.5.5' }]]);
}
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const media = { played: [] };
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.RTCPeerConnection = PC; win.NEXO_NET_RELAYS = []; win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = []; win.NEXO_CALL_RING_MS = 30000;
      // micrófono falso: un paquete de voz cada 100 ms
      win.NEXO_callMediaFactory = (o) => {
        let t = null, n = 0;
        return {
          opts: o,
          start() { t = setInterval(() => { const f = new Uint8Array(42); f[0] = name.charCodeAt(0); f[1] = (n >> 8) & 255; f[2] = n & 255; f.fill(0x5a, 3); n++; const p = new Uint8Array(4 + f.length); p[0] = 1; p[1] = 1; p[2] = 0; p[3] = f.length; p.set(f, 4); o.onPacket(p); }, 100); return Promise.resolve({ codec: 'opus', video: false }); },
          play(bytes) { if (bytes.length > 6) media.played.push(Date.now()); },
          playVideo() {}, mute() {}, requestKey() {}, remoteLive() { return true; },
          stop() { clearInterval(t); t = null; }
        };
      };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  // por qué camino sale cada trama de voz (vf): 'lan', 'net', 'p2p' o 'ble'
  const via = [];
  const bi = win.bleInterface, orig = bi._sendMessageNative.bind(bi);
  bi._sendMessageNative = function (dev, txt) { if (typeof txt === 'string' && txt.indexOf('"type":"vf"') >= 0) { const d = String(dev); via.push({ t: Date.now(), k: /^lan:/.test(d) ? 'lan' : /^net:/.test(d) ? 'net' : /^p2p:/.test(d) ? 'p2p' : 'ble' }); if (via.length > 4000) via.splice(0, 2000); } return orig.apply(null, arguments); };
  const p2p = bi.calls.p2p, manda = p2p.send.bind(p2p);
  p2p.send = (nx, x) => { const r = manda(nx, x); if (r === true) via.push({ t: Date.now(), k: 'p2p' }); return r; };
  return { name, native, win, media, via };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 100 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
// el camino de las últimas tramas de voz (las de los últimos 1,5 s): el que más salió
const camino = (p) => { const now = Date.now(), c = {}; p.via.filter((v) => now - v.t < 1500).forEach((v) => { c[v.k] = (c[v.k] || 0) + 1; }); return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || null; };
const huecoMax = (p, t0, t1) => { const l = p.media.played.filter((t) => t >= t0 && t <= t1); let m = 0; for (let i = 1; i < l.length; i++) m = Math.max(m, l[i] - l[i - 1]); if (l.length) m = Math.max(m, l[0] - t0, t1 - l[l.length - 1]); return l.length ? m : t1 - t0; };

(async () => {
  const r = { prueba: 'directawifi', build: path.basename(buildDir) };
  const fails = [], ok1 = (n, v, d) => { r[n] = v ? 'bien' : 'MAL' + (d !== undefined ? ' ' + JSON.stringify(d) : ''); if (!v) fails.push(n); };
  let mismaRed = null; try { mismaRed = (await import('../../src/ui/directa_wifi.js')).mismaRed; } catch (e) {}
  const u = (...x) => (mismaRed ? mismaRed(pares(...x)) : 'no hay');
  ok1('U_misma_red', u('192.168.1.5', '192.168.1.6', 'host') === true && u('192.168.1.5', '192.168.1.6', 'host', 'prflx') === true && u('2806:10:20:30::5', '2806:10:20:30:a:b:c:d', 'host') === true && u('', '', 'host') === true);
  ok1('U_otra_red', u('192.168.1.5', '192.168.2.6', 'host') === false && u('189.1.2.3', '189.1.2.4', 'host') === false && u('2806:10:20:30::5', '2806:10:20:31::6', 'host') === false && u('192.168.1.5', '2806:10:20:30::5', 'host') === false && u('', '192.168.1.6', 'host') === false);
  ok1('U_ni_router_ni_paso', u('192.168.1.5', '192.168.1.6', 'srflx') === false && u('192.168.1.5', '', 'prflx') === false && u('192.168.1.5', '192.168.1.6', 'relay') === false && u('192.168.1.5', '192.168.1.6', 'host', 'relay') === false);
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, opts)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const idB = B.win.bleInterface.localNexoId.toLowerCase(), idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const ok = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  await sleep(800);
  await openChatWith(A, 'B'); await sendText(A, 'hola B'); await sleep(2500);
  const keyOf = (p, n) => !!(p.win.vaultLoadContacts().find((c) => c.name === n) || {}).publicKey;
  for (let i = 0; i < 40 && !(keyOf(A, 'B') && keyOf(B, 'A')); i++) await sleep(500);
  await closeChat(A);
  r.empareja = ok;
  r.wifi_s = await waitFor(() => !!(A.win.bleInterface.lan && A.win.bleInterface.lan.canReach(idB) && B.win.bleInterface.lan && B.win.bleInterface.lan.canReach(idA)), 40000);
  await sleep(3000);
  // A llama a B
  await openChatWith(A, 'B');
  click(A.win, A.win.document.getElementById('nexo-call-btn'));
  r.suena_s = await waitFor(() => { const c = B.win.bleInterface.calls.call; return c && c.state === 'ringing'; }, 20000);
  click(B.win, B.win.document.querySelector('#nexo-call-screen .call-accept'));
  r.en_llamada_s = await waitFor(() => { const a = A.win.bleInterface.calls.call, b = B.win.bleInterface.calls.call; return a && b && a.state === 'active' && b.state === 'active'; }, 20000);
  if (typeof r.en_llamada_s !== 'number') fails.push('montaje');
  const cA = A.win.bleInterface.calls, cB = B.win.bleInterface.calls, los = (k) => camino(A) === k && camino(B) === k;
  const desde = (p, t, k) => p.via.filter((v) => v.t > t && v.k === k).length, sigue = () => !!(cA.call && cB.call && cA.call.state === 'active' && cB.call.state === 'active');
  const hueco = (t0) => Math.max(huecoMax(A, t0, Date.now() - 200), huecoMax(B, t0, Date.now() - 200));
  let t0 = Date.now(), s = await waitFor(() => los('p2p'), 12000);
  r.D1_s = s; t0 = Date.now(); await sleep(3000);
  ok1('D1_por_la_directa', s !== null && desde(A, t0, 'lan') + desde(B, t0, 'lan') === 0, [s, camino(A), camino(B)]);
  ok1('D1_se_ve_en_el_diagnostico', /mismo Wi-Fi/.test(cA._linkLabel(cA._link(idB), idB)));
  ok1('D7_grupo_aparte', /^lan:/.test(String(A.win.bleInterface.gcall._linkBase(idB))));
  ok1('D8_puede_video', cA.canVideo(idB) === true);
  t0 = Date.now(); RTC.muda = true; await sleep(3000);
  const primera = (p) => { const v = p.via.find((x) => x.t > t0 && x.k === 'lan'); return v ? v.t - t0 : null; };
  r.D2_vuelve_ms = [primera(A), primera(B)]; r.D2_hueco_ms = hueco(t0 - 500);
  ok1('D2_muda_al_wifi_local', s !== null && r.D2_vuelve_ms.every((x) => x !== null && x <= 1000) && r.D2_hueco_ms <= 900 && sigue(), [r.D2_vuelve_ms, r.D2_hueco_ms]);
  RTC.muda = false; s = await waitFor(() => los('p2p'), 25000); r.D3_s = s; ok1('D3_regresa', s !== null);
  await sleep(1500); t0 = Date.now(); RTC.vivas.slice(-1).forEach((d) => d.close()); await sleep(1500);
  r.D4_hueco_ms = hueco(t0 - 500); ok1('D4_cerrada', s !== null && r.D4_hueco_ms <= 500 && sigue(), r.D4_hueco_ms);
  s = await waitFor(() => los('p2p'), 15000); r.D4_rehace_s = s; ok1('D4_se_rehace', s !== null);
  // D5: la nueva sale a internet
  RTC.par = ['192.168.1.5', '189.1.2.3', 'srflx']; RTC.vivas.slice(-1).forEach((d) => d.close());
  s = await waitFor(() => cA.p2p.ready(idB) && cB.p2p.ready(idA), 15000); await sleep(1500);
  ok1('D5_a_internet_no', s !== null && los('lan') && sigue(), [s, camino(A), camino(B)]);
  // D6: no abre
  let pide = 0; [A, B].forEach((p) => { p.win.bleInterface.calls.p2p.opts.turn.pide = () => { pide++; return Promise.resolve(null); }; });
  RTC.no = true; RTC.vivas.slice(-1).forEach((d) => d.close()); await sleep(500);
  await waitFor(() => logs.some((l) => /\[A\].*Sin conexión directa/.test(l)), 30000); await sleep(4000);
  ok1('D6_no_abre', logs.some((l) => /\[A\].*Sin conexión directa/.test(l)) && pide === 0 && los('lan') && sigue(), [pide, camino(A)]);
  try { cA.hangup(); } catch (e) {}
  await sleep(1000);
  r.errores = logs.filter((l) => /Error procesando|No se pudo descifrar|ilegible|\[RUTA-ERR\]|TypeError|ReferenceError/.test(l)).slice(0, 3);
  if (r.errores.length) fails.push('errores');
  r.fallos = fails; r.resultado = fails.length ? 'FALLO' : 'OK';
  if (fails.length) r.fallan = fails;
  logs.push(JSON.stringify(r)); console.log('DIRECTAWIFI ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_directawifi.txt'), logs.join('\n'));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_directawifi.txt'), logs.join('\n')); process.exit(1); });
