// SEGURIDAD 07-12 (hueco 5): un vecino anuncia rutas FALSAS ('rt') y se traga lo que le llega (agujero negro, sin custodia). Antes la ruta
// anunciada se usaba mientras la refrescara: el mensaje no salía nunca por el puente bueno. Ahora una ruta que no entrega queda castigada
// un rato y se prueba otra ofrecida o se busca camino con difusión (sin cerrar caminos: pasado el castigo vuelve a valer).
// A ve a B y a X; B ve a C; X dice tener a C a 1 salto (mentira) y no entrega nada.
//  R1  el mensaje de A a C llega por B (segundos)                                                            (roja en la base)
//  R2  un anuncio con 1000 destinos no mete más de 128 rutas por ese vecino                                   (roja en la base)
// Uso: node rutafalsa.js <build>
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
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
const has = (p, t) => Array.from(p.win.document.querySelectorAll('#messages-container .message:not(.own)')).some((m) => m.textContent.indexOf(t) >= 0);
const contactOf = (p, name) => p.win.vaultLoadContacts().find((c) => c.name === name) || {};

(async () => {
  const radio = new Radio();
  const names = ['A', 'B', 'C', 'X'], nat = {}, P = {};
  const hx = { A: 'AA', B: 'BB', C: 'CC', X: 'EE' };
  names.forEach((n, i) => { const h = hx[n]; nat[n] = new NativePhone(n, [h, h, h, h, h, '0' + (i + 1)].join(':'), { readsContentFallback: true, mtu: 247, pace: [15, 15], retain: ['onPayloadReceived'], ioDelay: 25 }); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  async function pair(x, y) {
    const others = names.filter((n) => n !== x && n !== y);
    others.forEach((o) => radio.block(nat[x], nat[o]));
    P[x].win.bleInterface.togglePanel(); const ok = await addFound(P[x], y); P[x].win.bleInterface.togglePanel();
    await sleep(800);
    await openChatWith(P[x], y); await sendText(P[x], 'hola ' + y); await sleep(2500);
    for (let i = 0; i < 40 && !(contactOf(P[x], y).publicKey && contactOf(P[y], x).publicKey); i++) await sleep(500);
    await closeChat(P[x]);
    others.forEach((o) => radio.unblock(nat[x], nat[o]));
    return ok;
  }
  for (const [x, y] of [['A', 'B'], ['B', 'C'], ['A', 'C'], ['A', 'X']]) if (!(await pair(x, y))) { console.log('RUTAFALSA ' + JSON.stringify({ error: 'no empareja ' + x + y })); process.exit(1); }
  for (const n of names) P[n].win.bleInterface.setVisible(false);
  // alcance: A–B, A–X, B–C (y por ahora B–C cortado: A solo sabe de C por X)
  radio.block(nat.A, nat.C); radio.block(nat.X, nat.B); radio.block(nat.X, nat.C); radio.block(nat.B, nat.C);
  // X miente: anuncia C a 1 salto cada 3 s y se traga lo que va para otros (sin custodia)
  const XR = P.X.win.bleInterface.relay, xi = XR.intercept.bind(XR);
  XR.intercept = (p, raw, dev) => { if (p && p.to && String(p.to).toLowerCase() !== id('X') && p.type !== 'rt' && p.type !== 'rq' && p.type !== 'rp') return true; return xi(p, raw, dev); };
  let extra = null;
  const lie = () => { const dA = P.X.win.bleInterface._resolveDeviceIdForNexoId(id('A')); const rr = Object.assign({ [id('C')]: 1 }, extra || {}); if (dA) P.X.win.bleInterface._sendMessageNative(dA, JSON.stringify({ v: 1, type: 'rt', from: id('X'), r: rr, d: [], ts: Date.now() }), null).catch(() => {}); };
  XR._advertise = lie;
  const lieT = setInterval(lie, 3000);
  const viaX = () => { const rt = P.A.win.bleInterface.relay.routes.get(id('C')); return !!(rt && rt.via === id('X')); };
  for (let i = 0; i < 60 && !viaX(); i++) { lie(); await sleep(1000); }
  r.A_cree_ruta_por_X = viaX();
  radio.unblock(nat.B, nat.C);
  try { P.B.win.bleInterface._autoScanForKnownContacts(); } catch (e) {}
  const bVeC = () => P.B.win.bleInterface.relay.neighbors.has(id('C'));
  for (let i = 0; i < 60 && !bVeC(); i++) { if (i % 5 === 0) { try { P.B.win.bleInterface._autoScanForKnownContacts(); } catch (e) {} } await sleep(1000); }
  r.B_enlazado_con_C = bVeC();
  await sleep(4000);
  r.ruta_de_A_a_C_antes = (P.A.win.bleInterface.relay.routes.get(id('C')) || {}).via === id('X') ? 'X' : 'otra';
  // R1
  await openChatWith(P.A, 'C'); await sendText(P.A, 'SECRETO-por-B');
  const t0 = Date.now(); let got = false;
  for (let i = 0; i < 240 && !got; i++) { await sleep(500); got = (await P.C.win.vaultLoadMessages(id('A'))).some((m) => m.content === 'SECRETO-por-B'); }
  r.R1_llega = got; r.R1_segundos = Math.round((Date.now() - t0) / 100) / 10;
  r.X_se_trago = logs.filter((l) => /\[A\].*Enviando .* por nx/.test(l)).length;
  // R2
  extra = {}; for (let i = 0; i < 1000; i++) extra['nx' + (10000000 + i).toString(36).padStart(8, '0').slice(-8)] = 2;
  lie(); await sleep(3000);
  let porX = 0; P.A.win.bleInterface.relay.routes.forEach((rt) => { if (rt.via === id('X')) porX++; });
  r.R2_rutas_por_X = porX;
  clearInterval(lieT);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const ok = r.A_cree_ruta_por_X && r.B_enlazado_con_C && r.R1_llega && r.R2_rutas_por_X <= 129;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('RUTAFALSA ' + JSON.stringify(r));
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_rutafalsa.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_rutafalsa.txt'), logs.join('\n')); process.exit(1); });
