// Fase 2 de Bluetooth, PASO 0 (docs/PLAN_BLUETOOTH_28-11.md §7): claves de «la última vez que lo oí» y línea de base.
// 1) FALLO: la hora del último paquete de un enlace (_lastPongTime) se ESCRIBÍA con la dirección tal cual la da Android
//    («C0:FF:EE:00:00:01») y el tope de enlaces («el más callado») y el desempate de repetidos («el que sí se oye») la LEÍAN con la
//    normalizada («c0ffee000001»): siempre veían «nunca oído». Las pruebas anteriores no lo veían porque usaban direcciones ya
//    normalizadas. Ahora el mapa normaliza la clave (MacMap). CONTRAPRUEBA: con un mapa corriente (clave cruda) el tope ve la hora
//    de apertura en vez de la real y el desempate cierra el único enlace que funcionaba.
// 2) LÍNEA DE BASE (solo cuenta, no cambia conducta): reconexiones por contacto, cortes nuestros de enlaces listos por motivo,
//    segundos con enlace repetido y escaneos (total y máximo en 30 s); sale en el diagnóstico («Bluetooth de hoy»).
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
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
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
  const win = A.win, bi = win.bleInterface, pl = bi.nativePlugin, B = win.__nexoBtBase;
  let clock = Date.now(); win.NEXO_BASE_NOW = () => clock;
  const NX = (i) => 'nxcccccc' + String(i).padStart(2, '0'), RAW = (i) => 'C0:FF:EE:00:00:' + String(i).padStart(2, '0'), NORM = (i) => RAW(i).toLowerCase().replace(/:/g, '');
  const contacts = []; for (let i = 1; i <= 9; i++) contacts.push({ nexoId: NX(i), deviceUUID: NX(i), name: 'C' + i, publicKey: 'pk' + i });
  const getC = bi.getBLEContacts.bind(bi);
  bi.getBLEContacts = () => getC().concat(contacts);
  const calls = [];
  pl.connectToDevice = (a) => { calls.push('conecta ' + a.deviceId); return Promise.resolve({ connected: false, error: 'prueba' }); };
  pl.disconnectDevice = (a) => { calls.push('cierra ' + a.deviceId + (a.server ? ' (servidor)' : '')); return Promise.resolve({}); };
  const ABIERTO = 600000;
  const enlace = (i, calladoMs, role, mac) => {
    const m = mac || RAW(i);
    bi._macToNexoId.set(m.toLowerCase().replace(/:/g, ''), NX(i)); bi._nexoIdToMac.set(NX(i), m.toLowerCase().replace(/:/g, ''));
    bi._setDeviceState(m, 'ready_to_chat', { role: role || 'client' });
    const st = bi._getDeviceState(m); st.openedAt = Date.now() - ABIERTO;
    if (calladoMs != null) bi._lastPongTime.set(m, Date.now() - calladoMs); // como los 4 sitios de la app: con la dirección tal cual
  };
  const lastAt = (i) => { const l = bi._linkList().find((x) => x.key === NORM(i)); return l ? Date.now() - l.lastAt : null; };
  r.A_es_un_mapa_normalizado = bi._lastPongTime instanceof win.Map && typeof bi._lastPongTime.get === 'function' && (bi._lastPongTime.set('AB:CD', 1), bi._lastPongTime.get('abcd') === 1 && bi._lastPongTime.delete('abcd'));
  // un paquete que llega de verdad (sitio real: _prePayload) apunta la hora y se lee con la normalizada
  bi._macToNexoId.set(NORM(9), NX(9));
  try { bi._prePayload({ deviceId: RAW(9), content: '' }); } catch (e) {}
  r.A_paquete_real_apunta_la_hora = Date.now() - (bi._lastPongTime.get(NORM(9)) || 0) < 2000;
  bi._lastPongTime.delete(RAW(9));
  // el tope ve cuánto lleva callado cada enlace (antes: la hora de apertura para todos)
  enlace(1, 5000); enlace(2, 3000); enlace(3, 200000); enlace(4, 400000, 'server'); enlace(5, 3000); enlace(6, 3000);
  r.A_tope_ve_lo_callado = Math.abs(lastAt(1) - 5000) < 1500 && Math.abs(lastAt(3) - 200000) < 1500 && Math.abs(lastAt(4) - 400000) < 1500;
  const n1 = calls.length; const sueltos = bi._linkTrimTick();
  r.A_repaso_suelta_a_los_callados = sueltos === 2 && calls.slice(n1).join() === 'cierra ' + NORM(4) + ' (servidor),cierra ' + NORM(3);
  // desempate de repetidos: el más nuevo lleva 60 s callado y el viejo SÍ se oye → no se cierra ninguno (3233)
  const dup = (viejoCallado, nuevoCallado) => {
    ['ready_to_chat'].forEach(() => { [1, 2, 3, 4, 5, 6].forEach((i) => bi._setDeviceState(RAW(i), 'disconnected')); });
    bi._lastPongTime.clear(); bi._dupClosedUntil && bi._dupClosedUntil.clear(); bi._dupClosedAt && bi._dupClosedAt.clear();
    enlace(7, viejoCallado, 'client', 'C0:FF:EE:00:00:71'); enlace(7, nuevoCallado, 'client', 'C0:FF:EE:00:00:72');
    bi._getDeviceState('C0:FF:EE:00:00:72').openedAt = Date.now() - 30000; // el más nuevo
    bi._dupSeenSince.set(NX(7), Date.now() - 20000);
    const n = calls.length; bi._dedupBleLinks(); return calls.slice(n).join();
  };
  r.A_soy_quien_decide = String(bi.localNexoId || '').toLowerCase() < NX(7);
  r.A_repetido_no_cierra_al_que_se_oye = dup(2000, 60000) === '';
  r.A_repetido_los_dos_se_oyen_cierra_el_viejo = dup(2000, 2000) === 'cierra c0ffee000071 (servidor)';

  // ===== CONTRAPRUEBA: con un mapa corriente (clave cruda), como antes =====
  const bueno = bi._lastPongTime;
  bi._lastPongTime = new win.Map();
  [7].forEach(() => { bi._setDeviceState('C0:FF:EE:00:00:71', 'disconnected'); bi._setDeviceState('C0:FF:EE:00:00:72', 'disconnected'); });
  enlace(1, 5000); enlace(3, 200000);
  r.C_antes_el_tope_veia_la_apertura = Math.abs(lastAt(1) - ABIERTO) < 1500 && Math.abs(lastAt(3) - ABIERTO) < 1500;
  r.C_antes_cerraba_al_que_se_oia = dup(2000, 60000) === 'cierra c0ffee000071 (servidor)';
  bi._lastPongTime = bueno;
  bi._setDeviceState('C0:FF:EE:00:00:71', 'disconnected'); bi._setDeviceState('C0:FF:EE:00:00:72', 'disconnected');

  // ===== 2) línea de base =====
  B.reset();
  const day = () => { const d = B.data(); return d[Object.keys(d).sort().pop()] || {}; };
  // reconexiones: listo → cae → listo antes de 10 min = 1; la primera vez no cuenta; pasados 10 min tampoco
  bi._macToNexoId.set(NORM(8), NX(8));
  bi._setDeviceState(RAW(8), 'ready_to_chat'); B.tick(bi);
  r.B_primera_vez_no_es_reconexion = !(day().rc || {})[NX(8)];
  bi._setDeviceState(RAW(8), 'disconnected'); clock += 5000; bi._setDeviceState(RAW(8), 'connecting'); bi._setDeviceState(RAW(8), 'ready_to_chat');
  bi._setDeviceState(RAW(8), 'notifications_ready'); // listo → listo: el mismo enlace, no cuenta otra
  r.B_reconexion_cuenta_una = day().rc[NX(8)].n === 1 && day().rc[NX(8)].mx === 1;
  bi._setDeviceState(RAW(8), 'disconnected'); clock += 4000; bi._setDeviceState(RAW(8), 'ready_to_chat');
  bi._setDeviceState(RAW(8), 'disconnected'); clock += 4000; bi._setDeviceState(RAW(8), 'ready_to_chat');
  r.B_tres_en_un_minuto = day().rc[NX(8)].n === 3 && day().rc[NX(8)].mx === 3;
  bi._setDeviceState(RAW(8), 'disconnected'); clock += 11 * 60000; bi._setDeviceState(RAW(8), 'ready_to_chat');
  r.B_pasados_10_min_no_cuenta = day().rc[NX(8)].n === 3;
  // un enlace del que aún no se sabe de quién es: cuenta cuando se sabe
  bi._setDeviceState(RAW(8), 'disconnected'); clock += 3000;
  bi._setDeviceState('C0:FF:EE:00:00:81', 'ready_to_chat'); B.tick(bi);
  const antes = day().rc[NX(8)].n;
  bi._macToNexoId.set('c0ffee000081', NX(8)); clock += 6000; B.tick(bi);
  r.B_sin_identificar_cuenta_al_saberse = antes === 3 && day().rc[NX(8)].n === 4;
  // repetido: dos enlaces listos con el mismo contacto, dos ciclos de 6 s
  bi._setDeviceState(RAW(8), 'ready_to_chat'); B.tick(bi); clock += 6000; B.tick(bi); clock += 6000; B.tick(bi);
  r.B_segundos_con_repetido = day().dup[NX(8)] === 12;
  bi._setDeviceState('C0:FF:EE:00:00:81', 'disconnected'); clock += 6000; B.tick(bi);
  r.B_sin_repetido_no_suma = day().dup[NX(8)] === 12;
  // un hueco largo (app congelada) no se cuenta entero
  bi._setDeviceState('C0:FF:EE:00:00:81', 'ready_to_chat'); B.tick(bi); clock += 3600000; B.tick(bi);
  r.B_hueco_largo_con_tope = day().dup[NX(8)] === 27;
  bi._setDeviceState('C0:FF:EE:00:00:81', 'disconnected');
  // cortes nuestros: solo de enlaces LISTOS, por motivo, y por los caminos reales de la app
  const c0 = JSON.stringify(day().cut || {});
  bi._linkClose(NORM(8), 'prueba');
  bi._setDeviceState('C0:FF:EE:00:00:82', 'connecting'); bi._linkClose('c0ffee000082', 'prueba'); // no estaba listo: no cuenta
  r.B_corte_por_tope = c0 === '{}' && day().cut.tope === 1 && Object.keys(day().cut).length === 1;
  enlace(7, 2000, 'client', 'C0:FF:EE:00:00:71'); enlace(7, 2000, 'client', 'C0:FF:EE:00:00:72');
  bi._getDeviceState('C0:FF:EE:00:00:72').openedAt = Date.now() - 30000; bi._dupSeenSince.set(NX(7), Date.now() - 20000); bi._dupClosedUntil.clear();
  bi._dedupBleLinks();
  r.B_corte_por_repetido = day().cut.repetido === 1;
  bi.connectedDevices.set('C0:FF:EE:00:00:72', { deviceId: 'C0:FF:EE:00:00:72' });
  bi._attemptAutoReconnect = () => {};
  // paso 2: el medio muerto lo corta el NATIVO y avisa con el motivo; la vista lo apunta como corte nuestro al aplicarlo
  // (lo demás que esta prueba tiene «listo» sin nativo detrás se deja en la foto, para que el repaso solo toque ese enlace)
  { const resto = []; bi._deviceStates.forEach((st, k) => { if (!/^(lan|net)nx/.test(k) && k !== 'c0ffee000072' && (st.state === 'ready_to_chat' || st.state === 'notifications_ready')) resto.push('c:' + k + '|LISTO|247|1'); });
    bi._linkView.set('nxresto0000', { nx: 'nxresto0000', state: 'LISTO', all: resto }); }
  const oDisc = bi._onNativeDisconnected; bi._onNativeDisconnected = () => {};
  bi._onContactLink({ nx: NX(7), state: 'SIN_ENLACE', all: [], lostWhy: 'medio_muerto', lostAt: Date.now() }, false);
  await sleep(450);
  bi._onNativeDisconnected = oDisc; bi._linkView.delete('nxresto0000');
  r.B_corte_por_medio_muerto = day().cut.zombi === 1;
  bi._setDeviceState('C0:FF:EE:00:00:72', 'disconnected'); bi.connectedDevices.delete('C0:FF:EE:00:00:72');
  // escaneos: el gancho real (cualquier startScan de la app) y el máximo en 30 s
  const s0 = day().sc;
  pl.startScan = () => Promise.resolve({});
  bi.isScanning = false; try { await bi._executeToggleScan(); } catch (e) {}
  await sleep(300);
  r.B_escaneo_real_cuenta = day().sc > s0;
  B.reset();
  for (let i = 0; i < 4; i++) { B.scan(); clock += 2000; }
  clock += 40000; B.scan(); B.scan();
  r.B_escaneos_total_y_maximo = day().sc === 6 && day().scMax === 4;
  // sobrevive al reinicio (se guarda) y sale en el diagnóstico
  bi._setDeviceState(RAW(8), 'disconnected'); clock += 2000; bi._setDeviceState(RAW(8), 'ready_to_chat'); bi._linkClose(NORM(8), 'prueba'); B.tick(bi);
  let saved = {}; try { saved = JSON.parse(win.localStorage.getItem('nexo_bt_base') || '{}'); } catch (e) {}
  const sd = saved[Object.keys(saved).sort().pop()] || {};
  r.B_se_guarda = sd.sc === 6 && !!(sd.rc && sd.rc[NX(8)] && sd.rc[NX(8)].n === 1) && sd.cut.tope === 1;
  const txt = String(win.NEXO_diagText());
  const blk = (txt.split('Bluetooth de hoy:')[1] || '').split('\n').slice(1, 5).join('\n');
  r.D_diagnostico = /reconexiones: 1 · …cc08\S* 1 \(máx 1\/min\)/.test(blk) && /cortes nuestros de enlaces listos: 1 \(tope 1\)/.test(blk) && /enlace repetido: 0 s/.test(blk) && /escaneos pedidos por la app: 6 \(máx 4 en 30 s\)/.test(blk);
  if (!r.D_diagnostico) r.D_texto = blk;
  r.errores = logs.filter((l) => /TypeError|ReferenceError/.test(l)).slice(0, 3);

  const skip = { prueba: 1, build: 1, errores: 1, D_texto: 1 };
  r.fallan = Object.keys(r).filter((k) => !skip[k] && r[k] !== true);
  if (r.errores.length) r.fallan.push('errores');
  r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('PONGCLAVE ' + JSON.stringify(r));
  save();
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); save(); console.log('PONGCLAVE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
