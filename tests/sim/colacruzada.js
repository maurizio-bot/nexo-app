// 13-12 (relebt R4, «Cola nativa llena (contrapresión)»): justo al volver el Bluetooth cae UNA de las dos conexiones cruzadas (A
// cliente→B) y la del otro sentido sigue viva. Un archivo que salía por la dirección de la que cayó recibía «Sin enlace» con el código de
// la cola llena (BLE_BUSY): ChatStream lo trataba como contrapresión (#129: espera 600→2400 ms, hasta ~6 min) y nunca volvía a preguntar
// por el enlace del contacto: 80 s quieto y «para sin_avance» (medido: 2 de 3 y 1 de 4 con relebt). Causa raíz: «no hay enlace con esa
// dirección» se confundía con «cola llena». Como Android (ERROR_DEVICE_NOT_CONNECTED ≠ ERROR_GATT_WRITE_REQUEST_BUSY), Nordic BLE
// Library (falla al momento con el enlace caído) y Briar (lo pendiente se reofrece por otra conexión viva del contacto).
// X1: con las dos conexiones cruzadas listas, un archivo de A a B; tras su primer trozo se corta SOLO la conexión por la que va →
//     el archivo llega a B en < 20 s (por la otra conexión).
// X2: el nativo contesta NOT_CONNECTED (no BLE_BUSY) a un envío a una dirección sin enlace.
// X3 (cond. 2): conectándose = espera (BLE_BUSY / pendiente), no «sin enlace». X4 (cond. 5): sendMessage sin enlace = NOT_CONNECTED.
// T1 (cond. 5): un texto a la dirección que acaba de caer, con la otra conexión viva, sale por ella en < 5 s. X1 además: sin reempezar.
// C1 (contraprueba #129): con el enlace VIVO y la cola nativa llena, BLE_BUSY sigue siendo contrapresión: se espera y el archivo llega
//     por el MISMO enlace, sin cambiar de camino.
// Uso: node colacruzada.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto, norm } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const idOf = (m) => m.msgId || m.messageId;

// Corta SOLO la conexión de A con B que corresponde a la dirección dev (la cliente si dev es la de anuncio de B; la de servidor si es la
// de iniciador). La otra (sentido contrario) queda viva. Sin reconexión automática de esa: el radio la deja caída mientras dura la prueba.
function cutOne(nA, nB, dev) {
  const d = norm(dev);
  if (d === norm(nB.address) && nA.clients.has(d)) {
    nA.clients.delete(d); nA.buffers.delete(d);
    nB.serverConnected.delete(norm(nA.initAddress)); nB.serverNotif.delete(norm(nA.initAddress));
    nA.emit('onDeviceDisconnected', { deviceId: nB.address, status: 8 }); nB.emit('onDeviceDisconnected', { deviceId: nA.initAddress, status: 8 });
    return 'cliente';
  }
  if (nA.serverConnected.has(d)) {
    nA.serverConnected.delete(d); nA.serverNotif.delete(d);
    nB.clients.delete(norm(nA.address));
    nA.emit('onDeviceDisconnected', { deviceId: nB.initAddress, status: 8 }); nB.emit('onDeviceDisconnected', { deviceId: nA.address, status: 8 });
    return 'servidor';
  }
  return null;
}

(async () => {
  const radio = new Radio();
  // F-BTSINRED-a (22-12, rev/7d20f89 ✗✗): el azar de la espera de A para volver a marcar se puede fijar (COLACRUZADA_AZAR, o al forzar la rama)
  let azarA = null; const azarEnv = process.env.COLACRUZADA_AZAR;
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, opts, { linkAzar: () => (azarA !== null ? azarA : Math.random()) })), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const biA = A.win.bleInterface;
  const idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'colacruzada', build: path.basename(buildDir) };

  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) { console.log('COLACRUZADA ' + JSON.stringify({ prueba: 'colacruzada', resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B');
  r.emparejados = (await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000)) !== null;
  await openChatWith(B, 'A'); sendText(B, 'hola A');
  // Las dos conexiones cruzadas listas (A cliente→B y B cliente→A)
  // La conexión del otro sentido (B cliente→A), como al volver el Bluetooth cuando los dos se buscan a la vez (relebt R4)
  await waitFor(() => { const c = nA.clients.get(norm(nB.address)); return c && c.state === 'connected' && c.rxReady; }, 30000);
  if (!nB.clients.has(norm(nA.address))) nB._connectClient(nA);
  r.dos_conexiones = (await waitFor(() => nA.clients.has(norm(nB.address)) && nA.serverConnected.has(norm(nB.initAddress)) && nA.serverNotif.get(norm(nB.initAddress)), 45000)) !== null;
  await sleep(1500);
  // esa conexión no vuelve mientras dura X1 (Android 133 al rehacerla): el archivo solo puede seguir por la otra, que está viva
  let sinRedial = null, tragadas = 0; const oDial = nA._dial.bind(nA);
  nA._dial = function (mac, call) { if (sinRedial === 'cliente' && norm(mac) === norm(nB.address)) { if (call && call.reject) call.reject('GATT 133', 'CONNECT_FAILED'); else tragadas++; return; } return oDial.apply(null, arguments); };
  const oCC = nA._connectClient.bind(nA);
  nA._connectClient = function (peer) { if (sinRedial === 'cliente' && peer === nB) return; return oCC.apply(null, arguments); };
  // S-12: la vuelta a marcar se bloquea en el sentido que de verdad se cortó (servidor en A = B marcando a A)
  const oDialB = nB._dial.bind(nB), oCCB = nB._connectClient.bind(nB);
  nB._dial = function (mac, call) { if (sinRedial === 'servidor' && norm(mac) === norm(nA.address)) { if (call && call.reject) call.reject('GATT 133', 'CONNECT_FAILED'); return; } return oDialB.apply(null, arguments); };
  nB._connectClient = function (peer) { if (sinRedial === 'servidor' && peer === nA) return; return oCCB.apply(null, arguments); };
  const listosB = () => { let n = 0; biA._deviceStates.forEach((st, k) => { if (!/^(lan|net)nx/.test(k) && (st.state === 'ready_to_chat' || st.state === 'notifications_ready') && String(biA._macToNexoId.get(k) || '').toLowerCase() === idB) n++; }); return n; };
  // T1 (condición 5): un TEXTO dirigido a la dirección de una de las dos conexiones cruzadas que ya cayó (la app de uno cierra la
  // repetida; el texto se había resuelto a ella justo antes), con la otra conexión viva, sale por la viva en < 5 s (antes: «pendiente» en
  // la cola nativa de una dirección muerta y 5 reintentos por ella)
  r.T1_una_viva = (await waitFor(() => listosB() >= 1 && (nA.clients.has(norm(nB.address)) !== nA.serverConnected.has(norm(nB.initAddress))), 30000)) !== null;
  await sleep(1500);
  const muerta = nA.clients.has(norm(nB.address)) ? nB.initAddress : nB.address;
  r.T1_muerta = muerta;
  const idT = 'msgT1' + Date.now();
  const oSM = A.win.Capacitor.Plugins.NexoBLE.sendMessage; const t1Env = [];
  A.win.Capacitor.Plugins.NexoBLE.sendMessage = function (o) { const pr = oSM.apply(this, arguments); if (String(o.message || '').indexOf(idT) >= 0) { const k = { a: o.deviceId }; t1Env.push(k); pr.then(() => { k.r = 'ok'; }, (e) => { k.r = e && e.code; }); } return pr; };
  try { const p = biA.ackSystem.sendWithRetry(muerta, 'texto T1', idT, 900, { to: idB }); if (p && p.catch) p.catch((e) => { r.T1_err = String(e && (e.code || e.message)); }); } catch (e) { r.T1_err = String(e); }
  r.T1_seg = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => idOf(m) === idT), 5000);
  r.T1_llega_en_5s = r.T1_seg !== null && r.T1_una_viva;
  A.win.Capacitor.Plugins.NexoBLE.sendMessage = oSM; r.T1_envios = t1Env;
  const hasB = async (id) => (await B.win.vaultLoadMessages(idA)).some((m) => idOf(m) === id);

  const AS = biA.ackSystem, oSB = A.win.Capacitor.Plugins.NexoBLE.sendBinary;
  // C1 (contraprueba #129): enlace vivo y cola nativa llena → se espera (BLE_BUSY) y llega por el MISMO enlace
  const devC = (typeof biA._resolveDeviceIdForNexoId === 'function' && biA._resolveDeviceIdForNexoId(idB, true)) || nB.address;
  const F2 = 'colacruzada2';
  // contrapresión no cambia de camino: hasta que el simulador tire DE VERDAD ese enlace (NOT_CONNECTED), todo va por el mismo
  let busyLeft = 6; const usados = new Set(); let caido = false;
  A.win.Capacitor.Plugins.NexoBLE.sendBinary = function (o) {
    if (!caido) usados.add(norm(o.deviceId));
    if (busyLeft > 0) { busyLeft--; const e = new Error('Cola de escritura llena para ' + o.deviceId); e.code = 'BLE_BUSY'; return Promise.reject(e); }
    return oSB.apply(this, arguments).catch((e) => { if (e && e.code === 'NOT_CONNECTED') caido = true; throw e; });
  };
  try { const p = AS.sendFile(devC, F2, Buffer.alloc(20000, 9).toString('base64'), { type: 'file', to: idB, name: 'y.bin', size: 20000 }); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  r.C1_seg = await waitFor(() => hasB(F2), 60000);
  r.C1_espera_y_llega = r.C1_seg !== null && busyLeft === 0;
  r.C1_mismo_enlace = usados.size === 1 && usados.has(norm(devC));
  r.C1_usados = [...usados].concat(norm(devC), caido ? 'caido' : '');
  A.win.Capacitor.Plugins.NexoBLE.sendBinary = oSB;
  await sleep(1500);

  // X2: el nativo, a una dirección sin enlace, contesta NOT_CONNECTED (no «cola llena»)
  let x2 = null;
  try { await A.win.Capacitor.Plugins.NexoBLE.sendBinary({ deviceId: 'CC:CC:CC:CC:CC:09', header: '{"t":"f"}', data: 'AAAA' }); x2 = 'resolvió'; } catch (e) { x2 = e && e.code; }
  r.X2_sin_enlace_codigo = x2;
  r.X2_not_connected = x2 === 'NOT_CONNECTED';

  // 21-12 (S-12, intermitente 7/15 en CI): tras T1 sobrevive UNA de las dos cruzadas según una carrera del desempate «repetido»
  // (ble_relay.js:729): ~50 % la de A-cliente, ~50 % la de servidor. La rama del servidor era la roja. Se FUERZA aquí: si quedó la de
  // A-cliente, B marca a A (servidor en A) y se corta la de A-cliente → X1 corre siempre con el servidor como único enlace.
  if (nA.clients.has(norm(nB.address))) {
    sinRedial = 'cliente'; r.X1_forzada = true;
    // espera larga y fija de A (~2 s) para volver a marcar: B enlaza antes (0,5 s + conexión) y A no gasta la llamada en el hueco
    azarA = (azarEnv !== undefined && azarEnv !== '') ? Number(azarEnv) : 0.999;
    // primero se corta la de A-cliente (sin vuelta a marcar) y DESPUÉS B marca a A: si B marcara con las dos vivas, el desempate
    // «repetido» podría cerrar la nueva y no quedaría ninguna de servidor (medido: X1_previo_servidor=false)
    cutOne(nA, nB, nB.address);
    await sleep(500);
    nB._connectClient(nA);
    await waitFor(() => nA.serverConnected.has(norm(nB.initAddress)) && nA.serverNotif.get(norm(nB.initAddress)) && listosB() >= 1, 20000);
    await sleep(1500);
  }
  // una llamada de A a B tragada en el hueco del forzado (sin enlace ~0,8 s) deja a la máquina de A con la llamada «fallida» y sin
  // volver a marcar hasta otro escaneo: X1 se quedaba sin camino (rev/7d20f89). El forzado no debe gastar esa llamada.
  r.X1_tragadas = tragadas; r.X1_forzado_limpio = tragadas === 0;
  r.X1_previo_servidor = !nA.clients.has(norm(nB.address)) && nA.serverConnected.has(norm(nB.initAddress));
  // X1: archivo de A a B; tras su primer trozo se corta solo la conexión por la que va
  const F1 = 'colacruzada1', b64 = Buffer.alloc(30000, 7).toString('base64');
  const dev = (typeof biA._resolveDeviceIdForNexoId === 'function' && biA._resolveDeviceIdForNexoId(idB, true)) || nB.address;
  r.X1_dev = String(dev);
  let cortada = null;
  let nBin = 0;
  let x1Trozos = 0, x1Ventana = 0;
  A.win.Capacitor.Plugins.NexoBLE.sendBinary = function (o) { nBin++; const st = AS.outgoingStreams && AS.outgoingStreams.get(F1); if (st && !x1Trozos) { x1Trozos = (st.chunks || []).length; x1Ventana = st.windowSize || 0; } const p = oSB.apply(this, arguments); if (nBin === 2 && !cortada) { cortada = cutOne(nA, nB, o.deviceId) || 'ninguna'; sinRedial = cortada; } return p; };
  const t0 = Date.now();
  try { const p = AS.sendFile(dev, F1, b64, { type: 'file', to: idB, name: 'x.bin', size: 30000 }); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  r.X1_seg = await waitFor(() => hasB(F1), 20000);
  r.X1_cortada = cortada;
  r.X1_llega_en_20s = r.X1_seg !== null && !!cortada && cortada !== 'ninguna';
  A.win.Capacitor.Plugins.NexoBLE.sendBinary = oSB;
  r.X1_ms_total = Date.now() - t0;
  // condición 3 (reanudar, no reempezar): tras pasar a la otra conexión el archivo sigue desde la ventana confirmada; el trozo lógico no
  // cambia (los índices del receptor siguen valiendo) y useLink rehace ventana/escrituras con el MTU del enlace nuevo. Tope: los trozos
  // del archivo más dos ventanas repetidas
  r.X1_trozos = x1Trozos; r.X1_envios = nBin; r.X1_ventana = x1Ventana;
  // 21-12 (rojo CI #3565: 101 envíos con tope 76 + 2×12 = 100, runner cargado): contar envíos NO dice si reempezó (cortando tras el
  // trozo 2, reempezar de cero cuesta ~80 envíos y pasaba) y sí depende del reloj (los avisos de hueco del receptor, atendidos juntos
  // 1 s después, repiten trozos que ya iban en camino). Reanudar se mide con sus señales directas: UN solo arranque del flujo en A, el
  // cambio de enlace dice «desde=sigue» y B lo da por recibido UNA vez. Los reenvíos tienen su cota aparte, que no depende de la carga
  // (una tormenta como la de la 2995 da cientos): como mucho el doble de los trozos
  const x1L = (re) => logs.filter((l) => re.test(l)).length;
  r.X1_arranques = x1L(/\[A\] log: \[ChatStream\] START msgId=colacruzada1 /);
  r.X1_sigue = x1L(/\[A\] log: .*CAMB ej=uselink .*id=cruzada1 .*desde=sigue/);
  r.X1_recibidos = x1L(/\[B\] log: \[MAIN\] Archivo recibido via fileComplete: colacruzada1 /);
  r.X1_sin_reempezar = x1Trozos > 0 && r.X1_arranques === 1 && r.X1_sigue >= 1 && r.X1_recibidos === 1;
  r.X1_sin_tormenta = x1Trozos > 0 && nBin <= 2 * x1Trozos;
  sinRedial = null;

  // X3 (condición 2): dirección CONECTÁNDOSE (cliente en el aire): el nativo no dice «sin enlace» (espera: el Kotlin lo encola hasta la
  // puesta en marcha; el simulador, BLE_BUSY = contrapresión, que no gasta reintentos ni baja el contacto). sendMessage lo deja pendiente.
  const macK = 'CC:CC:CC:CC:CC:0A';
  nA.clients.set(norm(macK), { state: 'connecting', peer: null, addr: macK, rxReady: false });
  let x3b = null, x3m = null;
  try { await A.win.Capacitor.Plugins.NexoBLE.sendBinary({ deviceId: macK, header: '{"t":"f"}', data: 'AAAA' }); x3b = 'resolvió'; } catch (e) { x3b = e && e.code; }
  try { const rm = await A.win.Capacitor.Plugins.NexoBLE.sendMessage({ deviceId: macK, message: '{"v":1,"type":"ping"}' }); x3m = rm && rm.queued ? 'pendiente' : 'resolvió'; } catch (e) { x3m = e && e.code; }
  nA.clients.delete(norm(macK)); nA.pendingQueue.delete(norm(macK));
  r.X3_conectandose = [x3b, x3m];
  r.X3_espera = x3b === 'BLE_BUSY' && x3m === 'pendiente';

  // X4 (condición 5): sendMessage a una dirección SIN enlace también contesta NOT_CONNECTED (antes quedaba «pendiente» en una cola que no drena)
  let x4 = null;
  try { const rm = await A.win.Capacitor.Plugins.NexoBLE.sendMessage({ deviceId: 'CC:CC:CC:CC:CC:09', message: '{"v":1,"type":"ping"}' }); x4 = rm && rm.queued ? 'pendiente' : 'resolvió'; } catch (e) { x4 = e && e.code; }
  r.X4_sendMessage_codigo = x4;
  r.X4_not_connected = x4 === 'NOT_CONNECTED';


  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|Assembly timeout|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.emparejados && r.dos_conexiones && r.X1_previo_servidor && r.X1_forzado_limpio && r.X1_cortada === 'servidor' && r.X1_llega_en_20s && r.X1_sin_reempezar && r.X1_sin_tormenta && r.X2_not_connected && r.X3_espera && r.X4_not_connected && r.T1_llega_en_5s && r.C1_espera_y_llega && r.C1_mismo_enlace && r.errores.length === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  if (!ok) fs.writeFileSync(path.join(__dirname, 'last_logs_colacruzada.txt'), logs.join('\n'));
  console.log('COLACRUZADA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('COLACRUZADA FALLO:', e && e.stack); process.exit(1); });
