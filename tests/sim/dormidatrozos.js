// F-37 + F-68 (dueño 22-12, «TRES ESTADOS»): un archivo (foto, voz, texto largo: todo lo que va en trozos) a un teléfono con la app
// CERRADA o CONGELADA llega de verdad: el nativo guarda los trozos en disco, los confirma y da la ✓✓. Antes solo salía el aviso.
// Un caso por proceso:
//  cerrada  por Bluetooth, B cerrada (proceso vivo);   dormida  por Bluetooth, B en segundo plano y congelada;
//  wifi     por Wi-Fi local, B congelada;              viva     B en segundo plano sin congelar: lo confirma la app y el buzón queda vacío.
//  intento  B a medias con la app a la vista, se congela, y A se reinicia y lo manda de nuevo: al volver B vale lo guardado (el intento nuevo).
//  roto     B lo guardó entero pero la app no lo puede abrir: el buzón no se queda lleno para siempre (se vacía al 3.er arranque, no al 1.º).
//  E1 A ve ✓✓ con B todavía sin app · E2 Android mata el proceso de B y A se va: al abrir B el archivo está entero, UNA vez.
// Uso: node dormidatrozos.js <dir_build> [caso]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const SIN_PONG = false;
const base = { noNativePong: SIN_PONG, readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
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
// Un teléfono lento al abrir (descifrar el archivo le cuesta 3 s): cuando la app dice «ya lo guardé», ¿el archivo está en su disco?
function lenta(win, native, pl) {
  const s = win.crypto.subtle, de = s.decrypt.bind(s), g = pl.rxGuardado;
  s.decrypt = async (a, k, d) => { if ((d.byteLength || 0) > 20000) await sleep(3000); return de(a, k, d); };
  pl.rxGuardado = (a) => { if (a && a.caja) native.lenta.push(Array.from(native.files.values()).includes(native.espera)); return g(a); };
}
// La clave de ese archivo ya no sirve: abrirlo falla siempre
function rota(win) { const s = win.crypto.subtle, de = s.decrypt.bind(s); s.decrypt = async (a, k, d) => { if ((d.byteLength || 0) > 20000) throw new Error('clave perdida'); return de(a, k, d); }; }
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); (native.ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); // como en el teléfono: sigue al reabrir
      const pl = native.plugin(); instrument(native, pl, name); if (native.lenta) lenta(win, native, pl); if (native.rota) rota(win);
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
const CASO = process.argv[3];
const TAM = 40 * 1024, NOMBRE = 'informe.bin';
async function caso() {
  const r = { caso: CASO };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: null })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: null }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idB = B.win.bleInterface.localNexoId.toLowerCase(), idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) return Object.assign(r, { ok: false, error: 'no empareja' });
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, 'A'); sendText(B, 'hola A');
  if (await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => !m._own && m.content === 'hola A'), 20000) === null) return Object.assign(r, { ok: false, error: 'no hablan' });
  await openChatWith(A, 'B');
  if (CASO === 'wifi') {
    nA.setWifi('casa'); nB.setWifi('casa');
    if (await waitFor(async () => logs.some((l) => /\[A\] log: \[WIFI\] Conectado con .* por Wi-Fi \(comprobado\)/.test(l)), 60000) === null) return Object.assign(r, { ok: false, error: 'sin Wi-Fi' });
  }
  if (CASO === 'intento') return intento(r, { radio, nA, nB, A, B, idA, idB });
  if (CASO === 'cerrada' || CASO === 'lenta' || CASO === 'roto') { B.win.close(); nB.destroyActivity(); await sleep(500); }
  else {
    nB.setAppActive(false);
    if (CASO !== 'viva') { nB.setFrozen(true); const bi = B.win.bleInterface; B.win.clearInterval(bi._supervisorTimer); bi._supervisorTimer = null; }
  }
  const lan0 = nA.stats.lanOut || 0;
  const datos = Buffer.alloc(TAM); for (let i = 0; i < TAM; i++) datos[i] = (i * 31 + (i >> 8) * 7) & 255;
  pickFile(A, NOMBRE, datos);
  const esArchivo = (m) => !!m.attachmentType && (m.attachmentMeta || {}).name === NOMBRE;
  const mio = async () => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && esArchivo(m));
  r.E1_entregado_s = await waitFor(async () => { const m = await mio(); return !!m && /delivered|read/.test(String(m.status)); }, 35000);
  r.estado = ((await mio()) || {}).status;
  if (CASO === 'wifi') r.por_wifi = (nA.stats.lanOut || 0) > lan0;
  if (CASO === 'viva') { await sleep(3000); r.buzon = (nB.bgInbox || []).length; }
  // Android mata el proceso (lo que esperaba la app congelada se pierde) y A ya no está para reenviar
  if (CASO !== 'cerrada' && CASO !== 'lenta' && CASO !== 'roto') { B.win.close(); nB.frozenQ = []; nB.destroyActivity(); nB.setFrozen(false); nB.frozenQ = []; }
  A.win.close(); nA.setWifi(null); nA.destroyActivity(); nA.radioOff = true; radio.phones = radio.phones.filter((p) => p !== nA);
  if (CASO === 'roto') {
    nB.rota = true; r.vacio_en = 0; r.antes = (nB.bgInbox || []).length;
    for (let v = 1; v <= 4 && !r.vacio_en; v++) {
      nB.setAppActive(true); nB.load(); B = await boot('B', nB);
      if (await waitFor(() => (nB.bgInbox || []).length === 0, 8000) !== null) r.vacio_en = v;
      nB.ls = Object.keys(B.win.localStorage).map((k) => [k, B.win.localStorage.getItem(k)]);
      B.win.close(); nB.destroyActivity(); await sleep(500);
    }
    r.ok = r.E1_entregado_s !== null && r.antes > 0 && r.vacio_en === 3;
    return r;
  }
  await sleep(1000); if (CASO === 'lenta') { nB.lenta = []; nB.espera = datos.toString('base64'); } nB.setAppActive(true); nB.load(); B = await boot('B', nB);
  const suyos = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && esArchivo(m));
  r.E2_esta_s = await waitFor(async () => (await suyos()).length > 0, 12000);
  if (CASO === 'lenta') { await waitFor(() => nB.lenta.length > 0, 20000); r.guardado_al_confirmar = nB.lenta; }
  await sleep(1500); const l = await suyos(); r.E2_copias = l.length;
  r.E2_entero = !!l[0] && (l[0].attachmentPayload || nB.files.get(l[0].attachmentRef)) === datos.toString('base64');
  r.errores = logs.filter((x) => / error: /.test(x) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(x)).slice(0, 5);
  r.ok = r.E1_entregado_s !== null && r.E2_esta_s !== null && r.E2_copias === 1 && r.E2_entero && !r.errores.length && (CASO !== 'wifi' || r.por_wifi) && (CASO !== 'viva' || r.buzon === 0) && (CASO !== 'lenta' || (nB.lenta.length > 0 && nB.lenta.every(Boolean)));
  return r;
}
// B recibía con la app a la vista y se congela a medias; A se reinicia (intento nuevo, otra marca) y el nativo de B lo guarda y da la ✓✓.
// Al descongelarse, B procesa primero lo que esperaba del intento viejo: lo guardado del nuevo no se puede descartar por eso.
async function intento(r, { radio, nA, nB, A, B, idA, idB }) {
  const datos = Buffer.alloc(TAM); for (let i = 0; i < datos.length; i++) datos[i] = (i * 31 + (i >> 8) * 7) & 255;
  const buzon = () => B.win.bleInterface.ackSystem.incomingBuffers;
  pickFile(A, NOMBRE, datos);
  const medias = () => { let n = 0; buzon().forEach((b) => { n = Math.max(n, b.received); }); return n; };
  let empezo = false; for (let i = 0; i < 4000 && !(empezo = medias() >= 2); i++) await sleep(5);
  if (!empezo) return Object.assign(r, { ok: false, error: 'no empezó' });
  nB.setAppActive(false); nB.setFrozen(true);
  for (let i = 0; i < 600 && !(nB.frozenQ || []).length; i++) await sleep(5);
  r.viejo = medias();
  A.win.close(); nA.destroyActivity(); await sleep(1000);
  nA.load(); A = await boot('A', nA);
  const esArchivo = (m) => !!m.attachmentType && (m.attachmentMeta || {}).name === NOMBRE;
  r.E1_entregado_s = await waitFor(async () => { const m = (await A.win.vaultLoadMessages(idB)).find((x) => x._own && esArchivo(x)); return !!m && /delivered|read/.test(String(m.status)); }, 60000);
  A.win.close(); nA.destroyActivity(); nA.radioOff = true; radio.phones = radio.phones.filter((p) => p !== nA);
  r.buzon = (nB.bgInbox || []).length;
  nB.setFrozen(false); nB.setAppActive(true);
  const suyos = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && esArchivo(m));
  r.E2_esta_s = await waitFor(async () => (await suyos()).length > 0, 12000);
  const l = await suyos(); r.E2_copias = l.length;
  r.E2_entero = !!l[0] && (l[0].attachmentPayload || nB.files.get(l[0].attachmentRef)) === datos.toString('base64');
  r.ok = r.E1_entregado_s !== null && r.buzon > 0 && r.E2_copias === 1 && r.E2_entero;
  return r;
}
if (CASO) {
  caso().catch((e) => ({ caso: CASO, ok: false, error: String((e && e.stack) || e).slice(0, 300) })).then((r) => {
    fs.writeFileSync(path.join(__dirname, 'last_logs_dormidatrozos_' + CASO + '.txt'), logs.join('\n'));
    console.log('CASO ' + JSON.stringify(r)); process.exit(r.ok ? 0 : 1);
  });
} else {
  const { spawn } = require('child_process');
  Promise.all(['cerrada', 'dormida', 'wifi', 'viva', 'intento', 'lenta', 'roto'].map((c) => new Promise((fin) => {
    let sal = ''; const p = spawn(process.execPath, [__filename, buildDir, c], { stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.on('data', (d) => { sal += d; });
    p.on('close', () => { const l = sal.split('\n').find((x) => x.startsWith('CASO ')); fin(l ? JSON.parse(l.slice(5)) : { caso: c, ok: false, error: 'sin resultado' }); });
  }))).then((casos) => {
    const ok = casos.every((c) => c.ok);
    console.log('DORMIDATROZOS ' + JSON.stringify({ prueba: 'dormidatrozos', build: path.basename(buildDir), casos, resultado: ok ? 'OK' : 'FALLO' }));
    process.exit(ok ? 0 : 1);
  });
}
