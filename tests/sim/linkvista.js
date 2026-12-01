// Fase 2 de Bluetooth, paso 1: la app ya no decide por su cuenta cuándo un enlace Bluetooth está «listo»: lo dice el nativo
// (LinkHost → onContactLink / getLinkSnapshot) y la vista (src/ui/ble_link_view.js) es la única que lo marca.
//  V1 quien ENTRA a nuestro servidor no está listo hasta que se suscribe (antes: listo al entrar, sin poder contestarle)
//  V2 un enlace nuestro con servicios pero sin suscripción NO pasa a listo a los 3 s (antes: sí, y no se oía nada por él)
//  V3 el otro papel de la misma dirección entra y se va: el enlace bueno sigue listo, sin saludar de nuevo
//  V4 al volver a la app un enlace «viejo» sigue listo en el acto (antes: se borraba y se «recuperaba» después)
//  V5 lo que el nativo ya no tiene deja de estar listo al pedir la foto   V6 lo heredado llega con la foto, «sin comprobar»
//  V7 un enlace que la app manda cortar no resucita   V8 Bluetooth apagado: nada listo
// Paso 2 (la prueba de vida es del nativo y «listo» es VERIFICADO; la app ya no vigila los enlaces):
//  V9  un enlace de un contacto puesto en marcha pero SIN verificar no es listo: la app no escribe por él hasta la ida y vuelta
//  V10 un enlace sin identificar queda listo (como anónimo) tras su espera; al saberse de quién es se verifica y se saluda UNA vez
//  V11 `btAwake`: la app del otro despierta / dormida (sin cortar ni saludar de nuevo) / sin enlace
//  V12 el nativo corta un enlace medio muerto y avisa con el motivo: deja de estar listo y un aviso; paso 3: ni síntoma «zombi» ni
//      reintento de la app (reintenta el nativo)
//  V13 un enlace que no prueba ser del contacto (firma) deja de ser SUYO en la app: no se le manda nada de ese contacto, sigue como
//      enlace sin dueño, y nadie puede volver a apuntárselo mientras el nativo lo diga; con claves nuevas y prueba buena, vuelve
//  V14 la app late al nativo a la vista y deja de latir oculta   V15 no queda vigilante de pings en la app; el RTT sale de la vista
// Los «otros teléfonos» son de mentira (no hay nadie al otro lado): la prueba hace de su nativo y contesta la pregunta de cada
// dirección según `auto` (sin entrada: nadie contesta). CONTRAPRUEBA: con la build anterior (tests/sim/build.sh 75b78928) V9–V15 fallan.
// Uso: node linkvista.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2]);
const OPTS = {};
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
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_linkvista.txt'), logs.join('\n'));

(async () => {
  const r = { prueba: 'linkvista', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, OPTS));
  radio.add(nA); nA.load();
  const A = await boot('A', nA);
  const win = A.win, bi = win.bleInterface;
  const NX = (i) => 'nxcccccc' + String(i).padStart(2, '0'), RAW = (i) => 'C0:FF:EE:00:00:' + String(i).padStart(2, '0'), NORM = (i) => RAW(i).toLowerCase().replace(/:/g, '');
  const contacts = []; for (let i = 1; i <= 9; i++) contacts.push({ nexoId: NX(i), deviceUUID: NX(i), name: 'C' + i, publicKey: 'pk' + i });
  const getC = bi.getBLEContacts.bind(bi); bi.getBLEContacts = () => getC().concat(contacts);
  const fake = { address: 'x', initAddress: 'x', emit() {}, serverConnected: new Map(), serverNotif: new Map(), clients: new Map(), buffers: new Map(), mtu: new Map(), srvMtu: new Map(), _linkSyncSoon() {} };
  const ready = (i) => { const st = bi._getDeviceState(RAW(i)).state; return st === 'ready_to_chat' || st === 'notifications_ready'; };
  const greets = []; const np = bi._notifyPeerReady.bind(bi); bi._notifyPeerReady = (d, nx) => { greets.push(String(d).toLowerCase().replace(/:/g, '') + '>' + nx); try { return np(d, nx); } catch (e) {} };
  const nGreet = (i) => greets.filter((g) => g.startsWith(NORM(i) + '>')).length;
  const pl = bi.nativePlugin; pl.sendMessage = () => Promise.resolve({ sent: true, mtu: 0 }); pl.disconnectDevice = () => Promise.resolve({}); pl.connectToDevice = () => Promise.resolve({ connected: false, error: 'prueba' });
  r.A_la_vista_existe = typeof bi._onContactLink === 'function' && typeof bi._linkSnapshotLoad === 'function' && bi._macToNexoId instanceof win.Map;
  // paso 2: la prueba hace de «nativo del otro»: contesta la pregunta de cada dirección según `auto` (a los 30 ms); el corte solo toca las tablas
  const auto = new Map(), lastLp = new Map(), escritos = [];
  for (let i = 1; i <= 9; i++) auto.set(NORM(i), { check: 'ok', aw: true });
  const ackLp = (mac, check, aw) => { const a = lastLp.get(mac); if (!a) return; const now = Date.now(); nA._linkOut(nA.linkFsm.lpAck(mac, a.id, check || 'ok', aw !== false, now), now); };
  nA._linkSendLp = (a) => { nA.linkLog.push({ t: Date.now(), what: 'lp', mac: a.mac, nx: a.nx }); lastLp.set(a.mac, a); const x = auto.get(a.mac); if (x) setTimeout(() => ackLp(a.mac, x.check, x.aw), 30); };
  nA._linkCut = (a) => { nA.linkLog.push({ t: Date.now(), what: 'cut', mac: a.mac, why: a.why }); nA.clients.delete(a.mac); nA.serverConnected.delete(a.mac); nA.serverNotif.delete(a.mac); nA._linkSyncSoon(); };
  pl.sendMessage = (o) => { escritos.push(String((o && o.deviceId) || '').toLowerCase().replace(/:/g, '')); return Promise.resolve({ sent: true, mtu: 0 }); };
  const sintomas = []; win.addEventListener('nexo:diag:symptom', (e) => sintomas.push((e.detail && e.detail.kind) + ':' + (e.detail && e.detail.info)));

  // ===== V1: alguien ENTRA a nuestro servidor: no está «listo» hasta que se suscribe (antes: listo al entrar, sin poder contestarle) =====
  bi._macToNexoId.set(NORM(1), NX(1)); bi._nexoIdToMac.set(NX(1), NORM(1));
  nA.serverConnected.set(NORM(1), fake);
  nA.emit('onDeviceConnected', { deviceId: RAW(1), direction: 'incoming', role: 'server', servicesReady: true });
  await sleep(400);
  r.V1_al_entrar_no_esta_listo = !ready(1) && !bi._bleReadyFor(NX(1));
  r.V1_el_nativo_sabe_de_quien_es = nA.linkFsm.contactOf(NORM(1)) === NX(1);
  nA.serverNotif.set(NORM(1), true); nA.srvMtu.set(NORM(1), 247); nA._linkSyncSoon();
  r.V1_listo_al_suscribirse_s = await waitFor(() => ready(1), 3000);
  r.V1_listo_para_el_contacto = bi._bleReadyFor(NX(1)) === NORM(1);
  r.V1_mtu_del_enlace = bi.getMtu(RAW(1));
  r.V1_saludo_una_vez = nGreet(1);
  const s1 = (bi.linkSnap && bi.linkSnap(NX(1))) || {};
  r.V1_foto = [s1.state, s1.link, s1.mtu, s1.role].join(' ');

  // ===== V2: enlace que abrimos: servicios vistos pero la suscripción no llega → a los 3 s NO se da por listo (antes: sí) =====
  bi._macToNexoId.set(NORM(2), NX(2)); bi._nexoIdToMac.set(NX(2), NORM(2));
  const cl2 = { state: 'connected', peer: fake, rxReady: true };
  nA.clients.set(NORM(2), cl2);
  nA.emit('onDeviceConnected', { deviceId: RAW(2), direction: 'outgoing', role: 'client', servicesReady: false });
  nA.emit('onServicesReady', { deviceId: RAW(2), servicesReady: true });
  await sleep(3700);
  r.V2_sin_suscripcion_no_esta_listo = !ready(2) && !bi._bleReadyFor(NX(2));
  cl2.notif = true; cl2.mtu = 185;
  nA.emit('onNotificationsEnabled', { deviceId: RAW(2), notificationsEnabled: true });
  r.V2_listo_con_la_suscripcion_s = await waitFor(() => ready(2), 3000);
  await sleep(700);
  r.V2_mtu_del_enlace = bi.getMtu(RAW(2));
  r.V2_saludo_una_vez = nGreet(2);

  // ===== V3: el otro papel de la MISMA dirección entra y se va: el enlace bueno sigue listo y no se saluda otra vez =====
  nA.serverConnected.set(NORM(2), fake);
  nA.emit('onDeviceConnected', { deviceId: RAW(2), direction: 'incoming', role: 'server', servicesReady: true });
  await sleep(300);
  r.V3_el_eco_no_quita_el_listo = ready(2) && bi._getDeviceState(RAW(2)).role === 'client';
  nA.serverConnected.delete(NORM(2));
  nA.emit('onDeviceDisconnected', { deviceId: RAW(2) });
  await sleep(900);
  r.V3_sigue_listo_tras_irse_el_eco = ready(2) && bi._bleReadyFor(NX(2)) === NORM(2);
  r.V3_sin_saludo_repetido = nGreet(2);

  // ===== V4: volver a la app con el enlace «viejo» (> 10 s): sigue listo en el acto y no se «recupera» ni se saluda de nuevo =====
  const st2 = bi._getDeviceState(RAW(2)); st2.timestamp = Date.now() - 60000;
  const marca = logs.length;
  bi._lastResumeAt = 0; bi._onAppResumed('prueba');
  r.V4_sigue_listo_al_volver = ready(2) && bi._bleReadyFor(NX(2)) === NORM(2);
  await sleep(600);
  r.V4_listo_tras_la_foto = ready(2) && ready(1);
  r.V4_sin_recuperar = logs.slice(marca).filter((l) => /recuperada al arrancar/.test(l)).length;
  r.V4_sin_saludo_repetido = nGreet(2);

  // ===== V5: el nativo perdió un enlace sin avisar: al pedir la foto la app deja de darlo por listo =====
  nA.clients.delete(NORM(2));
  if (bi._linkSnapshotLoad) await bi._linkSnapshotLoad(); else { bi._lastResumeAt = 0; bi._onAppResumed('prueba'); await sleep(600); }
  r.V5_lo_que_el_nativo_no_tiene_no_esta_listo = !ready(2) && !bi._bleReadyFor(NX(2));

  // ===== V6: un enlace que ya estaba listo en el nativo (la app llega después): la foto lo trae, «sin comprobar» =====
  bi._macToNexoId.set(NORM(3), NX(3)); bi._nexoIdToMac.set(NX(3), NORM(3));
  // (el nativo lo abrió y lo verificó cuando la app no escuchaba: esos avisos no le llegaron nunca)
  nA.jsFrozen = true;
  nA.clients.set(NORM(3), { state: 'connected', peer: fake, rxReady: true, notif: true, mtu: 512 }); nA._linkSyncNow();
  await sleep(300);
  nA.frozenQ = []; nA.jsFrozen = false;
  const marca6 = logs.length;
  if (bi._linkSnapshotLoad) await bi._linkSnapshotLoad(); else { bi._lastResumeAt = 0; bi._onAppResumed('prueba'); await sleep(600); }
  r.V6_heredado_listo = ready(3) && bi.getMtu(RAW(3)) === 512;
  r.V6_registro_recuperada = logs.slice(marca6).filter((l) => /recuperada al arrancar/.test(l)).length;
  r.V6_sin_marca_sin_comprobar = bi._unverified === undefined; // paso 2: lo heredado ya no queda «sin comprobar» (el nativo no dejó de vigilarlo)

  // ===== V7: un enlace que la app manda cortar no «resucita» mientras llega el corte (queda el otro papel un instante) =====
  nA.serverConnected.set(NORM(3), fake); nA.serverNotif.set(NORM(3), true); nA.srvMtu.set(NORM(3), 512);
  nA.emit('onDeviceConnected', { deviceId: RAW(3), direction: 'incoming', role: 'server', servicesReady: true });
  await sleep(400);
  const { baseCut } = await importSrc('ui/ble_base.js');
  if (bi._linkCutAt) bi._linkCutAt.set(NORM(3), Date.now()); // lo que hace baseCut en los 5 sitios que cortan
  r.V7_baseCut_lo_apunta = /_linkCutAt/.test(String(baseCut));
  bi.connectedDevices.delete(RAW(3)); bi._setDeviceState(RAW(3), 'disconnected');
  nA.clients.delete(NORM(3)); nA._linkSyncSoon(); // el nativo cerró el cliente; el entrante aún no cayó
  await sleep(500);
  r.V7_no_resucita = !ready(3);
  nA.serverConnected.delete(NORM(3)); nA.serverNotif.delete(NORM(3));
  nA.emit('onDeviceDisconnected', { deviceId: RAW(3) });
  // 01-12 (CI 3192, con carga: 400 ms fijos no bastaban para que llegara la foto nueva del nativo): se espera hasta 4 s
  const caido = () => !ready(3) && (((bi.linkSnap && bi.linkSnap(NX(3))) || {}).all || []).length === 0;
  for (let i = 0; i < 20 && !caido(); i++) await sleep(200);
  r.V7_caido_del_todo = caido(); // (paso 3: la foto puede seguir, sin enlaces, si el contacto quedó en espera)

  // ===== V8: Bluetooth apagado: nada listo =====
  nA.serverConnected.clear(); nA.serverNotif.clear(); nA.clients.clear();
  nA.emit('onBluetoothStateChanged', { state: 'off', enabled: false });
  await sleep(600);
  r.V8_nada_listo = !ready(1) && !ready(2) && !ready(3) && !bi._bleReadyFor(NX(1));

  // (se enciende otra vez para lo del paso 2)
  nA.emit('onBluetoothStateChanged', { state: 'on', enabled: true }); nA._linkOut(nA.linkFsm.btOn(Date.now()), Date.now());
  await sleep(300);
  const cli = (i, o) => { nA.clients.set(NORM(i), Object.assign({ state: 'connected', peer: fake, rxReady: true, notif: true, mtu: 247 }, o || {})); nA.emit('onDeviceConnected', { deviceId: RAW(i), direction: 'outgoing', role: 'client', servicesReady: false }); nA.emit('onNotificationsEnabled', { deviceId: RAW(i), notificationsEnabled: true }); };
  const fotoDe = (nx) => ((bi.linkSnap && bi.linkSnap(nx)) || {});

  // ===== V9: un enlace de un contacto puesto en marcha pero SIN verificar (nadie contesta la pregunta): no es listo y la app no escribe por él =====
  auto.delete(NORM(4));
  bi._macToNexoId.set(NORM(4), NX(4)); bi._nexoIdToMac.set(NX(4), NORM(4));
  const e9 = escritos.length;
  cli(4);
  await sleep(2600);
  r.V9_sin_verificar_no_esta_listo = !ready(4) && !bi._bleReadyFor(NX(4));
  r.V9_estado_en_la_foto = fotoDe(NX(4)).state;
  r.V9_la_app_no_escribe_por_el = escritos.slice(e9).filter((m) => m === NORM(4)).length;
  r.V9_el_nativo_pregunto = nA.linkLog.some((x) => x.what === 'lp' && x.mac === NORM(4));
  ackLp(NORM(4), 'ok', true);
  r.V9_listo_con_la_ida_y_vuelta_s = await waitFor(() => ready(4) && bi._bleReadyFor(NX(4)) === NORM(4), 3000);
  await sleep(700);
  r.V9_saludo_una_vez = nGreet(4);
  auto.set(NORM(4), { check: 'ok', aw: true });

  // ===== V10: enlace sin identificar: listo (anónimo) tras su espera; al saberse de quién es, se verifica y se saluda UNA vez =====
  cli(5);
  r.V10_anonimo_listo_s = await waitFor(() => ready(5), 3000);
  r.V10_aun_no_es_de_nadie = !bi._bleReadyFor(NX(5)) && nGreet(5) === 0;
  bi._macToNexoId.set(NORM(5), NX(5)); bi._nexoIdToMac.set(NX(5), NORM(5)); // la app se entera (saludo, claves): se lo dice al nativo
  r.V10_listo_para_el_contacto_s = await waitFor(() => bi._bleReadyFor(NX(5)) === NORM(5) && fotoDe(NX(5)).state === 'LISTO', 3000);
  await sleep(800);
  r.V10_saludo_una_vez = nGreet(5);

  // ===== V11: btAwake: despierta, dormida (sin cortar ni saludar otra vez) y sin enlace =====
  r.V11_despierta = typeof bi.btAwake === 'function' && bi.btAwake(NX(4)) === true;
  { const now = Date.now(); nA._linkOut(nA.linkFsm.lpIn('c', NORM(4), NX(4), false, now), now); } // su pregunta firmada dice que su app duerme
  await sleep(400);
  r.V11_dormida = typeof bi.btAwake === 'function' && bi.btAwake(NX(4)) === false;
  r.V11_dormida_sigue_listo = ready(4) && nGreet(4) === 1;
  r.V11_sin_enlace = typeof bi.btAwake === 'function' && bi.btAwake('nxzzzzzz99') === null;

  // ===== V12: el nativo corta un enlace medio muerto (deja de contestar y no se oye nada) y avisa con el motivo =====
  auto.delete(NORM(4));
  // (paso 3: la app ya no reintenta la conexión ni da un síntoma por un medio muerto suelto: reintenta el nativo, con su memoria)
  const m12 = logs.length, t12 = Date.now();
  r.V12_medio_muerto_s = await waitFor(() => nA.linkLog.some((x) => x.what === 'cut' && x.why === 'medio_muerto' && x.mac === NORM(4) && x.t >= t12), 40000);
  await sleep(1200);
  r.V12_motivo = (nA.linkLog.filter((x) => x.what === 'cut' && x.why === 'medio_muerto' && x.mac === NORM(4)).pop() || {}).why;
  r.V12_deja_de_estar_listo = !ready(4) && !bi._bleReadyFor(NX(4));
  r.V12_un_aviso_con_el_motivo = logs.slice(m12).filter((l) => /Enlace nxcccccc04 medio muerto/.test(l)).length;
  r.V12_sin_sintoma_zombi = sintomas.filter((x) => /^zombi/.test(x)).length === 0;
  r.V12_la_app_no_reintenta = typeof bi._attemptAutoReconnect === 'undefined';

  // ===== V13: no prueba ser del contacto (firma mala): deja de ser SUYO en la app; con claves nuevas y prueba buena, vuelve =====
  auto.set(NORM(6), { check: 'mala', aw: true });
  bi._macToNexoId.set(NORM(6), NX(6)); bi._nexoIdToMac.set(NX(6), NORM(6));
  cli(6);
  r.V13_sigue_como_enlace_sin_dueno_s = await waitFor(() => ready(6) && fotoDe('a:' + NORM(6)).idFail === NX(6), 3000);
  await sleep(500);
  r.V13_no_es_del_contacto = !bi._bleReadyFor(NX(6)) && !bi._macToNexoId.get(NORM(6)) && nGreet(6) === 0;
  bi._macToNexoId.set(NORM(6), NX(6)); // alguien (un paquete que dice ser suyo, la libreta) intenta apuntárselo otra vez
  r.V13_no_se_le_vuelve_a_apuntar = !bi._macToNexoId.get(NORM(6)) && !bi._bleReadyFor(NX(6));
  r.V13_no_se_corta = nA.clients.has(NORM(6)) && !nA.linkLog.some((x) => x.what === 'cut' && x.mac === NORM(6));
  auto.set(NORM(6), { check: 'ok', aw: true });
  { const now = Date.now(); nA._linkOut(nA.linkFsm.keys(now), now); } // claves de pareja nuevas: el nativo vuelve a probar
  r.V13_con_prueba_buena_vuelve_s = await waitFor(() => bi._bleReadyFor(NX(6)) === NORM(6), 3000);
  await sleep(700);
  r.V13_saludo_una_vez = nGreet(6);

  // ===== V14: la app late al nativo a la vista (de ahí sale «despierta» para los demás) y deja de latir oculta =====
  const b0 = nA.stats.linkBeats || 0;
  await sleep(6000);
  r.V14_late_a_la_vista = (nA.stats.linkBeats || 0) - b0;
  A.setActive(false); await sleep(300);
  const b1 = nA.stats.linkBeats || 0;
  await sleep(6000);
  r.V14_no_late_oculta = (nA.stats.linkBeats || 0) - b1;
  A.setActive(true);

  // ===== V15: no queda vigilante de pings en la app; el RTT que enseña el rendimiento sale de la vista =====
  r.V15_sin_vigilante = ['_pingDevice', '_pendingPings', '_pingFailCount', '_pingInFlight', '_pingMaxFails', '_pingTimeoutMs', '_supervisorStates', '_unverified', '_forceDisconnectAndReconnect', '_stopPingInterval'].filter((k) => bi[k] !== undefined);
  r.V15_rtt_de_la_vista = typeof bi.linkRtts === 'function' && bi.linkRtts().length >= 1;

  r.errores = logs.filter((l) => /\] error: /.test(l) && !/favicon|Not implemented/.test(l)).slice(0, 5);
  save();
  console.log('LINKVISTA ' + JSON.stringify(r));
  process.exit(0);
})().catch((e) => { try { save(); } catch (e2) {} console.log('LINKVISTA ' + JSON.stringify({ error: String(e && e.stack || e).slice(0, 600) })); process.exit(0); });
