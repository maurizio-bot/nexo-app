// 30-11 (dueño: «tocar Llamar sin enlace no hace nada»): sin internet y con el enlace Bluetooth recién caído (el contacto sigue al lado),
// tocar «Llamar» decía al momento «hace falta Bluetooth, Wi-Fi o internet» y no intentaba conectar. Ahora: «Conectando…», pide el
// enlace como gesto del usuario, lo busca y llama en cuanto hay camino (hasta 15 s).
//  L1  con el enlace caído, tocar «Llamar» → aviso «Conectando…» y la llamada SUENA en B (antes: no sonaba nunca).
// Uso: node llamarsinenlace.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, supervisionMs: 3000, dialWaitsRange: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (m) => String(m || '').replace(/[:\-.]/g, '').toLowerCase();
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const media = { sent: 0, played: [] };
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.NEXO_CALL_RING_MS = 30000;
      // micrófono falso (como calls2.js): un paquete de voz numerado cada 100 ms
      win.NEXO_callMediaFactory = (o) => {
        let t = null, n = 0;
        return {
          opts: o,
          start() { t = setInterval(() => { const f = new Uint8Array(42); f[0] = name.charCodeAt(0); f[1] = (n >> 8) & 255; f[2] = n & 255; f.fill(0x5a, 3); n++; media.sent++; const p = new Uint8Array(4 + f.length); p[0] = 1; p[1] = 1; p[2] = 0; p[3] = f.length; p.set(f, 4); o.onPacket(p); }, 100); return Promise.resolve({ codec: 'opus', video: false }); },
          play(bytes) { if (bytes.length > 6) media.played.push({ from: String.fromCharCode(bytes[4]), at: Date.now() }); },
          playVideo() {}, mute() {}, requestKey() {}, remoteLive() { return true; },
          stop() { clearInterval(t); t = null; }
        };
      };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, media };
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


(async () => {
  const r = { prueba: 'llamarsinenlace', build: path.basename(buildDir) };
  const radio = new Radio();
  const nat = {}, P = {};
  ['A', 'B'].forEach((n, i) => { const h = n.repeat(2); nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), Object.assign({}, opts)); radio.add(nat[n]); nat[n].load(); });
  for (const n of ['A', 'B']) P[n] = await boot(n, nat[n]);
  const id = (n) => P[n].win.bleInterface.localNexoId.toLowerCase();
  const doc = (p) => p.win.document;
  const st = (p) => { const c = p.win.bleInterface.calls; return c && c.call ? c.call.state : null; };
  P.A.win.bleInterface.togglePanel(); const ok = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel();
  await sleep(800); await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B');
  const keyOf = (a, b) => !!(P[a].win.vaultLoadContacts().find((c) => c.name === b) || {}).publicKey;
  for (let i = 0; i < 40 && !(keyOf('A', 'B') && keyOf('B', 'A')); i++) await sleep(500);
  r.emparejados = ok && keyOf('A', 'B');
  r.enlace_listo = (await waitFor(() => !!P.A.win.bleInterface._bleReadyFor(id('B')), 30000)) !== null;
  // el enlace se cae (un momento fuera de alcance) y vuelve el alcance enseguida: el contacto sigue al lado
  radio.block(nat.A, nat.B); await sleep(1500); radio.unblock(nat.A, nat.B);
  r.sin_enlace_al_tocar = !P.A.win.bleInterface.calls._link(id('B'));
  const toasts = [];
  const obs = new P.A.win.MutationObserver(() => { const tx = doc(P.A).body.textContent || ''; if (/Conectando/.test(tx)) toasts.push('Conectando'); });
  obs.observe(doc(P.A).body, { childList: true, subtree: true, characterData: true });
  click(P.A.win, doc(P.A).getElementById('nexo-call-btn'));
  r.L1_suena_s = await waitFor(() => st(P.B) === 'ringing', 30000);
  r.L1_aviso_conectando = toasts.length > 0;
  obs.disconnect();
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch|getUserMedia|AudioContext|media/i.test(l)).slice(0, 5);
  // 01-12: con el simulador como Android (el intento sigue en el aire y conecta al volver el alcance) suena en ~2 s; antes ~14 s
  r.L1_rapido = r.L1_suena_s !== null && r.L1_suena_s < 8;
  const okAll = r.emparejados && r.enlace_listo && r.sin_enlace_al_tocar && r.L1_suena_s !== null && r.L1_aviso_conectando && r.L1_rapido;
  r.resultado = okAll ? 'OK' : 'FALLO';
  console.log('LLAMARSINENLACE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_llamarsinenlace.txt'), logs.join('\n'));
  process.exit(okAll ? 0 : 1);
})().catch((e) => { console.log('LLAMARSINENLACE ' + JSON.stringify({ prueba: 'llamarsinenlace', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); process.exit(1); });
