// Ronda 2765 (pedido del dueño): que los avisos y las llamadas lleguen con la app en segundo plano o cerrada y con la
// pantalla apagada, y que la enciendan. A y B por Bluetooth; B empieza sin "funcionar en segundo plano" ni "llamadas a
// pantalla completa" (como un teléfono con ahorro de batería, p.ej. el Vivo del dueño).
//  1. Al arrancar, B pide una vez que el ahorro de batería no congele NEXO.
//  2. Perfil → "Avisos con la pantalla apagada": lo que falta sale con "Arreglar"; al arreglarlo, ✅. (2772) En un Vivo,
//     además, sus ajustes propios (inicio automático y alto consumo en segundo plano) con "Abrir".
//  3. B en segundo plano con la pantalla apagada: un mensaje de A la enciende; sin "Encender la pantalla con un
//     mensaje nuevo", no; una llamada de A, siempre.
//  4. Al acabar la llamada, la app vuelve detrás de la pantalla de bloqueo (callScreenDone).
// Lo nativo (encender la pantalla, pantalla de bloqueo, ajustes del sistema) es el modelo de native_mock.js (Kotlin
// 2765): aquí se prueba lo que hace la app con ello.
// 3225: en Ajustes, la fila «Aviso fijo» con «Ocultar» abre su categoría (openAlertSetting serviceNotice).
// Uso: node alerts.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const vis = {};
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => (vis[name] || 'visible') === 'hidden' });
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
      // #dueño 05-11: la guía de bienvenida sale antes del aviso de batería la 1ª vez; aquí se prueba el flujo de avisos
      // EN AISLADO (bienvenida ya vista), así el aviso de batería/pantalla completa sale al arrancar como antes.
      try { win.localStorage.setItem('nexo_welcome_done', '1'); win.localStorage.setItem('nexo_display_name', 'Tester'); } catch (e) {} // #dueño 06-11: nombre ya fijado → la pantalla de nombre no sale
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  // lote #3520: el NEXO ID llega tras initialized (E2E + archivo); con más CSS el jsdom tarda ~1 s más: se espera a que esté, no 800 ms fijos
  for (let i = 0; i < 150 && !(win.bleInterface && win.bleInterface.localNexoId); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => [].concat(name).indexOf((r.querySelector('.ble-contact-name') || {}).textContent) >= 0); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
const rows = (p) => Array.from(p.win.document.querySelectorAll('#nexo-alert-rows .nx-alert-row')).map((r) => r.textContent.replace(/Arreglar$|Abrir$|Ocultar$/, '').trim());

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts, { alerts: { battery: false, fullScreen: false }, vendor: 'vivo' }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  // C (ronda 2784, #81): batería ya concedida pero pantalla completa NO → debe pedir proactivamente la pantalla completa.
  // Fuera del radio (no estorba el descubrimiento A↔B); solo arranca para ver qué pide al inicio.
  const nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({}, opts, { alerts: { battery: true, fullScreen: false } }));
  radio.add(nC); nC.load();
  radio.block(nA, nC); radio.block(nC, nA); radio.block(nB, nC); radio.block(nC, nB); // C aislado: solo arranca para ver qué pide
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB), boot('C', nC)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  // 1. Al arrancar, B (Vivo, sin exención) muestra el AVISO de ahorro de batería COMO UN PERMISO (ronda 2811, pedido del
  //    dueño), no un salto mudo al ajuste del sistema. Al tocar «Desactivar ahorro de batería» se abre el ajuste; al
  //    volver se comprueba y, como es un Vivo (agresivo), guía al inicio automático; «Listo» cierra el aviso.
  r.muestra_aviso_bateria = await wait(() => !!B.win.document.getElementById('nexo-bat-allow'), 20);
  click(B.win, B.win.document.getElementById('nexo-bat-allow'));
  r.pide_segundo_plano = await wait(() => (nB.alertOpened || []).indexOf('battery') >= 0, 20);
  r.paso_fabricante = await wait(() => !!B.win.document.getElementById('nexo-bat-vendor'), 20); // Vivo: 2º paso (inicio automático)
  { const v = B.win.document.getElementById('nexo-bat-vendor'); if (v) click(B.win, v); }
  r.abre_fabricante_inicio = (nB.alertOpened || []).indexOf('vendor') >= 0;
  { const d = B.win.document.getElementById('nexo-bat-vendor-done'); if (d) click(B.win, d); }
  r.aviso_cerrado = await wait(() => !B.win.document.getElementById('nexo-bat-overlay'), 10);
  r.A_no_pide = !(nA.alertOpened || []).length; // A ya está exenta: ni aviso ni salto
  r.pide_pantalla_completa = await wait(() => (nC.alertOpened || []).indexOf('fullScreen') >= 0, 20); // #81: con batería ya ok, pide la pantalla completa
  // Contactos
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  // 3207: el «+» de cerca manda una solicitud; al aceptarla, B queda con el nombre que él eligió (su perfil: «Tester»), como por NEXO ID
  await openChatWith(A, ['B', 'Tester']); sendText(A, 'hola'); await sleep(2500);
  r.contactos = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 30);
  // 2. Perfil
  B.win.dispatchEvent(new B.win.CustomEvent('nexo:ui:profile'));
  await sleep(200);
  // ronda 2807: los avisos viven ahora en Ajustes (se abre desde Perfil con ⚙️)
  { const s = B.win.document.getElementById('nexo-open-settings'); if (s) click(B.win, s); }
  await wait(() => rows(B).length === 5, 10); // 3225: + la fila «Aviso fijo» (🔕 Ocultar)
  r.perfil_antes = rows(B);
  // (2772) los ajustes del Vivo, con su botón
  const vend = B.win.document.querySelector('#nexo-alert-rows button[data-what="vendor"]');
  r.fabricante = { fila: r.perfil_antes.filter((t) => /^📱 Vivo/.test(t)).length === 1, boton: vend ? vend.textContent : null };
  if (vend) click(B.win, vend);
  r.fabricante.abre = (nB.alertOpened || []).indexOf('vendor') >= 0;
  // 3225 (dueño 17-11): «Ocultar» lleva a la categoría del aviso fijo del servicio
  const svc = B.win.document.querySelector('#nexo-alert-rows button[data-what="serviceNotice"]');
  r.aviso_fijo = { fila: r.perfil_antes.filter((t) => /^🔕 /.test(t)).length === 1, boton: svc ? svc.textContent : null };
  if (svc) click(B.win, svc);
  r.aviso_fijo.abre = (nB.alertOpened || []).indexOf('serviceNotice') >= 0;
  const fix = B.win.document.querySelector('#nexo-alert-rows button[data-what="fullScreen"]');
  r.boton_arreglar = !!fix;
  click(B.win, fix);
  await sleep(4500);
  r.perfil_despues = rows(B);
  r.abre_ajuste = (nB.alertOpened || []).indexOf('fullScreen') >= 0;
  const wakeBox = B.win.document.getElementById('nexo-wake-msg');
  r.encender_por_defecto = !!(wakeBox && wakeBox.checked);
  { const c = B.win.document.getElementById('nexo-settings-close'); if (c) click(B.win, c); }
  // 3. Pantalla apagada
  setVisible(B, false); nB.screenOn = false; await sleep(500);
  const w0 = nB.screenWakes || 0;
  sendText(A, 'con la pantalla apagada');
  await wait(() => nB.notifLog.some((n) => /pantalla apagada/.test(n.text || '')), 30);
  r.mensaje_enciende = (nB.screenWakes || 0) > w0;
  nB.wakeOnMsg = false; // como si se quitara en Perfil (setWakeOnMessage)
  const w1 = nB.screenWakes || 0;
  sendText(A, 'otro sin encender');
  await wait(() => nB.notifLog.some((n) => /sin encender/.test(n.text || '')), 30);
  r.sin_opcion_no_enciende = (nB.screenWakes || 0) === w1;
  const w2 = nB.screenWakes || 0;
  click(A.win, A.win.document.getElementById('nexo-call-btn'));
  r.llamada_suena = await wait(() => !!(nB.callNotif && nB.callNotif.from === idA), 30);
  r.llamada_enciende = (nB.screenWakes || 0) > w2;
  // 4. Al acabar la llamada
  const d0 = nB.calls.filter((c) => c.name === 'callScreenDone').length;
  if (A.win.bleInterface.calls.call) A.win.bleInterface.calls.hangup();
  r.vuelve_tras_el_bloqueo = await wait(() => nB.calls.filter((c) => c.name === 'callScreenDone').length > d0, 30);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.muestra_aviso_bateria && r.pide_segundo_plano && r.paso_fabricante && r.abre_fabricante_inicio && r.aviso_cerrado &&
    r.A_no_pide && r.pide_pantalla_completa && r.contactos && r.perfil_antes.length === 5 && r.perfil_antes.filter((t) => /^⚠️/.test(t)).length === 1 && r.boton_arreglar &&
    r.fabricante.fila && r.fabricante.boton === 'Abrir' && r.fabricante.abre && r.aviso_fijo.fila && r.aviso_fijo.boton === 'Ocultar' && r.aviso_fijo.abre &&
    r.abre_ajuste && r.perfil_despues.filter((t) => !/^(📱|🔕)/.test(t)).every((t) => /^(✅|✓)/.test(t)) && r.encender_por_defecto && r.mensaje_enciende && r.sin_opcion_no_enciende && r.llamada_suena && r.llamada_enciende &&
    r.vuelve_tras_el_bloqueo && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ALERTS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_alerts.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_alerts.txt'), logs.join('\n')); process.exit(1); });
