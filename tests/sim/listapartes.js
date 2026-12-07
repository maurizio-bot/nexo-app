// MULTITUD / EDC (docs/EDC_LIMITES.md cambio 7, 07-12): LISTA DE CONTACTOS POR PARTES y GUARDAR SOLO LO QUE CAMBIA. ANTES, cada
// cambio de un contacto (mensaje nuevo, se conecta, se ve en el escaneo) redibujaba la lista ENTERA —con 5000 contactos 2,1–2,5 s de
// pantalla trabada, 19,5 s hasta ver la lista al arrancar— y cada guardado de la libreta la escribía entera aunque no cambiara nada.
// AHORA se dibujan primero las filas que se ven y el resto por partes (al bajar, o poco a poco sin trabar), y la libreta no se
// vuelve a escribir si es igual a lo último guardado.
// A (app real en jsdom) con C contactos:
//  L1  un redibujo pone de una vez ≤ 100 filas (antes: las C);
//  L2  las primeras filas son las de arriba de la lista entera (el más reciente primero);
//  L3  el resto llega solo: al rato están las C filas;
//  L4  dos redibujos seguidos no dejan filas repetidas ni a medias (siguen siendo C);
//  L5  guardar la libreta sin cambios no la escribe otra vez; con un cambio, sí (y el cambio queda en el archivo).
// Uso: node listapartes.js <dir_build> [--c=2000]
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const cArg = process.argv.find((a) => a.startsWith('--c='));
const C = cArg ? Number(cArg.split('=')[1]) : 2000;
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, ioDelay: 2, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let _rnd = 777; const rnd = () => { _rnd = (_rnd * 1664525 + 1013904223) >>> 0; return _rnd / 4294967296; };
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
const nxId = () => 'nx' + Array.from({ length: 8 }, () => B36[Math.floor(rnd() * 36)]).join('');
const ME = 'nxaaaa0001';
const FILE = 'nexo_vault_contacts.json';

(async () => {
  const r = { prueba: 'listapartes', build: path.basename(buildDir), contactos: C };
  const native = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts);
  const radio = new Radio(); radio.add(native);
  native.files.set('nexo_advertising_id.json', JSON.stringify({ nexoId: ME.toUpperCase(), createdAt: Date.now() - 86400000 * 30 }));
  const contacts = [], now = Date.now();
  for (let i = 0; i < C; i++) {
    const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys();
    const id = nxId();
    // el i-ésimo con su último mensaje i minutos atrás: el 0 va arriba, el C-1 al final
    contacts.push({ nexoId: id, deviceUUID: id, name: 'Persona ' + i, publicKey: e.getPublicKey().toString('base64'), addedAt: now - 86400000, lastSeen: now - 3600000, lastMessageAt: now - (i + 1) * 60000, lastMessage: 'hola ' + i });
  }
  native.files.set(FILE, JSON.stringify({ contacts, savedAt: now }));
  const io = { saves: 0 };
  native.calls = { push(c) { if (c && c.name === 'saveToFile' && String((c.args || {}).filename) === FILE) io.saves++; }, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  native.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [A] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.NEXO_NET_RELAYS = []; win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = []; },
  });
  const win = dom.window;
  for (let i = 0; i < 150 && !(win.NEXO && win.NEXO.initialized && win.bleInterface); i++) await sleep(100);
  await sleep(4000);
  // (la guía «Nexbeat» fija arriba no es un contacto: se cuentan solo filas con nombre «Persona …»)
  const filas = () => [...win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')].map((n) => n.textContent).filter((s) => /^Persona \d+$/.test(s));
  const bi = win.bleInterface;

  // L1 + L2: un redibujo
  let t = Date.now(); bi._renderContactsListNow(); r.dato_redibujo_ms = Date.now() - t;
  const f1 = filas();
  r.dato_filas_de_una_vez = f1.length;
  r.L1_ok = f1.length > 0 && f1.length <= 100;
  r.L2_ok = f1.length > 0 && f1.every((n, i) => n === 'Persona ' + i);
  // L3: el resto llega solo
  for (let i = 0; i < 100 && filas().length < C; i++) await sleep(100);
  const f3 = filas();
  r.dato_filas_al_rato = f3.length;
  r.L3_ok = f3.length === C && f3.every((n, i) => n === 'Persona ' + i);
  // L4: dos redibujos seguidos
  bi._renderContactsListNow(); await sleep(30); bi._renderContactsListNow();
  for (let i = 0; i < 100 && filas().length < C; i++) await sleep(100);
  await sleep(500);
  const f4 = filas();
  r.dato_filas_L4 = f4.length;
  r.L4_ok = f4.length === C && new Set(f4).size === C;
  // L5: guardar sin cambios / con un cambio
  await sleep(800);
  const s0 = io.saves;
  for (let k = 0; k < 3; k++) { win.vaultSaveContacts(win.vaultLoadContacts()); await sleep(500); }
  r.dato_escrituras_sin_cambio = io.saves - s0;
  const cs = win.vaultLoadContacts().map((c) => Object.assign({}, c)); cs[5].name = 'Persona cambiada';
  const s1 = io.saves; win.vaultSaveContacts(cs); await sleep(800);
  r.dato_escrituras_con_cambio = io.saves - s1;
  let enArchivo = false; try { enArchivo = JSON.parse(native.files.get(FILE)).contacts.some((c) => c.name === 'Persona cambiada'); } catch (e) {}
  r.L5_ok = r.dato_escrituras_sin_cambio === 0 && r.dato_escrituras_con_cambio === 1 && enArchivo;

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const fails = ['L1_ok', 'L2_ok', 'L3_ok', 'L4_ok', 'L5_ok'].filter((k) => r[k] !== true);
  if (r.errores.length) fails.push('errores');
  r.resultado = fails.length ? 'FALLO' : 'OK';
  if (fails.length) r.fallan = fails;
  console.log('LISTAPARTES ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_listapartes.txt'), logs.join('\n'));
  try { win.close(); } catch (e) {}
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_listapartes.txt'), logs.join('\n')); process.exit(1); });
