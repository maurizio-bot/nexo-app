// E4 (docs/CAMBIO_CAMINOS_PLAN.md; CALIDAD_CAMINOS M11d/C8, 07-12): LLAMADA QUE CAMBIA DE CAMINO SIN CORTARSE. Hasta hoy la llamada
// elegía camino (calls._link → elegir(), tipo 'call') SIN la calidad medida: con el Wi-Fi local arriba pero MALO (ida y vuelta de 2,5 s,
// mientras la voz aún llega), la voz seguía por ese Wi-Fi aunque el Bluetooth estuviera listo; solo cambiaba si la voz del otro dejaba de
// llegar 3 s (preferBle). Ahora el rango MALO (calidad_live, el peor de los dos teléfonos) entra en elegir() y la llamada pasa al otro
// camino sin colgar; en INTERMEDIO se prepara el otro camino y la llamada sigue donde va; al volver a bueno, regresa.
// A y B en el mismo Wi-Fi y con Bluetooth. A llama a B (por Wi-Fi). Luego el Wi-Fi de los dos empeora (ida y vuelta simulada del
// latido nativo: opts.lanRtt):
//  L1  intermedio (600 ms): la llamada SIGUE por Wi-Fi y el Bluetooth queda listo (preparado o ya estaba);
//  L2  malo (2500 ms): la voz de A pasa a Bluetooth en ≤ 35 s;   L3  la de B también;
//  L4  sin cortarse: los dos siguen en llamada y la voz nunca deja de llegar más de 3 s (ni «Reconectando…», 4 s);
//  L5  el Wi-Fi vuelve a bueno → la voz de A regresa al Wi-Fi en ≤ 90 s (anti-brincos: 8 lecturas buenas);
//  L6  el cambio queda en el diagnóstico («La llamada cambia de camino sin cortarse: lan → ble»).
// Uso: node llamadacamino.js <dir_build>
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
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const media = { played: [] };
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.NEXO_NET_RELAYS = []; win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = []; win.NEXO_CALL_RING_MS = 30000;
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
  const r = { prueba: 'llamadacamino', build: path.basename(buildDir) };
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
  await sleep(4000);
  r.camino_inicio = camino(A);
  const tIni = Date.now();
  // L1: intermedio
  nA.opts.lanRtt = 600; nB.opts.lanRtt = 600;
  await sleep(25000);
  r.L1_camino = camino(A);
  r.L1_bt_listo = !!A.win.bleInterface._bleReadyFor(idB);
  r.L1_ok = r.camino_inicio === 'lan' && r.L1_camino === 'lan' && r.L1_bt_listo;
  // L2/L3: malo
  nA.opts.lanRtt = 2500; nB.opts.lanRtt = 2500;
  r.L2_A_a_ble_s = await waitFor(() => camino(A) === 'ble', 35000);
  r.L3_B_a_ble_s = await waitFor(() => camino(B) === 'ble', 20000);
  await sleep(5000);
  const tMalo = Date.now();
  const sigue = () => { const a = A.win.bleInterface.calls.call, b = B.win.bleInterface.calls.call; return !!(a && b && a.state === 'active' && b.state === 'active'); };
  r.L4_sigue_en_llamada = sigue();
  // L5: vuelve a bueno
  nA.opts.lanRtt = 5; nB.opts.lanRtt = 5;
  r.L5_A_vuelve_lan_s = await waitFor(() => camino(A) === 'lan', 90000);
  await sleep(2000);
  const tFin = Date.now();
  r.L4_sigue_al_final = sigue();
  r.L4_hueco_max_B_ms = huecoMax(B, tIni, tFin);
  r.L4_hueco_max_A_ms = huecoMax(A, tIni, tFin);
  r.L4_reconectando = logs.some((l) => /Reconectando/.test(l) && !/aguanta/.test(l));
  r.L4_ok = r.L4_sigue_en_llamada && r.L4_sigue_al_final && r.L4_hueco_max_B_ms <= 3000 && r.L4_hueco_max_A_ms <= 3000;
  r.L6_diagnostico = logs.some((l) => /\[A\].*La llamada cambia de camino sin cortarse: lan → ble/.test(l));
  r.dato_hueco_en_malo = huecoMax(B, tMalo - 5000, tMalo);
  try { A.win.bleInterface.calls.hangup(); } catch (e) {}
  await sleep(1500);
  r.errores = logs.filter((l) => /Error procesando|No se pudo descifrar|ilegible|\[RUTA-ERR\]/.test(l)).slice(0, 3);
  const fails = [];
  if (!r.empareja || typeof r.en_llamada_s !== 'number') fails.push('montaje');
  if (!r.L1_ok) fails.push('L1');
  if (typeof r.L2_A_a_ble_s !== 'number') fails.push('L2');
  if (typeof r.L3_B_a_ble_s !== 'number') fails.push('L3');
  if (!r.L4_ok) fails.push('L4');
  if (typeof r.L5_A_vuelve_lan_s !== 'number') fails.push('L5');
  if (!r.L6_diagnostico) fails.push('L6');
  if (r.errores.length) fails.push('errores');
  r.resultado = fails.length ? 'FALLO' : 'OK';
  if (fails.length) r.fallan = fails;
  console.log('LLAMADACAMINO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_llamadacamino.txt'), logs.join('\n'));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_llamadacamino.txt'), logs.join('\n')); process.exit(1); });
