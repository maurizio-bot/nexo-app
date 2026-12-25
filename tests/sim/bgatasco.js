// F-168 (diag. real S23 3812, 24-12): lo recibido con la app cerrada no se daba por guardado y se volvía a leer entero en cada apertura.
//  I: el nativo guardó MEDIO intento de un texto largo y detrás otro intento ENTERO del mismo texto: el segundo se tiraba (llegaba a menos de 4 s del
//    primero) y la tanda no se confirmaba. DEBE verse el texto y vaciarse el nativo.
//    P: igual, con el medio intento metido entre los trozos del entero.
//  R: la tanda falla (el disco no guardó), uno de sus sobres vuelve por un relé, y la siguiente tanda DEBE confirmarse. Antes, nunca más, y sin decirlo.
//  D: un envío entero que no se puede abrir no retiene a los demás: el nativo se queda SOLO con él, y a la 3.ª vez lo suelta.
//  V: lo que entró en vivo del intento nuevo no se pierde porque el nativo vuelva a dar la mitad del intento viejo.
//  E: y lo que entró en vivo antes de que el nativo diera nada, tampoco.
//  L: el nativo da los primeros trozos y el resto llega en vivo mientras se recoge la tanda: se juntan.
//  G: medio intento viejo no tira un archivo a medias guardado en el disco.
// Uso: node bgatasco.js <dir_build> [I|P|R|D|V|E|L|G]  (sin caso: todos a la vez, un proceso cada uno)
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const CASO = process.argv[3];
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
      if (k === 'saveToFile' && native.fallaGuardar && !/ratchet|identity/.test(String((a[0] || {}).filename))) return Promise.reject(new Error('disco lleno'));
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
      if (native.apuntes) Object.keys(native.apuntes).forEach((k) => win.localStorage.setItem(k, native.apuntes[k])); // el almacén sigue al reabrir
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
const u8 = (s) => new Uint8Array(Buffer.from(s, 'utf8'));
// Lo que sale por el relé, de verdad: por su puerta, con su firma
function publica(url, ev) { const WebSocket = require('ws'); return new Promise((res, rej) => { const w = new WebSocket(url); w.on('error', rej); w.on('open', () => w.send(JSON.stringify(['EVENT', JSON.parse(ev)]))); w.on('message', (d) => { const m = JSON.parse(String(d)); if (m[0] === 'OK') { w.close(); m[2] ? res(true) : rej(new Error(m[3])); } }); }); }
if (CASO) caso(); else todos();
function caso() {
(async () => {
  const r = { prueba: 'bgatasco', caso: CASO, build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  RELAYS = [await r1.start(), await r2.start()];
  const { pathToFileURL } = require('url'), dep = (m) => import(pathToFileURL(path.join(__dirname, '.deps/node_modules/@noble', m)).href);
  const { schnorr } = await dep('curves/secp256k1.js'), { sha256 } = await dep('hashes/sha2.js'), { bytesToHex: hex } = await dep('hashes/utils.js');
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) throw new Error('no empareja');
  const chat = async () => TXT(await B.win.vaultLoadMessages(idA));
  const estan = (l0) => async () => { const l = await chat(); return l0.every((t) => l.includes(t)); };
  const mata = async () => { nB.apuntes = {}; ['nexo_rx_dudas', 'nexo_rx_medias', 'nexo_rx_vueltas'].forEach((k) => { const v = B.win.localStorage.getItem(k); if (v !== null) nB.apuntes[k] = v; }); nB.vida.muerta = true; B.win.close(); nB.retained = new Map(); nB.destroyActivity(); await sleep(300); };
  const reabre = async () => { nB.load(); B = await boot('B', nB); };
  const enNativo = () => (nB.netBgInbox || []).slice();
  const mismos = (l) => () => enNativo().length === l.length && enNativo().every((e) => l.includes(e));
  // la app se va detrás y vuelve: el nativo le da otra vez lo que tiene
  const vuelve = async () => { setVisible(B, false); await sleep(700); setVisible(B, true); };
  await openChatWith(A, 'B'); sendText(A, 'hola B'); r.hola_s = await waitFor(estan(['hola B']), 30000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await sleep(2000);
  radio.block(nA, nB);
  [A, B].forEach((p) => { p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); });
  r.internet_s = await waitFor(() => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet', 60000);
  sendText(A, 'antes'); r.antes_s = await waitFor(estan(['antes']), 30000);
  await sleep(3000);
  // B lo recibe todo una vez, para que A saque sus sobres de verdad; después su disco vuelve a como estaba
  const disco = new Map(nB.files), k1 = r1.events.length, k2 = r2.events.length;
  const largo = 'L' + Array.from({ length: 90000 }, (_, i) => 'abcdefghijklmnopqrstuvwxyz0123456789'[((i * 7919) ^ (i >> 3)) % 36]).join('');
  sendText(A, 'suelto uno'); r.uno_s = await waitFor(estan(['suelto uno']), 30000); await sleep(1000); // cada uno en su sobre
  sendText(A, 'suelto dos'); r.sueltos_s = await waitFor(estan(['suelto uno', 'suelto dos']), 30000);
  sendText(A, largo); r.sale_s = await waitFor(estan([largo]), 60000);
  const vistos = new Set(), evs = [], netB = B.win.bleInterface.net;
  r1.events.slice(k1).concat(r2.events.slice(k2)).forEach((e) => { if (e && !vistos.has(e.id)) { vistos.add(e.id); evs.push(e); } });
  const trozos = [], sueltos = [];
  for (const e of evs) {
    // T-MEDIO 2: un sobre puede traer varios paquetes juntos (o.pp); con carga, el primer trozo sale pegado a otro paquete
    const o = await netB._open(idA, e.content).catch(() => null), ps = (!o ? [] : Array.isArray(o.pp) ? o.pp.map((x) => x && x.p) : [o.p]).filter((p) => typeof p === 'string');
    const tr = ps.filter((p) => /"t":"c"/.test(p)).map((p) => JSON.parse(p));
    if (tr.length) tr.forEach((c) => { if (!trozos.some((t) => t.c.i === c.i)) trozos.push({ c, e, ev: JSON.stringify(e) }); });
    else if (ps.some((p) => /"type":"chat"/.test(p))) sueltos.push(JSON.stringify(e));
  }
  trozos.sort((a, b) => a.c.i - b.c.i);
  const total = r.trozos = trozos.length ? trozos[0].c.n : 0, mitad = Math.ceil(total / 2);
  if (trozos.length !== total || total < 4 || sueltos.length < 2) throw new Error('trozos ' + trozos.length + '/' + total + ', sueltos ' + sueltos.length);
  // un sobre de A con otro contenido: su cifrado de pareja y una firma válida
  const cA = A.win.vaultLoadContacts().find((x) => String(x.nexoId).toLowerCase() === idB), par = await A.win.bleInterface.net._pair(idB, cA.publicKey);
  const sobre = async (t, cambia, dt = 60) => {
    const c = Object.assign({}, t.c, cambia); delete c.k; delete c.kc; // (sin sumas: valen como las de quien no las manda)
    const iv = A.win.crypto.getRandomValues(new Uint8Array(12)), ct = Buffer.from(await A.win.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: u8('NEXO-NET|' + idA + '|' + idB) }, par.aes, u8(JSON.stringify({ t: Date.now(), w: 1, p: JSON.stringify(c) }))));
    const sk = schnorr.utils.randomSecretKey(), e = { pubkey: hex(schnorr.getPublicKey(sk)), created_at: t.e.created_at - dt, kind: t.e.kind, tags: t.e.tags, content: Buffer.concat([Buffer.from(iv), ct]).toString('base64') };
    const id = sha256(u8(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])));
    return JSON.stringify(Object.assign({ id: hex(id), sig: hex(schnorr.sign(id, sk)) }, e));
  };
  const viejo = await Promise.all(trozos.slice(0, mitad).map((t) => sobre(t, { a: 'viejo1' })));
  const nuevo = Array.from(new Set(trozos.map((t) => t.ev)));
  shutdown(A); A.win.bleInterface.net._connect = function () {}; r1.events = []; r2.events = [];
  await mata(); nB.files = disco; nB._netBase = 0;

  if (CASO === 'I' || CASO === 'P') {
    nB.netBgInbox = CASO === 'I' ? sueltos.concat(viejo, nuevo) : sueltos.concat(nuevo.slice(0, 2), viejo, nuevo.slice(2));
    await reabre();
    r.I_estan_s = await waitFor(estan(['suelto uno', 'suelto dos', largo]), 15000);
    r.I_vacio_s = await waitFor(mismos([]), 15000);
  }
  if (CASO === 'R') {
    nB.netBgInbox = sueltos.slice(); nB.fallaGuardar = true;
    await reabre();
    r.R_falla_s = await waitFor(() => logs.some((l) => /segundo plano no se pudo guardar/.test(l)), 70000);
    r.R_siguen = mismos(sueltos)();
    nB.fallaGuardar = false;
    r.R_escucha_s = await waitFor(() => B.win.bleInterface.net._openCount() > 0, 20000);
    await publica(r1.url, sueltos[0]); await sleep(4000);
    await vuelve();
    r.R_vacio_s = await waitFor(mismos([]), 20000);
    r.R_estan_s = await waitFor(estan(['suelto uno', 'suelto dos']), 5000);
  }
  if (CASO === 'D') {
    const malos = await Promise.all(trozos.map((t) => sobre(t, { m: t.c.m.slice(0, -3) + 'zzz' }))); // cifrado para otro mensaje: no abre
    nB.netBgInbox = sueltos.slice(0, 1).concat(malos, sueltos.slice(1));
    await reabre();
    r.D_estan_s = await waitFor(estan(['suelto uno', 'suelto dos']), 15000);
    r.D_solo_el_malo_s = await waitFor(mismos(malos), 15000);
    await mata(); await reabre(); await sleep(6000);
    r.D_dos_veces = mismos(malos)();
    await mata(); await reabre();
    r.D_a_la_tercera_s = await waitFor(mismos([]), 15000);
  }
  if (CASO === 'L') {
    nB.netBgInbox = [];
    await reabre();
    const net = B.win.bleInterface.net, antes = net._onEvent.bind(net), freno = JSON.parse(sueltos[0]).id;
    r.L_escucha_s = await waitFor(() => net._openCount() > 0, 20000);
    let enMedio = null; // mientras la tanda se recoge (tras los 4 primeros trozos), el resto llega en vivo
    net._onEvent = async (ev, ...a) => { const v = await antes(ev, ...a); if (ev.id === freno && !enMedio) { enMedio = (async () => { for (const e of nuevo.slice(4)) await publica(r1.url, e); await sleep(1500); })(); await enMedio; } return v; };
    nB.netBgInbox = nuevo.slice(0, 4).concat(sueltos); nB._netBase = 0;
    await vuelve();
    r.L_estan_s = await waitFor(estan(['suelto uno', 'suelto dos', largo]), 20000);
    r.L_vacio_s = await waitFor(mismos([]), 15000);
    r.L_en_medio = !!enMedio;
  }
  if (CASO === 'G') { // un archivo a medias en el disco (los de Fénix van por bloques de 4 trozos)
    const id = 'fxs_prueba168', arch = (a, dt) => Promise.all([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => sobre(trozos[0], { t: 'f', m: id, i, n: 12, a, d: String(i % 10).repeat(400), fn: 'x.bin', tp: 'fenix' }, dt)));
    const nueva = await arch('nueva', 0), vieja = await arch('vieja', 600), disco = () => { try { return (JSON.parse(nB.files.get('nexo_bigx_in.json')) || {}); } catch (e) { return {}; } };
    const guardada = () => JSON.stringify(disco()).includes('"a":"nueva"'), buf = () => B.win.bleInterface.ackSystem.incomingBuffers.get(id);
    nB.netBgInbox = [];
    await reabre();
    r.G_escucha_s = await waitFor(() => B.win.bleInterface.net._openCount() > 0, 20000);
    for (const e of nueva.slice(0, 8)) await publica(r1.url, e);
    r.G_guardada_s = await waitFor(guardada, 10000); await sleep(1000);
    r1.events = []; await mata(); nB._netBase = 0; nB.netBgInbox = vieja.slice(0, 4);
    await reabre(); await sleep(3000);
    r.G_sigue_en_disco = guardada();
    r.G_escucha2_s = await waitFor(() => B.win.bleInterface.net._openCount() > 0, 20000);
    await publica(r1.url, nueva[8]);
    r.G_sigue_s = await waitFor(() => buf() && buf().a === 'nueva' && buf().received === 9, 10000);
    await sleep(4500); await vuelve(); await sleep(3000);
    r.G_no_la_tira = guardada() && !!buf() && buf().a === 'nueva' && buf().received === 9;
  }
  if (CASO === 'E') {
    nB.netBgInbox = [];
    await reabre();
    r.E_escucha_s = await waitFor(() => B.win.bleInterface.net._openCount() > 0, 20000);
    for (const e of nuevo.slice(0, 3)) await publica(r1.url, e);
    await sleep(5000);
    nB.netBgInbox = viejo.slice(); nB._netBase = 0;
    await vuelve(); await sleep(4000);
    r.E_sigue_la_mitad = mismos(viejo)();
    for (const e of nuevo.slice(3)) await publica(r1.url, e);
    r.E_esta_s = await waitFor(estan([largo]), 15000);
    await sleep(1000); await vuelve();
    r.E_vacio_s = await waitFor(mismos([]), 20000);
  }
  if (CASO === 'V') {
    nB.netBgInbox = viejo.concat(nuevo.slice(0, 2));
    await reabre(); await sleep(5000);
    await publica(r1.url, nuevo[2]); await sleep(5000);
    await vuelve(); await sleep(5000);
    r.V_sigue_la_mitad = mismos(viejo.concat(nuevo.slice(0, 2)))();
    for (const e of nuevo.slice(3)) await publica(r1.url, e);
    r.V_esta_s = await waitFor(estan([largo]), 15000);
    await sleep(1000); await vuelve();
    r.V_vacio_s = await waitFor(mismos([]), 20000);
  }
  { const l = await chat(); r.veces = ['suelto uno', 'suelto dos', largo].map((t) => l.filter((x) => x === t).length).join(); }
  r.en_nativo = enNativo().length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|ECONNREFUSED|WebSocket|disco lleno/.test(l)).slice(0, 5);
  const ok = Object.keys(r).filter((k) => /_s$/.test(k)).every((k) => r[k] !== null) && !r.errores.length && ({
    I: () => r.veces === '1,1,1', P: () => r.veces === '1,1,1', G: () => r.G_sigue_en_disco && r.G_no_la_tira, L: () => r.L_en_medio && r.veces === '1,1,1', E: () => r.E_sigue_la_mitad && r.veces === '0,0,1', R: () => r.R_siguen && r.veces === '1,1,0', D: () => r.D_dos_veces && r.veces === '1,1,0', V: () => r.V_sigue_la_mitad && r.veces === '0,0,1',
  })[CASO]();
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BGATASCO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_bgatasco_' + CASO + '.txt'), logs.concat('RES ' + JSON.stringify(r)).join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BGATASCO ' + JSON.stringify({ prueba: 'bgatasco', caso: CASO, resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_bgatasco_' + CASO + '.txt'), logs.join('\n')); process.exit(1); });
}
function todos() {
  const { spawn } = require('child_process');
  Promise.all(['I', 'P', 'R', 'D', 'V', 'E', 'L', 'G'].map((c) => new Promise((res) => {
    let sal = ''; const p = spawn(process.execPath, [__filename, buildDir, c], { stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.on('data', (d) => { sal += d; });
    p.on('close', (code) => { const l = sal.split('\n').find((x) => x.startsWith('BGATASCO ')); let o = null; try { o = JSON.parse(l.slice(9)); } catch (e) {} res(Object.assign({ caso: c, error: o ? undefined : 'sin resultado' }, o, { ok: code === 0 })); });
  }))).then((casos) => {
    const ok = casos.every((c) => c.ok);
    console.log('BGATASCO ' + JSON.stringify({ prueba: 'bgatasco', build: path.basename(buildDir), casos, resultado: ok ? 'OK' : 'FALLO' }));
    process.exit(ok ? 0 : 1);
  });
}
