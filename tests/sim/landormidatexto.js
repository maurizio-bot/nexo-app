// F-169 (S23 3812, 24-12): un contacto en la misma Wi-Fi con la app DORMIDA. Contesta su teléfono (reto F-69) y no su app: lo que va en
// trozos y su nativo no confirma (una edición o una reacción larga; un texto largo a una versión anterior) se quedaba insistiendo por
// Wi-Fi aunque hubiera internet, y sin mandarle el toque. Sin Bluetooth entre los dos.
// Un caso por proceso:
// Desde la 3686 (F-37 y F-68) el teléfono de B guarda y confirma los trozos sin la app: el fallo queda con quien no lo hace.
//  tras     la Wi-Fi se conecta con la app de B ya dormida (la avala su teléfono): D1 la edición sale por internet · D2 se le toca
//  antes    la Wi-Fi se comprobó con la app despierta y luego se durmió: D1 y D2 igual
//  viejo    como «tras», con un texto largo; B despierta con lo del Wi-Fi esperándole: una sola copia
//  nuevo    B con una versión de hoy: se queda en el Wi-Fi y lo confirma su teléfono; al abrir el chat sí se le toca
//  sinnet   sin internet: no se cierra el Wi-Fi; al despertar B le llega por él
//  despierta la app de B contesta: la edición va por Wi-Fi, como siempre, y no se toca a nadie
//  D3 (tras, antes) Android mata a B y A se va: al abrir B lo recoge de internet, UNA vez · D4 A no lo da por fallido
// Uso: node landormidatexto.js <dir_build> [caso]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, wifi: null };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.map((u) => u + '/?p=' + name); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
function typeIn(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); }
function typeSend(p, t) { typeIn(p, t); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
async function bubbleMenu(p, msgId) {
  const el = $(p, '.message[data-msg-id="' + msgId + '"]');
  if (!el) return false;
  (el.querySelector('.msg-content') || el).dispatchEvent(new p.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  for (let i = 0; i < 20 && !$(p, '#nexo-msg-menu'); i++) await sleep(100);
  await sleep(150);
  return !!$(p, '#nexo-msg-menu');
}
function dismissMenu(p) { const m = $(p, '#nexo-msg-menu'); if (m) m.remove(); }
async function edit(p, msgId, text) {
  if (!(await bubbleMenu(p, msgId))) return false;
  const it = $(p, '#nexo-msg-menu .mm-edit'); if (!it) { dismissMenu(p); return false; }
  click(p.win, it); await sleep(300);
  typeSend(p, text); await sleep(600); return true;
}
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
async function ownWith(p, cid, re, ms) { let m = null; await waitFor(async () => !!(m = (await msgsOf(p, cid)).filter((x) => x._own && !x.hidden && re.test(String(x.content))).pop()), ms || 10000); return m; }
async function gotWith(p, cid, re, ms) { let m = null; await waitFor(async () => !!(m = (await msgsOf(p, cid)).filter((x) => !x._own && !x.hidden && re.test(String(x.content))).pop()), ms || 30000); return m; }

const CASO = process.argv[3];
const CASOS = ['tras', 'antes', 'viejo', 'nuevo', 'sinnet', 'despierta'];
const LARGO = 'cambio largo ' + 'lorem ipsum dolor sit amet '.repeat(24);
async function caso() {
  const r = { caso: CASO }, sinNet = CASO === 'sinnet', dormida = CASO !== 'despierta';
  const relay = new NostrRelay(); RELAYS = sinNet ? [] : [await relay.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, CASO === 'nuevo' ? {} : { sinTrozosDormida: true }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idB = B.win.bleInterface.localNexoId.toLowerCase(), idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) return Object.assign(r, { ok: false, error: 'no empareja' });
  await openChat(A, idB); typeSend(A, 'hola B');
  const e1 = await ownWith(A, idB, /hola B/), g1 = await gotWith(B, idA, /hola B/);
  if (!e1 || !g1) return Object.assign(r, { ok: false, error: 'no hablan' });
  await openChat(B, idA); typeSend(B, 'hola A'); if (!(await gotWith(A, idB, /hola A/))) return Object.assign(r, { ok: false, error: 'no contesta' });
  const net = A.win.bleInterface.net, lan = A.win.bleInterface.lan;
  if (!sinNet && await waitFor(() => net.canReach(idB), 40000) === null) return Object.assign(r, { ok: false, error: 'sin internet' });
  const toques = []; const wf = net.wakeFor.bind(net); net.wakeFor = (nx, why) => { toques.push(String(why || '')); return wf(nx, why); };
  const salio = []; const ns = net.send.bind(net); net.send = (nx, c, o) => { if (String(nx).toLowerCase() === idB) salio.push(String(c)); return ns(nx, c, o); };
  const duerme = () => {
    nB.setAppActive(false); nB.setFrozen(true); if (!sinNet) relay.sleepTag('p=B');
    const bi = B.win.bleInterface; B.win.clearInterval(bi._supervisorTimer); bi._supervisorTimer = null;
  };
  const wifi = async () => { nA.setWifi('casa'); nB.setWifi('casa'); return waitFor(() => lan.canReach(idB), 60000); };
  nB.setBt(false); await sleep(1500);
  if (CASO === 'antes' || !dormida) { r.wifi_s = await wifi(); if (dormida) { await sleep(1500); duerme(); } } else { duerme(); await sleep(500); r.wifi_s = await wifi(); }
  if (r.wifi_s === null) return Object.assign(r, { ok: false, error: 'sin Wi-Fi' });
  await sleep(1000); toques.length = 0;
  if (CASO === 'nuevo') { await openChat(A, idB); r.toque_al_abrir = toques.length; }
  const lan0 = nA.stats.lanOut || 0;
  let id;
  const mios = async () => (await msgsOf(A, idB)).filter((m) => m._own);
  if (CASO === 'viejo') { typeSend(A, LARGO); id = ((await ownWith(A, idB, /cambio largo/)) || {}).msgId; }
  else { if (!(await edit(A, e1.msgId, LARGO))) return Object.assign(r, { ok: false, error: 'no edita' }); await waitFor(async () => !!(id = ((await mios()).filter((m) => m.hidden && /"act":"edit"/.test(String(m.content))).pop() || {}).msgId), 5000); }
  if (!id) return Object.assign(r, { ok: false, error: 'no salió' });
  const porNet = () => salio.some((c) => c.indexOf(id) >= 0);
  const T1 = Date.now();
  const suyo = async (P) => { const l = await msgsOf(P, idA); return CASO === 'viejo' ? l.filter((m) => !m._own && /cambio largo/.test(String(m.content))).length : l.filter((m) => !m._own && !m.hidden && /cambio largo/.test(String(m.content))).length; };
  if (CASO === 'despierta') {
    r.llega_s = await waitFor(async () => (await suyo(B)) === 1, 20000); r.lan = (nA.stats.lanOut || 0) - lan0; r.net = porNet(); r.toques = toques.length;
    r.ok = r.llega_s !== null && r.lan > 0 && !r.net && r.toques === 0; return r;
  }
  if (sinNet) {
    await sleep(15000); r.sigue_wifi = lan.canReach(idB) === true && (nA.stats.lanOut || 0) > lan0;
    nB.setFrozen(false); nB.setAppActive(true); { const bi = B.win.bleInterface; bi._supervisorTimer = B.win.setInterval(() => bi._runSupervisorCycle(), bi._supervisorIntervalMs); }
    r.llega_s = await waitFor(async () => (await suyo(B)) === 1, 60000);
    r.ok = r.sigue_wifi && r.llega_s !== null; return r;
  }
  if (CASO === 'nuevo') {
    r.confirmado_s = await waitFor(async () => /delivered|read/.test(String(((await mios()).find((m) => m.msgId === id) || {}).status)), 20000);
    r.net = porNet(); r.disco = (nB.bgInbox || []).length;
    r.ok = r.toque_al_abrir > 0 && r.confirmado_s !== null && !r.net && r.disco > 0; return r;
  }
  r.D1_internet_s = await waitFor(porNet, 20000);
  r.D2_toque_s = await waitFor(() => toques.length > 0, Math.max(500, 20000 - (Date.now() - T1)));
  // D4: el toque puede tardar más que los reintentos (~11 s): se mira durante 25 s que no quede como fallido ni un instante
  const vistos = new Set(); for (let i = 0; i < 100; i++) { vistos.add(((await mios()).find((m) => m.msgId === id) || {}).status); await sleep(250); }
  r.D4_estado = vistos.has('failed') ? 'failed' : Array.from(vistos).join('>');
  if (CASO === 'viejo') {
    relay.wakeTag('p=B'); relay.dropAll(); nB.setFrozen(false); nB.setAppActive(true); { const bi = B.win.bleInterface; bi._supervisorTimer = B.win.setInterval(() => bi._runSupervisorCycle(), bi._supervisorIntervalMs); }
    r.D3_esta_s = await waitFor(async () => (await suyo(B)) > 0, 40000); await sleep(8000); r.D3_copias = await suyo(B);
    r.ok = r.D1_internet_s !== null && r.D2_toque_s !== null && r.D3_esta_s !== null && r.D3_copias === 1 && r.D4_estado !== 'failed';
    return r;
  }
  B.win.close(); nB.frozenQ = []; nB.destroyActivity(); nB.setFrozen(false); nB.frozenQ = [];
  A.win.close(); nA.setWifi(null); nA.destroyActivity(); radio.phones = radio.phones.filter((p) => p !== nA);
  await sleep(1000); relay.wakeTag('p=B'); nB.setAppActive(true); nB.load(); B = await boot('B', nB);
  r.D3_esta_s = await waitFor(async () => (await suyo(B)) > 0, 30000); await sleep(1500); r.D3_copias = await suyo(B);
  r.ok = r.D1_internet_s !== null && r.D2_toque_s !== null && r.D3_esta_s !== null && r.D3_copias === 1 && r.D4_estado !== 'failed';
  return r;
}
if (CASO) {
  caso().catch((e) => ({ caso: CASO, ok: false, error: String(e && e.stack || e) })).then((r) => {
    fs.writeFileSync(path.join(__dirname, 'last_logs_landormidatexto_' + CASO + '.txt'), logs.join('\n'));
    console.log('CASO ' + JSON.stringify(r)); process.exit(0);
  });
} else {
  // casos independientes: de tres en tres
  const { execFile } = require('child_process'), casos = [], cola = CASOS.map((c, i) => [c, i]);
  const uno = ([c, i]) => new Promise((fin) => execFile(process.execPath, [__filename, buildDir, c], { encoding: 'utf8', timeout: 240000, maxBuffer: 1 << 26 }, (e, o) => {
    const m = /CASO (\{.*\})/.exec(String(o || '')); casos[i] = m ? JSON.parse(m[1]) : { caso: c, ok: false, error: 'sin salida: ' + String(o || '').slice(-200) }; fin();
  }));
  const sigue = async () => { while (cola.length) await uno(cola.shift()); };
  Promise.all([sigue(), sigue(), sigue()]).then(() => {
    const ok = casos.every((c) => c.ok);
    console.log('LANDORMIDATEXTO ' + JSON.stringify({ prueba: 'landormidatexto', build: path.basename(buildDir), casos, resultado: ok ? 'OK' : 'FALLO' }));
    process.exit(ok ? 0 : 1);
  });
}
