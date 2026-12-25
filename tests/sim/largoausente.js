// F-175 (S23, 25-12): un texto largo que arrancó con el contacto en línea por internet y el contacto se va a los pocos segundos.
//  La app deja de volver a pedir a los relés lo reciente en cada vuelta (net.resync) mientras no está, y el texto acaba llegando cuando vuelve.
// Uso: node largoausente.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const RELAYS = [];
const LARGO = 120000, QUEDAN = 8000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
function instrument(native, pl, who) {
  native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  if (who !== 'A') return;
  const oS = pl.saveToFile;
  pl.saveToFile = (a) => { const len = String((a && a.content) || '').length; return oS(a); };
}
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.map((u) => u + '/?p=' + name); native.salidaDe(win); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin(); instrument(native, pl, name);
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }

(async () => {
  const rel = [new NostrRelay(), new NostrRelay(), new NostrRelay(), new NostrRelay()];
  for (const x of rel) RELAYS.push(await x.start());
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB);
  const biA = A.win.bleInterface, idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  biA.togglePanel(); const par = await addFound(A, 'B'); biA.togglePanel(); if (!par) throw new Error('no empareja');
  const chat = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own).map((m) => String(m.content).trim());
  const esta = (t) => async () => (await chat()).includes(t);
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await waitFor(esta('hola B'), 30000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);
  radio.block(nA, nB);
  [A, B].forEach((p) => { p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); });
  console.log('internet', await waitFor(() => biA.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000));
  await sleep(3000);
  const largo = 'L' + Array.from({ length: LARGO }, (_, i) => 'abcdefghijklmnopqrstuvwxyz0123456789'[((i * 7919) ^ (i >> 3)) % 36]).join('');
  const reqDe = (q) => rel.reduce((n, x) => n + (x.reqLog || []).filter((r) => r.tag.includes('p=' + q)).length, 0);
  // B se va sin despedirse y a A le quedan pocos segundos de darlo por presente (canReach dura 150 s desde lo último oído): se adelanta
  // esa cuenta en vez de esperar 2 min. El envío arranca «en línea» y vence con el contacto ya fuera (el caso del S23).
  nB.sinSalida(true); nB.setWifi(null); await sleep(1500);
  { const p = biA.net.peers.get(idB); p.lastRx = Date.now() - 150000 + QUEDAN; }
  const T = Date.now(), alSalir = !!biA.net.canReach(idB);
  sendText(A, largo);
  await waitFor(() => logs.some((l) => /\[A\].*\[ChatStream\] START/.test(l)), 15000);
  console.log('arranca', Date.now() - T, 'en linea?', alSalir, 'por', biA.linkOf(idB));
  const stream = () => Array.from(biA.ackSystem.outgoingStreams.values()).find((x) => x.total > 5);
  let ev0 = rel.map((x) => x.stats.published), rq0 = reqDe('A'), l0 = logs.length;
  const mide = (que) => {
    const ev = rel.map((x) => x.stats.published), rq = reqDe('A'), s = stream(), n = logs.slice(l0).filter((l) => /\[A\]/.test(l)), k = (re) => n.filter((l) => re.test(l)).length;
    const o = { que, s: Math.round((Date.now() - T) / 1000), pub: ev.map((x, i) => x - ev0[i]).join(','), req: rq - rq0, alcanza: !!biA.net.canReach(idB), va: s ? s.windowStart + '/' + s.total : '-', vence: k(/_onWindowTimeout/), caido: k(/enlace ca/), arranca: k(/ChatStream\] START/), repide: k(/vuelvo a pedir a/) };
    console.log(JSON.stringify(o)); ev0 = ev; rq0 = rq; l0 = logs.length; return o;
  };
  const m = [], quedoFuera = await waitFor(() => logs.some((l) => /\[A\].*enlace ca\S*do: espero a que vuelva/.test(l)), 60000);
  m.push(mide('primera vuelta fuera'));
  await waitFor(() => logs.slice(l0).filter((l) => /\[A\].*enlace ca\S*do: espero a que vuelva/.test(l)).length >= 3, 90000); // tres vueltas más: 7,6 + 15 + 30 s
  m.push(mide('tres vueltas más'));
  let llego = null;
  for (let v = 0; v < 6 && !llego; v++) {
    nB.sinSalida(false); nB.setWifi('oficina'); B.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); B.win.bleInterface.net.tick();
    llego = await waitFor(esta(largo), 28000); mide('asoma ' + (v + 1));
    if (!llego) { nB.sinSalida(true); nB.setWifi(null); await sleep(20000); mide('fuera'); }
  }
  console.log('llego', llego);
  const [, tras] = m;
  const ok = alSalir && quedoFuera !== null && !tras.alcanza && tras.caido >= 3 && tras.repide === 0 && !!llego;
  if (!ok) console.log(logs.filter((l) => /\[A\]/.test(l)).slice(-30).join('\n'));
  console.log('LARGOAUSENTE ' + JSON.stringify({ prueba: 'largoausente', build: path.basename(buildDir), resultado: ok ? 'OK' : 'FALLO' }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FAIL ' + (e && e.stack)); process.exit(1); });
