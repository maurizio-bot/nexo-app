// F-101 (dueño 23-12): CARGA de relés: muchas altas y mensajes de golpe (EDC, o el día que se cae otra app). En el CI, en pequeño; para medir, con más.
// 3 relés locales «públicos» (tardan en abrir, 5 eventos/s por conexión, 128 KB/s, uno pide identificarse) con un TOPE del servidor entero
// (CAP eventos/s: los de más, «rate-limited»), en otro proceso; N clientes ligeros (se conectan, se identifican, se suscriben y publican
// sobres sin contenido), en otro; y dos apps de verdad, A y B, solo por internet. Nunca contra relés ajenos.
//  S0 sin carga · S1 altas: los N entran en 10 s · S2 mensajes de golpe: los N publican 1 cada 2 s · S3 un relé cae 10 s y vuelven todos a la vez
//  En cada tramo A manda a B TXT textos (uno cada segundo). Se anota ✓✓, lo que tarda en llegar (mediana y peor), cuántas veces sale cada
//  sobre y cuánto pasan A y B sin relé.
//  FALLO si 120 s después del último tramo falta un texto en B o un ✓✓ en A, o si B guarda uno repetido.
// Uso: node cargarele.js <dir_build> [--n=60] [--cap=30] [--txt=6] (o CARGA_N, CARGA_CAP y CARGA_TXT, para medir con zona.js)
'use strict';
const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { NostrRelay } = require('./nostr_relay');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(a.indexOf('=') + 1) : process.env['CARGA_' + k.toUpperCase()] || d; };
const N = Number(arg('n', 60)), CAP = Number(arg('cap', 30)), TXT = Number(arg('txt', 6));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- proceso de los relés ----
async function hijoReles() {
  const tope = () => { let seg = 0, n = 0; return () => { const s = Math.floor(Date.now() / 1000); if (s !== seg) { seg = s; n = 0; } return ++n > CAP ? 'rate-limited: servidor ocupado' : null; }; };
  const mk = (i) => new NostrRelay({ connectDelayMs: [600, 1200, 2000][i], latencyMs: 150, rateLimit: { perSec: 5, burst: 10 }, bwBps: 128 * 1024, authRequired: i === 1, refuse: tope() });
  const rs = [0, 1, 2].map(mk), urls = [], puertos = []; for (const x of rs) { const u = await x.start(); urls.push(u); puertos.push(Number(u.split(':').pop())); }
  process.on('message', async (m) => {
    if (m.op === 'cae') { const v = rs[m.i]; await v.stop(); const o = v.opts; setTimeout(async () => { const w = new NostrRelay(o); w.events = v.events; w.origen = v.origen; w.stats = v.stats; await w.start(puertos[m.i]); rs[m.i] = w; process.send({ op: 'vuelve' }); }, m.ms); }
    if (m.op === 'cuenta') {
      const de = {}; rs.forEach((x) => (x.origen || new Map()).forEach((o) => { const t = (/[?]p=([^&]+)/.exec(o.tag) || [])[1] || 'carga'; de[t] = (de[t] || 0) + 1; }));
      process.send({ op: 'cuenta', de, reles: rs.map((x) => ({ conex: x.wss.clients.size, pub: x.stats.published, limit: x.stats.rateLimited || 0, ocupado: x.stats.rejected.filter((s) => /ocupado/.test(s)).length })) });
    }
  });
  process.send({ op: 'urls', urls });
}

// ---- proceso de los clientes ligeros ----
async function hijoClientes() {
  const WebSocket = require('ws'), { pathToFileURL } = require('url'), deps = path.join(__dirname, '.deps/node_modules');
  const { schnorr } = await import(pathToFileURL(path.join(deps, '@noble/curves/secp256k1.js')).href), { sha256 } = await import(pathToFileURL(path.join(deps, '@noble/hashes/sha2.js')).href), { bytesToHex } = await import(pathToFileURL(path.join(deps, '@noble/hashes/utils.js')).href);
  const urls = JSON.parse(arg('urls', '[]')), azar = (n) => Math.floor(Math.random() * n), cl = [], st = { abiertas: 0, cerradas: 0, si: 0, no: 0 };
  const firma = (c, kind, tags, content) => { const ev = { pubkey: c.pub, created_at: Math.floor(Date.now() / 1000), kind, tags, content }; const h = sha256(new TextEncoder().encode(JSON.stringify([0, ev.pubkey, ev.created_at, kind, tags, content]))); ev.id = bytesToHex(h); ev.sig = bytesToHex(schnorr.sign(h, c.sk)); return ev; };
  const abre = (c, u) => { const ws = new WebSocket(u + '/?p=carga'); c.ws.set(u, ws);
    const pide = () => ws.readyState === 1 && ws.send(JSON.stringify(['REQ', 's', { kinds: [1059], '#p': [c.pub], since: Math.floor(Date.now() / 1000) - 60 }]));
    ws.on('open', () => { st.abiertas++; pide(); });
    ws.on('message', (d) => { let m; try { m = JSON.parse(String(d)); } catch (e) { return; } if (m[0] === 'AUTH') { ws.send(JSON.stringify(['AUTH', firma(c, 22242, [['relay', u], ['challenge', m[1]]], '')])); setTimeout(pide, 400); } if (m[0] === 'OK') { if (m[2]) st.si++; else st.no++; } });
    ws.on('error', () => {}); ws.on('close', () => { st.cerradas++; if (!c.fin) setTimeout(() => abre(c, u), 500 + azar(1500)); }); }; // vuelven casi todos a la vez
  let habla = null;
  process.on('message', (m) => {
    if (m.op === 'entran') for (let i = 0; i < N; i++) { const sk = schnorr.utils.randomSecretKey ? schnorr.utils.randomSecretKey() : schnorr.utils.randomPrivateKey(); const c = { sk, pub: bytesToHex(schnorr.getPublicKey(sk)), ws: new Map() }; cl.push(c); setTimeout(() => urls.forEach((u) => abre(c, u)), azar(m.ms)); }
    if (m.op === 'habla') habla = setInterval(() => { for (let k = 0; k < Math.max(1, Math.round(N / 20)); k++) { const c = cl[azar(cl.length)], a = cl[azar(cl.length)]; const ev = JSON.stringify(['EVENT', firma(c, 1059, [['p', a.pub], ['expiration', String(Math.floor(Date.now() / 1000) + 600)]], 'x'.repeat(700))]); c.ws.forEach((ws) => { if (ws.readyState === 1) ws.send(ev); }); } }, 100);
    if (m.op === 'calla') { clearInterval(habla); habla = null; }
    if (m.op === 'cuenta') process.send(Object.assign({ op: 'cuenta', vivas: cl.reduce((n, c) => n + Array.from(c.ws.values()).filter((w) => w.readyState === 1).length, 0) }, st));
  });
  process.send({ op: 'listo' });
}
if (arg('hijo')) process.on('disconnect', () => process.exit(0)); // sin padre, fuera
if (arg('hijo') === 'reles') { hijoReles(); return; }
if (arg('hijo') === 'clientes') { hijoClientes(); return; }

const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let CFG = { pubs: [], own: [] };
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = CFG.pubs.map((u) => u + '/?p=' + name); win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = CFG.own; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function sendFile(p, name, bytes, seed) {
  const b = Buffer.alloc(bytes); let x = seed; for (let i = 0; i < b.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x & 255; }
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(100);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
  return b;
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms, every) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(every || 100); } return null; }
function shutdown(p) {
  try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {}
  try { clearInterval(p.win.bleInterface.net._timer); } catch (e) {}
  p.win.close(); p.native.destroyActivity();
}
const net = (p) => p.win.bleInterface.net;
const sees = (p, nx) => !!(net(p) && net(p).canReach(nx));
// conexiones con la suscripción del buzón (públicas y la propia)
const subs = (p) => { const o = { pub: 0, own: 0, open: 0 }; net(p).relays.forEach((r, u) => { if (!r.open || r.gw) return; if (CFG.own.indexOf(u) >= 0) { if (r.sub) o.own++; return; } o.open++; if (r.sub) o.pub++; }); return o; };
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const una = (h, op, msg) => new Promise((ok) => { const f = (m) => { if (m.op === op) { h.removeListener('message', f); ok(m); } }; h.on('message', f); if (msg) h.send(msg); });

(async () => {
  const r = { prueba: 'cargarele', n: N, cap: CAP, txt: TXT, tramos: {} };
  const hijo = (t, extra) => fork(__filename, [buildDir, '--hijo=' + t, '--n=' + N, '--cap=' + CAP].concat(extra || []), { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const R = hijo('reles'), { urls } = await una(R, 'urls'); CFG.pubs = urls;
  const C = hijo('clientes', ['--urls=' + JSON.stringify(urls)]); await una(C, 'listo');
  const acaba = (cod) => { try { R.kill(); C.kill(); } catch (e) {} process.exit(cod); };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB), idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const par = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (par) { await openChatWith(A, 'B'); sendText(A, 'hola B'); }
  r.en_linea_s = par ? await waitFor(() => sees(A, idB) && sees(B, idA), 40000) : null;
  if (r.en_linea_s === null) { r.resultado = 'FALLO'; r.error = par ? 'no se ven por internet' : 'no empareja'; console.log('CARGARELE ' + JSON.stringify(r)); acaba(1); return; }
  radio.block(nA, nB); // desde aquí, solo internet
  const sinRele = { A: 0, B: 0 }, mira = setInterval(() => { [A, B].forEach((p) => { if (!subs(p).open) sinRele[p.name] += 0.5; }); }, 500);
  const sale = new Map(), llega = new Map(); // texto → cuándo
  const oye = setInterval(async () => { try { const now = Date.now(); (await B.win.vaultLoadMessages(idA)).forEach((m) => { if (sale.has(m.content) && !llega.has(m.content)) llega.set(m.content, now); }); } catch (e) {} }, 250);
  const manda = async (t) => { for (let i = 0; i < TXT; i++) { const x = t + ' ' + i; sale.set(x, Date.now()); sendText(A, x); await sleep(1000); } };
  let antes = await una(R, 'cuenta', { op: 'cuenta' });
  const tramo = async (t, pasa) => {
    const s0 = Object.assign({}, sinRele); if (pasa) await pasa(); await manda(t); await sleep(8000);
    const c = await una(R, 'cuenta', { op: 'cuenta' }); r.tramos[t] = { reles: c.reles, sobres_A: (c.de.A || 0) - (antes.de.A || 0), sobres_B: (c.de.B || 0) - (antes.de.B || 0), sin_rele_s: [sinRele.A - s0.A, sinRele.B - s0.B], clientes: await una(C, 'cuenta', { op: 'cuenta' }) }; antes = c;
  };
  await tramo('S0');
  await tramo('S1', () => C.send({ op: 'entran', ms: 10000 }));
  await tramo('S2', () => C.send({ op: 'habla' }));
  await tramo('S3', () => R.send({ op: 'cae', i: 0, ms: 10000 }));
  C.send({ op: 'calla' });
  const listo = async () => { const own = (await A.win.vaultLoadMessages(idB)).filter((m) => sale.has(m.content)); return llega.size === sale.size && own.filter((m) => /delivered|read/.test(m.status)).length === sale.size; };
  r.todo_a_los_s = await waitFor(listo, 120000, 500); clearInterval(oye); clearInterval(mira);
  const enB = (await B.win.vaultLoadMessages(idA)).map((m) => m.content).filter((x) => sale.has(x)), enA = (await A.win.vaultLoadMessages(idB)).filter((m) => sale.has(m.content));
  Object.keys(r.tramos).forEach((t) => { const l = Array.from(sale.keys()).filter((x) => x.startsWith(t + ' ')), d = l.filter((x) => llega.has(x)).map((x) => llega.get(x) - sale.get(x)); Object.assign(r.tramos[t], { llegan: d.length + '/' + l.length, mediana_ms: median(d), peor_ms: d.length ? Math.max(...d) : null, sin_dos_palomitas: enA.filter((m) => m.content.startsWith(t + ' ') && !/delivered|read/.test(m.status)).length }); });
  r.repetidos = enB.length - new Set(enB).size; r.faltan = sale.size - new Set(enB).size;
  r.resultado = r.todo_a_los_s !== null && !r.repetidos && !r.faltan ? 'OK' : 'FALLO';
  console.log('CARGARELE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_cargarele.txt'), JSON.stringify(r) + '\n' + logs.join('\n')); // también en verde: es una medida
  acaba(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CARGARELE ' + JSON.stringify({ prueba: 'cargarele', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
