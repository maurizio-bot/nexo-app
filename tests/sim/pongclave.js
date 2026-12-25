// Fase 2 de Bluetooth, PASO 0 (docs/PLAN_BLUETOOTH_28-11.md §7): claves de «la última vez que lo oí» y línea de base.
// 1) FALLO: la hora del último paquete de un enlace (_lastPongTime) se ESCRIBÍA con la dirección tal cual la da Android
//    («C0:FF:EE:00:00:01») y el tope de enlaces («el más callado») y el desempate de repetidos («el que sí se oye») la LEÍAN con la
//    normalizada («c0ffee000001»): siempre veían «nunca oído». Las pruebas anteriores no lo veían porque usaban direcciones ya
//    normalizadas. Ahora el mapa normaliza la clave (MacMap). CONTRAPRUEBA: con un mapa corriente (clave cruda) el tope ve la hora
//    de apertura en vez de la real y el desempate cierra el único enlace que funcionaba. (PASO 3: el tope y el desempate ya son del
//    nativo; de esta parte queda la clave normalizada del mapa, ahora `_heardAt`.)
// 2) EL BLUETOOTH DE HOY (F-92 C33): reconexiones, cortes nuestros, enlace repetido y escaneos los cuenta el NATIVO por día y salen una
//    sola vez en el diagnóstico (antes, dos: la app llevaba otra cuenta aparte). Los casos de la cuenta, en Kotlin.
// Uso: node pongclave.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
// lo que da el nativo (LinkHost.statsMap + ScanHub; la cuenta del día la prueban LinkStatsTest, LinkDiaTest y ScanHubTest)
const HOY = { since: new Date().setHours(8, 15, 0, 0), readyMs: [900], reconn: { nxcccccc08: [4, 3] }, cuts: { 'la app': 2, medio_muerto: 1 }, dupS: { nxcccccc08: 27 }, frozen: {}, scan: { en30: 0, max30: 4, porHora: 0, negados: 0, hoy: 61, hoyMax: 4 } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  let vis = 'visible';
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); const plug = native.plugin(); plug.getLinkStats = async () => HOY; win.Capacitor = { Plugins: { NexoBLE: plug } }; win.localStorage.setItem('nexo_bt_base', '{"2026-12-01":{"sc":3}}'); win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  const p = { name, native, win };
  p.setActive = (active) => { vis = active ? 'visible' : 'hidden'; win.document.dispatchEvent(new win.Event('visibilitychange')); native.setAppActive(active); };
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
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
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_pongclave.txt'), logs.join('\n'));

(async () => {
  const r = { prueba: 'pongclave', build: path.basename(buildDir) };
  // ===== 0) el mapa =====
  const { MacMap } = await importSrc('ui/ble_helpers.js');
  const mm = new MacMap(); mm.set('C0:FF:EE:00:00:01', 7);
  const ks = []; mm.forEach((v, k) => ks.push(k));
  r.M_cruda_y_normalizada_son_la_misma = mm.get('c0ffee000001') === 7 && mm.get('C0:FF:EE:00:00:01') === 7 && mm.has('c0-ff-ee-00-00-01') && mm.size === 1 && ks.join() === 'c0ffee000001';
  mm.set('c0ffee000001', 9);
  r.M_no_duplica = mm.size === 1 && mm.get('C0:FF:EE:00:00:01') === 9 && mm.delete('C0:FF:EE:00:00:01') === true && mm.size === 0;

  // ===== 1) la app de verdad, con direcciones como las da Android =====
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base));
  radio.add(nA); nA.load();
  const A = await boot('A', nA);
  const win = A.win, bi = win.bleInterface, pl = bi.nativePlugin;
  const NX = (i) => 'nxcccccc' + String(i).padStart(2, '0'), RAW = (i) => 'C0:FF:EE:00:00:' + String(i).padStart(2, '0'), NORM = (i) => RAW(i).toLowerCase().replace(/:/g, '');
  const contacts = []; for (let i = 1; i <= 9; i++) contacts.push({ nexoId: NX(i), deviceUUID: NX(i), name: 'C' + i, publicKey: 'pk' + i });
  const getC = bi.getBLEContacts.bind(bi);
  bi.getBLEContacts = () => getC().concat(contacts);
  // Fase 2 de Bluetooth, paso 3: el tope de enlaces y el desempate de repetidos de la app (que leían esta hora) ya no existen: los
  // decide el nativo (LinkDial / LinkCap; vectores link_dial.json y link_cap.json). Lo que queda de «la última vez que la app recibió
  // algo» (`_heardAt`, para saber si una transferencia sigue viva) conserva la clave normalizada:
  r.A_es_un_mapa_normalizado = bi._heardAt instanceof win.Map && typeof bi._heardAt.get === 'function' && (bi._heardAt.set('AB:CD', 1), bi._heardAt.get('abcd') === 1 && bi._heardAt.delete('abcd'));
  bi._macToNexoId.set(NORM(9), NX(9));
  try { bi._prePayload({ deviceId: RAW(9), content: '' }); } catch (e) {}
  r.A_paquete_real_apunta_la_hora = Date.now() - (bi._heardAt.get(NORM(9)) || 0) < 2000;
  bi._heardAt.delete(RAW(9));

  // ===== 2) el Bluetooth de hoy =====
  // F-92 C33: la app ya no lleva su propia cuenta; el nativo da la del DÍA y sale una sola vez (cada cosa en una línea)
  // un enlace que cae y vuelve en la app de verdad: no debe crear una segunda cuenta
  bi._macToNexoId.set(NORM(8), NX(8));
  bi._setDeviceState(RAW(8), 'ready_to_chat'); bi._setDeviceState(RAW(8), 'disconnected'); await sleep(50); bi._setDeviceState(RAW(8), 'ready_to_chat');
  const veces = (t, re) => (t.match(re) || []).length;
  let txt = ''; await waitFor(() => { txt = String(win.NEXO_diagText()); return /medido por el nativo/.test(txt); }, 15000);
  const blk = (txt.split('Bluetooth de hoy:')[1] || '').split('\n').slice(1, 8).join('\n');
  r.D_del_nativo = /^ {2}medido por el nativo desde 08:15:/.test(blk) && /reconexiones \(< 10 min\): 4 · …cc08\S* 4 \(máx 3\/min\)/.test(blk) && /cortes nuestros de enlaces listos: 3 \(la app 2, medio muerto 1\)/.test(blk) && /enlace repetido: 27 s/.test(blk);
  r.D_escaneos_del_dia = /escaneos \(todo el proceso\): hoy 61 \(máx 4 en 30 s\)/.test(blk);
  r.D_una_sola_vez = veces(txt, /reconexiones/g) === 1 && veces(txt, /cortes nuestros/g) === 1 && veces(txt, /enlace repetido:/g) === 1 && !/escaneos pedidos por la app/.test(txt);
  if (!r.D_del_nativo || !r.D_escaneos_del_dia || !r.D_una_sola_vez) r.D_texto = txt.slice(Math.max(0, txt.indexOf('Bluetooth de hoy')), txt.indexOf('Bluetooth de hoy') + 1200);
  // la app no guarda nada de esto, y lo que dejó la versión anterior se borra
  r.D_sin_cuenta_en_la_app = win.localStorage.getItem('nexo_bt_base') === null && win.__nexoBtBase === undefined;
  r.errores = logs.filter((l) => /TypeError|ReferenceError/.test(l)).slice(0, 3);

  const skip = { prueba: 1, build: 1, errores: 1, D_texto: 1 };
  r.fallan = Object.keys(r).filter((k) => !skip[k] && r[k] !== true);
  if (r.errores.length) r.fallan.push('errores');
  r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('PONGCLAVE ' + JSON.stringify(r));
  save();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); save(); console.log('PONGCLAVE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
