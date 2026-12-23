// F-73 (22-12): lo recibido con la app dormida o cerrada (con su ✓✓ ya dada) se borraba del disco al dárselo a la app, antes de que ella lo
// guardara: si moría en ese momento, se perdía. Ahora el nativo lo borra cuando la app dice que ya lo guardó (rxGuardado).
//  R (internet, netBgDrain): B recoge 3 textos y muere sin guardar nada → al abrirse otra vez, sin relés ni A, están en el chat.
//  C (buzón de Bluetooth/Wi-Fi con la app cerrada): igual, al entregarlos al abrir.
//  D: muere ya descifrado (su clave se gastó) y sin guardar: la sincronía con el otro lo trae, aunque tenga su ✓✓.
//  P: solo llegó el puntero de un archivo del buzón de relés y no se puede bajar; el nativo lo suelta y la app muere: al volver los relés, el archivo llega.
//  L: guardados, el disco del nativo queda vacío (no se entregan otra vez) y no hay repetidos en el chat.
// Uso: node guardadonativo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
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
// La app muere en un punto exacto: desde ahí nada de lo que pida al nativo se hace (ni guardar ni confirmar)
function mortal(native, pl) {
  const vida = native.vida = { muerta: false, alGuardar: native.moriraAlGuardar };
  Object.keys(pl).forEach((k) => {
    if (typeof pl[k] !== 'function') return;
    const f = pl[k];
    pl[k] = (...a) => {
      if (vida.muerta) return new Promise(() => {});
      if (k === 'saveToFile' && vida.alGuardar && vida.alGuardar(String((a[0] || {}).filename), String((a[0] || {}).content))) { vida.muerta = true; return new Promise(() => {}); }
      const r = f(...a);
      if (k === 'netBgDrain' && vida.alRecoger) vida.muerta = true; // ya se lo dieron; aún no guardó nada
      return r;
    };
  });
}
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin(); instrument(native, pl, name); mortal(native, pl);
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
function pickFile(p, name, b) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]'));
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
function setVisible(p, vis) {
  const d = p.win.document; p._vis = vis ? 'visible' : 'hidden';
  if (!p._visDef) { Object.defineProperty(d, 'visibilityState', { configurable: true, get: () => p._vis }); Object.defineProperty(d, 'hidden', { configurable: true, get: () => p._vis === 'hidden' }); p._visDef = true; }
  d.dispatchEvent(new p.win.Event('visibilitychange'));
}
function shutdown(p) { try { p.win.bleInterface.net._closeAll(); p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = Date.now() + 9e6; }); } catch (e) {} }
async function freshB(B) { const net = B.win.bleInterface.net; net._closeAll(); await sleep(300); net.relays.forEach((rl) => { rl.retryAt = 0; }); await net.tick(); return waitFor(() => net._openCount() === RELAYS.length, 20000); }

const TXT = (l) => l.filter((m) => !m._own).map((m) => String(m.content).trim());
(async () => {
  const r = { prueba: 'guardadonativo', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) throw new Error('no empareja');
  const chat = async () => TXT(await B.win.vaultLoadMessages(idA));
  const estan = (ts) => async () => { const l = await chat(); return ts.every((t) => l.includes(t)); };
  const muere = () => { nB.vida.muerta = true; B.win.close(); nB.retained = new Map(); };
  await openChatWith(A, 'B'); sendText(A, 'hola B'); r.hola_s = await waitFor(estan(['hola B']), 30000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);

  // R: por internet
  radio.block(nA, nB);
  [A, B].forEach((p) => { p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); });
  r.internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  sendText(A, 'antes'); r.antes_s = await waitFor(estan(['antes']), 30000);
  await sleep(1500);
  setVisible(B, false); shutdown(B);
  const netB = B.win.bleInterface.net; netB._connect = function () {};
  await sleep(1000);
  const juntaEv = (a, b) => { const v = new Set(), l = []; r1.events.slice(a).concat(r2.events.slice(b)).forEach((e) => { if (e && e.kind !== 1064 && !v.has(e.id)) { v.add(e.id); l.push(JSON.stringify(e)); } }); return l; };
  const k1 = r1.events.length, k2 = r2.events.length, rs = ['uno', 'dos', 'tres'];
  for (const t of rs) { sendText(A, t); await sleep(1500); }
  await sleep(2000);
  const ids = new Set(), evs = [];
  r1.events.slice(k1).concat(r2.events.slice(k2)).forEach((e) => { if (e && !ids.has(e.id)) { ids.add(e.id); evs.push(JSON.stringify(e)); } });
  r.R_eventos = evs.length;
  const p1 = r1.events.length, p2 = r2.events.length, archivo = Buffer.alloc(60000, 7);
  pickFile(A, 'puntero.bin', archivo);
  r.P_subido = await waitFor(() => r1.events.slice(p1).some((e) => e.kind === 1064), 20000) !== null;
  await sleep(3000);
  const evP = juntaEv(p1, p2); r.P_eventos = evP.length;
  await r1.stop(); await r2.stop();
  nB.netBgInbox = evs;
  nB.vida.alRecoger = true;
  setVisible(B, true);
  r.R_recogio = await waitFor(() => nB.vida.muerta, 20000) !== null;
  muere(); nB.destroyActivity(); await sleep(300);
  nB.load(); B = await boot('B', nB);
  r.R_estan_s = await waitFor(estan(rs), 20000);
  r.L_vacio_s = await waitFor(() => (nB.netBgInbox || []).length === 0, 20000);

  // P: el puntero, sin relés de donde bajarlo
  const esP = (m) => !m._own && (m.attachmentMeta || {}).name === 'puntero.bin';
  setVisible(B, false); await sleep(500);
  nB.netBgInbox = evP.slice(); setVisible(B, true);
  r.P_llego = await waitFor(() => logs.some((l) => /\[B\] log: \[BLOB\] Puntero de/.test(l)), 15000) !== null;
  r.P_soltado_s = await waitFor(() => (nB.netBgInbox || []).length === 0, 25000); // el nativo ya no lo tiene
  muere(); nB.destroyActivity(); await sleep(300);
  await r1.start(Number(RELAYS[0].split(':').pop())); await r2.start(Number(RELAYS[1].split(':').pop())); // los relés vuelven
  nB.load(); B = await boot('B', nB);
  r.P_esta_s = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some(esP), 60000);
  r.P_limpio_s = await waitFor(() => nB.files.get('nexo_pend_ptr.json') === '{}', 15000);
  await r1.stop(); await r2.stop();

  // C: app cerrada, dos textos por Bluetooth al buzón; la app se abre, se los dan y muere sin guardar nada
  const cs = ['cerrada uno', 'cerrada dos'];
  radio.unblock(nA, nB);
  r.C_enlace_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'bluetooth', 90000);
  await sleep(1500); // lo de antes ya está en disco (300 ms de agrupado)
  B.win.close(); nB.destroyActivity(); await sleep(1500);
  for (const t of cs) { sendText(A, t); await sleep(1500); }
  r.C_en_buzon = await waitFor(() => new Set((nB.bgInbox || []).filter((x) => /"type":"chat"/.test(x.c)).map((x) => (/"msgId":"([^"]+)"/.exec(x.c) || [])[1])).size >= 2, /* mensajes, no repetidos (F-116) */ 30000) !== null;
  radio.block(nA, nB); // desde aquí A ya no puede volver a mandarlos
  nB.load(); nB.vida.muerta = true; nB.retained = new Map(); // se los llevó una app que murió antes de guardarlos
  nB.destroyActivity(); await sleep(300);
  nB.load(); B = await boot('B', nB);
  r.C_estan_s = await waitFor(estan(cs), 15000);
  r.C_vacio_s = await waitFor(() => (nB.bgInbox || []).length === 0, 15000);

  // D: muere DESPUÉS de descifrarlo (su clave ya se gastó, en disco) y antes de guardarlo: no se puede abrir otra vez, y la sincronía lo trae
  B.win.close(); nB.destroyActivity(); await sleep(1500);
  radio.unblock(nA, nB);
  const buz0 = (nB.bgInbox || []).length;
  sendText(A, 'gastada');
  r.D_en_buzon = await waitFor(() => (nB.bgInbox || []).slice(buz0).some((x) => /"type":"chat"/.test(x.c)), 60000) !== null;
  nB.moriraAlGuardar = (f, c) => /^nexo_vault_msgs_v2_/.test(f) && c.includes('gastada'); // ya descifrado: es su texto lo que iba a escribir
  nB.load(); B = await boot('B', nB);
  r.D_murio = await waitFor(() => nB.vida.muerta, 15000) !== null;
  nB.moriraAlGuardar = null; muere(); nB.destroyActivity(); await sleep(300);
  nB.load(); B = await boot('B', nB);
  r.D_esta_s = await waitFor(estan(['gastada']), 90000);
  r.D_vacio_s = await waitFor(() => (nB.bgInbox || []).length === 0, 20000);
  const fin = (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && !esP(m)).map((m) => String(m.content).trim());
  r.L_repetidos = fin.length - new Set(fin).size;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket/.test(l)).slice(0, 5);
  const ok = r.hola_s !== null && r.C_enlace_s !== null && r.C_en_buzon && r.C_estan_s !== null && r.C_vacio_s !== null && r.internet_s !== null && r.antes_s !== null && r.R_eventos > 0 && r.R_recogio &&
    r.R_estan_s !== null && r.L_vacio_s !== null && r.D_en_buzon && r.D_murio && r.D_esta_s !== null && r.L_repetidos === 0 && r.P_subido && r.P_llego && r.P_soltado_s !== null && r.P_esta_s !== null && r.P_limpio_s !== null && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GUARDADONATIVO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_guardadonativo.txt'), logs.concat('RES ' + JSON.stringify(r)).join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GUARDADONATIVO ' + JSON.stringify({ prueba: 'guardadonativo', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_guardadonativo.txt'), logs.join('\n')); process.exit(1); });
