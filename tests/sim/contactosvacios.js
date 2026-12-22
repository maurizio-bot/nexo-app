// S-28 (22-12, pérdida de datos): si la app se oculta o se cierra ANTES de haber leído los contactos (recién abierta, en los permisos, o al
// recargarse tras «Ya tengo cuenta»), vaultFlushAll guardaba la lista de memoria, todavía vacía, encima del archivo bueno. La app real (dist):
//  V1  contactos guardados, almacén lento; se oculta (visibilitychange) y se cierra (pagehide) antes de leerlos → el archivo sigue con todos.
//  V2  sin copia aparte (cuenta recién recuperada), al volver a abrir están todos.
//  V3  ya leídos, un contacto nuevo SÍ se guarda al ocultar la app (lo que la función tiene que seguir haciendo).
// Uso: node contactosvacios.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, noTor: true };
const ARCHIVO = 'nexo_vault_contacts.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
function abrir(native) {
  native.listeners = new Map();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(l + ': ' + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.localStorage.setItem('nexo_welcome_done', '1'); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  return dom.window;
}
const wait = async (c, ms) => { const t = Date.now(); while (Date.now() - t < ms) { let v = false; try { v = c(); } catch (e) {} if (v) return true; await sleep(10); } return false; };
const ocultar = (win) => { Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => 'hidden' }); win.document.dispatchEvent(new win.Event('visibilitychange')); };
(async () => {
  const r = { prueba: 'contactosvacios' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + ' ' + (info || '')); };
  const radio = new Radio(), n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts); radio.add(n); n.load();
  const tres = ['nxprimero1', 'nxsegundo2', 'nxtercero3'].map((nx, i) => ({ nexoId: nx, deviceUUID: nx, name: 'Contacto ' + i, addedAt: Date.now(), lastMessage: '' }));
  n.files.set(ARCHIVO, JSON.stringify({ contacts: tres, savedAt: Date.now(), removed: [] })); // como lo deja «Ya tengo cuenta»: sin copia aparte
  const cuantos = () => { try { return JSON.parse(n.files.get(ARCHIVO)).contacts.length; } catch (e) { return -1; } };
  n.slowLoads = { re: /nexo_vault_contacts\.json/, ms: 3000 };
  const w1 = abrir(n);
  const lista = await wait(() => typeof w1.vaultSaveContacts === 'function', 20000);
  ocultar(w1); w1.dispatchEvent(new w1.Event('pagehide')); await sleep(300);
  ok('V1_el_archivo_sigue_igual', lista && cuantos() === 3, 'quedan ' + cuantos());
  w1.close(); n.slowLoads = null; await sleep(200);
  const w2 = abrir(n);
  await wait(() => w2.NEXO && w2.NEXO.initialized && w2.vaultLoadContacts, 20000);
  ok('V2_al_volver_estan_todos', w2.vaultLoadContacts().length === 3, 'hay ' + w2.vaultLoadContacts().length);
  w2.vaultSaveContacts(w2.vaultLoadContacts().concat([{ nexoId: 'nxcuarto04', deviceUUID: 'nxcuarto04', name: 'Cuarto', addedAt: Date.now() }]));
  const antes = cuantos(); ocultar(w2); await sleep(100);
  ok('V3_lo_nuevo_si_se_guarda_al_ocultar', cuantos() === w2.vaultLoadContacts().length && cuantos() >= 1 && w2.vaultLoadContacts().some((c) => c.name === 'Cuarto'), antes + ' → ' + cuantos());
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('CONTACTOSVACIOS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_contactosvacios.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('CONTACTOSVACIOS ' + JSON.stringify({ prueba: 'contactosvacios', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
