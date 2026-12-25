// F-101 (dueño 23-12): CARGA de relés: muchas altas y mensajes de golpe (EDC, o el día que se cae otra app). En el CI, en pequeño; para medir, con más.
// 3 relés locales «públicos» (tardan en abrir, 5 eventos/s por conexión, 128 KB/s, uno pide identificarse) con un TOPE del servidor entero
// (CAP eventos/s: los de más, «rate-limited»), en otro proceso; N clientes ligeros (se conectan, se identifican, se suscriben y publican
// sobres sin contenido), en otro; y dos apps de verdad, A y B, solo por internet. Nunca contra relés ajenos.
//  S0 sin carga · S1 altas: los N entran en 10 s · S2 mensajes de golpe: los N publican 1 cada 2 s · S3 un relé cae 10 s y vuelven todos a la vez
//  En cada tramo A manda a B TXT textos (uno cada segundo). Se anota ✓✓, lo que tarda en llegar (mediana y peor), cuántas veces sale cada
//  sobre y cuánto pasan A y B sin relé.
//  FALLO si 120 s después del último tramo falta un texto en B o un ✓✓ en A, o si B guarda uno repetido.
//  GENTE > 0 (solo para medir, nunca en el CI de cada subida): además, desde S2, esos clientes suben a la vez un archivo de GKB cada uno,
//  trozo a trozo (kind 1064, 40 KB), cada trozo a un relé, y ante un «no» o un silencio de 15 s esperan y lo repiten en el siguiente.
// Uso: node cargarele.js <dir_build> [--n=60] [--cap=30] [--txt=6] [--kb=0] [--gente=0] [--gkb=300] (o CARGA_N, CARGA_CAP, CARGA_TXT, CARGA_KB, CARGA_GENTE y CARGA_GKB, para medir con zona.js)
'use strict';
const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');
const { NostrRelay } = require('./nostr_relay');
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(a.indexOf('=') + 1) : process.env['CARGA_' + k.toUpperCase()] || d; };
const N = Number(arg('n', 60)), CAP = Number(arg('cap', 30)), TXT = Number(arg('txt', 6)), KB = Number(arg('kb', 0)), GENTE = Number(arg('gente', 0)), GKB = Number(arg('gkb', 300)), HABLA = arg('habla', '1') !== '0'; // kb > 0: además, un archivo de esos KB por tramo (buzón de archivos)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- un proceso por relé (24-12: los tres en uno se ahogaban con 1000 clientes y la medida era la del simulador) ----
async function hijoRele() {
  const i = Number(arg('i', 0)); let seg = 0, n = 0, ocupado = 0;
  const tope = () => { const s = Math.floor(Date.now() / 1000); if (s !== seg) { seg = s; n = 0; } if (++n > CAP) { ocupado++; return 'rate-limited: servidor ocupado'; } return null; };
  let x = new NostrRelay({ connectDelayMs: [600, 1200, 2000][i], latencyMs: 150, rateLimit: { perSec: 5, burst: 10 }, bwBps: 128 * 1024, authRequired: i === 1, refuse: tope });
  // lo que tarda en atender: si el proceso se ahoga, la medida es del simulador y no de la app (se dice en el resultado)
  let ahogo = 0, t = Date.now(); setInterval(() => { const a = Date.now(); ahogo = Math.max(ahogo, a - t - 100); t = a; }, 100);
  const url = await x.start(), puerto = Number(url.split(':').pop());
  process.on('message', async (m) => {
    if (m.op === 'cae') { const v = x; await v.stop(); setTimeout(async () => { const w = new NostrRelay(v.opts); w.events = v.events; w.origen = v.origen; w.stats = v.stats; await w.start(puerto); x = w; }, m.ms); }
    if (m.op === 'cuenta') { const de = {}; (x.origen || new Map()).forEach((o) => { const q = (/[?]p=([^&]+)/.exec(o.tag) || [])[1] || 'carga'; de[q] = (de[q] || 0) + 1; }); process.send({ op: 'cuenta', de, conex: x.wss.clients.size, pub: x.stats.published, limit: x.stats.rateLimited || 0, ocupado, ahogo_ms: ahogo }); ahogo = 0; }
  });
  process.send({ op: 'url', url });
}

// ---- proceso de los clientes ligeros ----
async function hijoClientes() {
  const WebSocket = require('ws'), { pathToFileURL } = require('url'), deps = path.join(__dirname, '.deps/node_modules');
  const { schnorr } = await import(pathToFileURL(path.join(deps, '@noble/curves/secp256k1.js')).href), { sha256 } = await import(pathToFileURL(path.join(deps, '@noble/hashes/sha2.js')).href), { bytesToHex } = await import(pathToFileURL(path.join(deps, '@noble/hashes/utils.js')).href);
  const urls = JSON.parse(arg('urls', '[]')), azar = (n) => Math.floor(Math.random() * n), cl = [], st = { abiertas: 0, cerradas: 0, si: 0, no: 0, trozos: 0, trozos_no: 0, archivos: 0 }, espera = new Map(); // espera: id del trozo → qué hacer con su OK
  const firma = (c, kind, tags, content) => { const ev = { pubkey: c.pub, created_at: Math.floor(Date.now() / 1000), kind, tags, content }; const h = sha256(new TextEncoder().encode(JSON.stringify([0, ev.pubkey, ev.created_at, kind, tags, content]))); ev.id = bytesToHex(h); ev.sig = bytesToHex(schnorr.sign(h, c.sk)); return ev; };
  const abre = (c, u) => { const ws = new WebSocket(u + '/?p=carga'); c.ws.set(u, ws);
    const pide = () => ws.readyState === 1 && ws.send(JSON.stringify(['REQ', 's', { kinds: [1059], '#p': [c.pub], since: Math.floor(Date.now() / 1000) - 60 }]));
    ws.on('open', () => { st.abiertas++; pide(); });
    ws.on('message', (d) => { let m; try { m = JSON.parse(String(d)); } catch (e) { return; } if (m[0] === 'AUTH') { ws.send(JSON.stringify(['AUTH', firma(c, 22242, [['relay', u], ['challenge', m[1]]], '')])); setTimeout(pide, 400); } if (m[0] === 'OK') { if (m[2]) st.si++; else st.no++; const w = espera.get(m[1]); if (w) { espera.delete(m[1]); w(m[2] === true); } } });
    ws.on('error', () => {}); ws.on('close', () => { st.cerradas++; if (!c.fin) setTimeout(() => abre(c, u), 500 + azar(1500)); }); }; // vuelven casi todos a la vez
  const duerme = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const subeArchivo = async (c, kb, k) => {
    const nt = Math.ceil(kb / 40);
    for (let i = 0; i < nt; i++) {
      const ev = firma(c, 1064, [['expiration', String(Math.floor(Date.now() / 1000) + 3600)]], i + ':' + 'x'.repeat(Math.ceil(Math.min(40, kb - i * 40) * 1024 * 4 / 3)));
      for (let v = 0; ; v++) {
        const ws = c.ws.get(urls[(k + i + v) % urls.length]);
        const si = ws && ws.readyState === 1 && await new Promise((ok) => { const t = setTimeout(() => { espera.delete(ev.id); ok(false); }, 15000); espera.set(ev.id, (x) => { clearTimeout(t); ok(x); }); ws.send(JSON.stringify(['EVENT', ev])); });
        if (si) { st.trozos++; break; }
        st.trozos_no++; await duerme(Math.min(20000, 2000 * 2 ** Math.min(v, 4)) * (0.5 + Math.random() / 2));
      }
    }
    st.archivos++;
  };
  let habla = null;
  process.on('message', (m) => {
    if (m.op === 'entran') for (let i = 0; i < N; i++) { const sk = schnorr.utils.randomSecretKey ? schnorr.utils.randomSecretKey() : schnorr.utils.randomPrivateKey(); const c = { sk, pub: bytesToHex(schnorr.getPublicKey(sk)), ws: new Map() }; cl.push(c); setTimeout(() => urls.forEach((u) => abre(c, u)), azar(m.ms)); }
    if (m.op === 'habla') habla = setInterval(() => { for (let k = 0; k < Math.max(1, Math.round(N / 20)); k++) { const c = cl[azar(cl.length)], a = cl[azar(cl.length)]; const ev = JSON.stringify(['EVENT', firma(c, 1059, [['p', a.pub], ['expiration', String(Math.floor(Date.now() / 1000) + 600)]], 'x'.repeat(700))]); c.ws.forEach((ws) => { if (ws.readyState === 1) ws.send(ev); }); } }, 100);
    if (m.op === 'suben') cl.slice(0, m.gente).forEach((c, k) => subeArchivo(c, m.kb, k));
    if (m.op === 'calla') { clearInterval(habla); habla = null; }
    if (m.op === 'cuenta') process.send(Object.assign({ op: 'cuenta', vivas: cl.reduce((n, c) => n + Array.from(c.ws.values()).filter((w) => w.readyState === 1).length, 0) }, st));
  });
  process.send({ op: 'listo' });
}
if (arg('hijo')) process.on('disconnect', () => process.exit(0)); // sin padre, fuera
if (arg('hijo') === 'rele') { hijoRele(); return; }
if (arg('hijo') === 'clientes') { hijoClientes(); return; }
// CARGA_VARIAS=60:30:20,300:60:100 (n:cap:gente[:0 = solo suben, nadie habla]): varias medidas a la vez en una sola corrida, cada una con sus relés; si se ahogan, simulador_ahogado_ms lo dice
if (process.env.CARGA_VARIAS) {
  Promise.all(process.env.CARGA_VARIAS.split(',').map((v) => new Promise((ok) => {
    const [n, cap, gente, habla] = v.split(':'), out = process.env.CARGA_OUT ? { CARGA_OUT: process.env.CARGA_OUT + '_' + v.replace(/:/g, '_') } : {};
    fork(__filename, process.argv.slice(2), { env: Object.assign({}, process.env, { CARGA_VARIAS: '', CARGA_N: n, CARGA_CAP: cap, CARGA_GENTE: gente || '0', CARGA_HABLA: habla || '1' }, out) }).on('exit', (c) => ok(c));
  }))).then((l) => process.exit(l.every((c) => c === 0) ? 0 : 1));
  return;
}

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
  const hijo = (t, extra) => fork(__filename, [buildDir, '--hijo=' + t].concat(extra || [], ['--n=' + N, '--cap=' + CAP]), { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const RS = [0, 1, 2].map((i) => hijo('rele', ['--i=' + i])), urls = []; for (const h of RS) urls.push((await una(h, 'url')).url); CFG.pubs = urls;
  const cuentaR = async () => { const l = await Promise.all(RS.map((h) => una(h, 'cuenta', { op: 'cuenta' }))), de = {}; l.forEach((x) => { Object.keys(x.de).forEach((k) => { de[k] = (de[k] || 0) + x.de[k]; }); delete x.de; delete x.op; }); return { de, reles: l }; };
  // los clientes, repartidos en procesos de 250 como mucho
  const NC = Math.max(1, Math.ceil(N / 250)), CS = []; for (let i = 0; i < NC; i++) { const h = hijo('clientes', ['--urls=' + JSON.stringify(urls), '--n=' + Math.round(N / NC)]); await una(h, 'listo'); CS.push(h); }
  const C = { send: (m) => CS.forEach((h) => h.send(m)) }, cuentaC = async () => (await Promise.all(CS.map((h) => una(h, 'cuenta', { op: 'cuenta' })))).reduce((a, x) => { Object.keys(x).forEach((k) => { if (k !== 'op') a[k] = (a[k] || 0) + x[k]; }); return a; }, {});
  const acaba = (cod) => { try { RS.forEach((h) => h.kill()); CS.forEach((h) => h.kill()); } catch (e) {} process.exit(cod); };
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
  const archivos = {}; // tramo → { sale, llega }: un archivo por el buzón de los relés
  const mandaArchivo = async (t) => { const nom = 'carga_' + t + '.bin'; archivos[t] = { nom, sale: Date.now(), llega: 0 }; await sendFile(A, nom, KB * 1024, 7 + t.charCodeAt(1)); };
  const oyeA = KB ? setInterval(async () => { try { const l = await B.win.vaultLoadMessages(idA); Object.values(archivos).forEach((a) => { if (!a.llega && l.some((m) => m.attachmentType && JSON.stringify(m.attachmentMeta || {}).includes(a.nom) && (m.attachmentPayload || nB.files.get(m.attachmentRef)))) a.llega = Date.now(); }); } catch (e) {} }, 500) : null;
  const manda = async (t) => { for (let i = 0; i < TXT; i++) { const x = t + ' ' + i; sale.set(x, Date.now()); sendText(A, x); await sleep(1000); } };
  let antes = await cuentaR();
  const tramo = async (t, pasa) => {
    const s0 = Object.assign({}, sinRele); if (pasa) await pasa(); if (KB) await mandaArchivo(t); await manda(t); await sleep(8000);
    const c = await cuentaR(); r.tramos[t] = { reles: c.reles, sobres_A: (c.de.A || 0) - (antes.de.A || 0), sobres_B: (c.de.B || 0) - (antes.de.B || 0), sin_rele_s: [sinRele.A - s0.A, sinRele.B - s0.B], clientes: await cuentaC() }; antes = c;
  };
  await tramo('S0');
  await tramo('S1', () => C.send({ op: 'entran', ms: 10000 }));
  if (GENTE > N) throw new Error('GENTE no puede pasar de N');
  let suben = null; // segundos desde S2 hasta que toda la gente tiene su archivo arriba
  await tramo('S2', () => { if (HABLA) C.send({ op: 'habla' }); suben = waitFor(async () => (await cuentaC()).archivos === GENTE, GENTE ? 480000 : 0, 1000); CS.forEach((h, i) => { const g = Math.floor((GENTE + i) / NC); if (g) h.send({ op: 'suben', gente: g, kb: GKB }); }); });
  await tramo('S3', () => RS[0].send({ op: 'cae', ms: 10000 }));
  C.send({ op: 'calla' });
  const listo = async () => { const own = (await A.win.vaultLoadMessages(idB)).filter((m) => sale.has(m.content)); return llega.size === sale.size && own.filter((m) => /delivered|read/.test(m.status)).length === sale.size; };
  r.todo_a_los_s = await waitFor(listo, 120000, 500);
  if (KB) { r.archivos_todos_a_los_s = await waitFor(async () => Object.values(archivos).every((a) => a.llega), 300000, 500); clearInterval(oyeA); r.archivos_s = {}; Object.keys(archivos).forEach((t) => { r.archivos_s[t] = archivos[t].llega ? Math.round((archivos[t].llega - archivos[t].sale) / 100) / 10 : null; }); }
  if (GENTE) { let c; r.gente = GENTE; r.gente_kb = GKB; r.gente_todos_a_los_s = await suben; c = await cuentaC(); r.habla = HABLA; r.gente_archivos = c.archivos; r.gente_trozos = [c.trozos, c.trozos_no]; } // [guardados, repetidos]
  clearInterval(oye); clearInterval(mira);
  const enB = (await B.win.vaultLoadMessages(idA)).map((m) => m.content).filter((x) => sale.has(x)), enA = (await A.win.vaultLoadMessages(idB)).filter((m) => sale.has(m.content));
  Object.keys(r.tramos).forEach((t) => { const l = Array.from(sale.keys()).filter((x) => x.startsWith(t + ' ')), d = l.filter((x) => llega.has(x)).map((x) => llega.get(x) - sale.get(x)); Object.assign(r.tramos[t], { llegan: d.length + '/' + l.length, mediana_ms: median(d), peor_ms: d.length ? Math.max(...d) : null, sin_dos_palomitas: enA.filter((m) => m.content.startsWith(t + ' ') && !/delivered|read/.test(m.status)).length }); });
  r.simulador_ahogado_ms = Math.max(...Object.values(r.tramos).flatMap((t) => t.reles.map((x) => x.ahogo_ms))); // > 2000: la medida ya no es de la app
  r.repetidos = enB.length - new Set(enB).size; r.faltan = sale.size - new Set(enB).size;
  r.resultado = r.todo_a_los_s !== null && !r.repetidos && !r.faltan && (!KB || r.archivos_todos_a_los_s !== null) && (!GENTE || r.gente_todos_a_los_s !== null) ? 'OK' : 'FALLO';
  console.log('CARGARELE ' + JSON.stringify(r)); if (process.env.CARGA_OUT) { fs.writeFileSync(process.env.CARGA_OUT, JSON.stringify(r, null, 1)); fs.writeFileSync(process.env.CARGA_OUT + '.txt', logs.join('\n')); } // en verde ci.js no enseña las cifras
  if (r.resultado !== 'OK') fs.writeFileSync(path.join(__dirname, 'last_logs_cargarele.txt'), logs.join('\n'));
  acaba(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CARGARELE ' + JSON.stringify({ prueba: 'cargarele', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
