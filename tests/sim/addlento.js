// Alta lenta (dueño 11-11; registro del teléfono de Marcos 13:45–13:47): Marcos abrió «Agregar» y Austin tardó ~75 s en salir.
// Causas vistas en su registro: (1) a cada NEXO cercano sin reconocer se le conectaba, pero «quién eres» solo se preguntaba al
// volver a verlo en el escaneo ≥ 10 s después; (2) solo 3 conexiones de paso a la vez y había más teléfonos (la tableta dormida
// no contesta); (3) la copia de LARGO ALCANCE vista antes que la normal → conexión que falla tras segundos y atasca la cola;
// (4) Austin se identificó justo con la pantalla cerrada y al reabrirla no salía.
// A = el dueño (contacto de todos); B = Marcos; C = Austin; D = tableta con la app DORMIDA; E, F, H, I, J, K = otros teléfonos.
// Ninguno tiene «Agregar» abierto salvo B (todos anuncian código rotativo: tienen contactos).
//  L0  (3012, regla del dueño: «cualquiera que tiene NEXO debe aparecer al instante en un escaneo») B abre «Agregar»: en ≤ 1,5 s
//      hay una fila por cada NEXO cercano (con nombre o «identificando…»);
//  L1  C sale con su nombre en ≤ 3 s (y E, F también); C (Austin) está AL LADO de B (mejor señal): es de los 2 primeros a los que B se conecta para preguntar (11-12:
//      CI #3262 y #3291 rojos con C el ÚLTIMO de 8 a 3,3–3,4 s: la primera tanda de conexiones no iba por señal; el turno no depende de la carga);
//  L7  (3012) con 9 cerca que no son contactos, los 8 que pueden contestar salen con su nombre en ≤ 6 s;
//  L5  (3012) D, con la app DORMIDA, también sale con su nombre: contesta su nativo;
//  L6  (3012) G, versión anterior y dormida: fila «NEXO cercano · no responde todavía»; se toca «+» y se agrega sola al despertar;
//  L2  B cierra y reabre: C sale en ≤ 1,5 s (ya se sabe quién es);
//  L3  B no se conecta a ninguna copia de largo alcance de un teléfono cercano;
//  L4  B agrega a C con «+» y se escriben.
// Uso: node addlento.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true, codedCopy: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  // 10-12 (inestable B13, CI 3269): al reiniciar un teléfono (win.close) el JS de la ventana cerrada seguía terminando lo que tenía a
  // medias (un payload en curso → «getElementById» de un document que ya no existe) y lo apuntaba como error de ese teléfono. En un
  // teléfono real la app cerrada ya no corre ni escribe nada: lo de una ventana cerrada no cuenta.
  let dead = false;
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => { if (!dead) logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250)); }));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; const close0 = win.close.bind(win); win.close = () => { dead = true; close0(); }; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const found = (p) => Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).map((d) => (d.querySelector('span') || d).textContent.replace('+', '').trim());
const panelOpen = (p) => p.win.document.getElementById('ble-panel').classList.contains('active');
const openPanel = (p) => { if (!panelOpen(p)) p.win.bleInterface.togglePanel(); };
const closePanel = (p) => { if (panelOpen(p)) p.win.bleInterface.togglePanel(); };
const hasContact = (p, id) => p.win.bleInterface.getContacts().some((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === id);
const wait = async (c, s) => { const t0 = Date.now(); while (Date.now() - t0 < s * 1000) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(100); } return null; };
// con «Agregar» abierto, mantener el escaneo y esperar a que salga `name`
async function waitRow(p, name, s) { return wait(() => { if (!p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); return found(p).some((n) => n === name); }, s); }
async function addRow(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => ((d.querySelector('span') || d).textContent || '').replace('+', '').trim() === name);
  click(p.win, row && row.querySelector('button')); await sleep(1500); return !!row;
}
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(500); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }

(async () => {
  const r = { prueba: 'addlento', build: path.basename(buildDir) };
  const radio = new Radio();
  const names = ['A', 'B', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'C'];   // C (Austin) es el ÚLTIMO que B ve en cada pasada del escaneo (como en el registro de Marcos)
  const hx = { A: 'AA', B: 'BB', C: 'CC', D: 'DD', E: 'EE', F: 'FF', G: 'A7', H: 'B1', I: 'B2', J: 'B3', K: 'B4' };   // direcciones Bluetooth válidas (hexadecimal)
  const nat = {}; names.forEach((n, i) => { const h = hx[n]; nat[n] = new NativePhone(n, [h, h, h, h, h, ('0' + (i + 1).toString(16)).slice(-2).toUpperCase()].join(':'), Object.assign({}, opts, { codedCopy: false })); });
  // al principio solo A y uno más cada vez (así nadie más se hace contacto de nadie: B…F solo conocen a A)
  const P = {};
  radio.add(nat.A); nat.A.load(); P.A = await boot('A', nat.A);
  const idA = P.A.win.bleInterface.localNexoId.toLowerCase();
  for (const n of names.slice(1)) {
    radio.add(nat[n]); nat[n].load();
    names.slice(1).forEach((o) => { if (o !== n && radio.phones.indexOf(nat[o]) >= 0) radio.block(nat[n], nat[o]); });
    P[n] = await boot(n, nat[n]);
    // (en la preparación, sin copias de largo alcance: solo interesa dejar los contactos hechos)
    openPanel(P.A);
    const s = await wait(() => { if (!P.A.win.bleInterface.isScanning) click(P.A.win, P.A.win.document.getElementById('ble-scan-btn')); return P.A.win.document.querySelectorAll('#ble-new-device > div button').length > 0; }, 40);
    if (s === null) throw new Error('A no ve a ' + n);
    click(P.A.win, P.A.win.document.querySelector('#ble-new-device > div button')); await sleep(1500); closePanel(P.A);
    const named = await wait(() => Array.from(P.A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')).some((e) => e.textContent === n), 30);
    if (named === null) throw new Error('A no supo el nombre de ' + n);
    await openChatWith(P.A, n); sendText(P.A, 'hola ' + n); await sleep(1500); await closeChat(P.A);
    const ok = await wait(() => hasContact(P[n], idA), 30); if (ok === null) throw new Error(n + ' no tiene a A');
  }
  r.contactos_listos = true;
  // Reinicio de B…F: sin nada apuntado en memoria; todos con contactos → código rotativo. Ya se ven todos entre sí.
  for (const n of names.slice(1)) { P[n].win.close(); nat[n].destroyActivity(); }
  await sleep(1000);
  names.slice(1).forEach((a) => names.slice(1).forEach((b) => { if (a < b) radio.unblock(nat[a], nat[b]); }));
  names.forEach((n) => { nat[n].opts.codedCopy = true; });   // desde aquí, como en los teléfonos reales: dos direcciones por teléfono
  nat.C.opts.rssi = -40; // C (Austin) está al lado de B (Marcos): mejor señal que los demás (-50)
  for (const n of ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K']) { nat[n].load(); P[n] = await boot(n, nat[n]); }
  // D: la tableta con la app dormida (no contesta nada)
  nat.D.setAppActive(false); nat.D.setFrozen(true);
  // G: un teléfono con una versión ANTERIOR y la app dormida (su nativo no sabe contestar «quién soy»)
  nat.G.opts.noNativeKx = true; nat.G.setAppActive(false); nat.G.setFrozen(true);
  await sleep(3000);
  // B (Marcos) acaba de abrir la app (recién actualizada) y entra enseguida en «Agregar»: sin nada visto ni conectado todavía
  nat.B.load(); P.B = await boot('B', nat.B);
  const idC = P.C.win.bleInterface.localNexoId.toLowerCase(), idB = P.B.win.bleInterface.localNexoId.toLowerCase();
  r.rotativos = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].every((n) => !nat[n].advertisedVisible());
  nat.B.stats.codedConnects = 0;

  // ---- L1: B abre «Agregar» ----
  // (3014: los que aún no dijeron quiénes son no salen como filas; una línea dice cuántos se están identificando)
  const noteN = () => Number(((P.B.win.document.querySelector('#ble-new-device .ble-anon-note') || {}).dataset || {}).n || 0);
  // L0b (b, 12-12: «Agregar» bimodal 0,5/1,5 s): el caso que salía lento, con un escaneo de presencia YA en marcha al abrir y justo
  // después de un aviso del nativo (el siguiente llega en ~1 s): las filas salen igual al instante (≤ 0,6 s), no esperan al aviso
  // 15-12 (rojo rev/7b61e84, run 49472746763): la fase se buscaba muestreando cada 100 ms una ventana de 120 ms tras el aviso; con el
  // runner cargado el sleep(100) se pasa de 120 ms y no la pillaba en 3 s. Ahora el propio aviso despierta la prueba (fase exacta: 0 ms)
  { let lastEv = 0, alAviso = null; const em = nat.B.emit.bind(nat.B);
    nat.B.emit = (n, d) => { const out = em(n, d); if (n === 'onDeviceFound' || n === 'onDevicesFound') { lastEv = Date.now(); if (alAviso) { const f = alAviso; alAviso = null; f(); } } return out; };
    P.B.win.bleInterface._lookAround('prueba L0b');
    await wait(() => lastEv > 0, 10);
    await sleep(1500);
    r.L0b_fase_ok = await Promise.race([new Promise((res) => { alAviso = () => res(true); }), sleep(3000).then(() => false)]); }
  openPanel(P.B); const tOpen = Date.now(); const logsOpen = logs.length;
  // L0 (3012, regla del dueño: «cualquiera que tiene NEXO debe aparecer al instante»): en ≤ 0,6 s (b, 12-12; antes 1,5 s) hay una fila por cada NEXO
  // cercano (con su nombre o, mientras no conteste, «identificando…»): los 9 que no son contactos de B
  r.L0_filas_s = await wait(() => { if (!P.B.win.bleInterface.isScanning) click(P.B.win, P.B.win.document.getElementById('ble-scan-btn')); return found(P.B).length + noteN() >= 9; }, 20);
  r.L1_C_sale_s = await waitRow(P.B, 'C', 60);
  r.L1_lista = found(P.B);
  { const pide = logs.slice(logsOpen).filter((l) => / \[B\] log: \[ADD\] NEXO cercano sin reconocer \(.*\): conectando para saber/.test(l)).map((l) => l.match(/\(([^)]*)\)/)[1]);
    r.L1_C_turno = pide.indexOf(nat.C.address) + 1; }
  // L7 (3012): con MUCHOS cerca (9 que no son contactos; solo caben ~6 conexiones a la vez): todos los que pueden contestar salen
  // con su nombre en pocos segundos (el que ya dijo quién es suelta su conexión para el siguiente)
  const all8 = ['C', 'D', 'E', 'F', 'H', 'I', 'J', 'K'];
  const s7 = await wait(() => { if (!P.B.win.bleInterface.isScanning) click(P.B.win, P.B.win.document.getElementById('ble-scan-btn')); const f = found(P.B); return all8.every((n) => f.indexOf(n) >= 0); }, 60);
  r.L7_todos_con_nombre_s = s7 === null ? null : Math.round((Date.now() - tOpen) / 100) / 10;
  r.L1_E_sale_s = await waitRow(P.B, 'E', 30);
  r.L1_F_sale_s = await waitRow(P.B, 'F', 30);
  // L5 (3012): D tiene la app DORMIDA: contesta su nativo y también sale con su nombre
  r.L5_D_dormida_sale_s = await waitRow(P.B, 'D', 30);
  r.L5_kx_nativos_de_D = nat.D.stats.nativeKx || 0;
  // L6 (3014, dueño 12-11: «que se vean solo los que son»): G (versión anterior, dormida) no puede decir quién es: NO sale como fila
  // sin nombre; la línea «Buscando…» deja de contarlo a los pocos segundos; cuando G despierta, sale con su nombre
  r.L6_sin_filas_sin_nombre = P.B.win.document.querySelectorAll('#ble-new-device .ble-anon-row').length === 0 && found(P.B).every((n) => all8.indexOf(n) >= 0);
  r.L6_linea_se_quita_s = await wait(() => { if (!P.B.win.bleInterface.isScanning) click(P.B.win, P.B.win.document.getElementById('ble-scan-btn')); return noteN() === 0; }, 20);
  nat.G.setFrozen(false); nat.G.setAppActive(true);
  r.L6_G_sale_al_despertar_s = await waitRow(P.B, 'G', 40);
  openPanel(P.B);
  // ---- L2: cerrar y reabrir ----
  closePanel(P.B); await sleep(6000);
  openPanel(P.B);
  r.L2_C_sale_s = await waitRow(P.B, 'C', 30);
  // ---- L3: conexiones a copias de largo alcance ----
  r.L3_conexiones_largo_alcance = nat.B.stats.codedConnects || 0;
  // ---- L4: agregar y escribirse ----
  r.L4_fila = await addRow(P.B, 'C'); closePanel(P.B);
  // esperar el hecho (agregarlo pide un «quién eres» que con el CI cargado tarda más de los 1,5 s de addRow), no una pausa fija
  r.L4_agregado = (await wait(() => hasContact(P.B, idC), 20)) !== null;
  await openChatWith(P.B, 'C'); sendText(P.B, 'hola Austin'); 
  r.L4_llega_s = await wait(async () => (await P.C.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola Austin'), 60);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.rotativos && r.L0b_fase_ok && r.L0_filas_s !== null && r.L0_filas_s <= 0.6 && r.L1_C_sale_s !== null && r.L1_C_sale_s <= 3 && r.L1_C_turno >= 1 && r.L1_C_turno <= 2 && r.L7_todos_con_nombre_s !== null && r.L7_todos_con_nombre_s <= 6 && r.L1_E_sale_s !== null && r.L1_F_sale_s !== null &&
    r.L5_D_dormida_sale_s !== null && r.L5_kx_nativos_de_D > 0 && r.L6_sin_filas_sin_nombre && r.L6_linea_se_quita_s !== null && r.L6_G_sale_al_despertar_s !== null && r.L2_C_sale_s !== null && r.L2_C_sale_s <= 1.5 &&
    r.L3_conexiones_largo_alcance === 0 && r.L4_agregado && r.L4_llega_s !== null && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ADDLENTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_addlento.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ADDLENTO ' + JSON.stringify({ prueba: 'addlento', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_addlento.txt'), logs.join('\n')); process.exit(1); });
