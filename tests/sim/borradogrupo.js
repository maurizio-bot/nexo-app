// Raíz del «no se ven» y del pendiente (2) (revisora 12-12, diag_escaneo_agregar_12-12.md): main_chats.js volvía a meter en la libreta
// (con nombre genérico) a quien escribía a un GRUPO aunque ya no fuera contacto → _isBLEContact verdadero → fuera de «Agregar».
// A y B en el grupo «Tres»; se borran los dos; a A le llega un mensaje de B al grupo: A no debe recrearlo como contacto y en «Agregar» lo ve con su nombre.
// (Cabecera de borrarmutuo:) Falla real del dueño (12-12 00:05, APK 3318): la tablet borró al S24 y el S24 a la tablet; los dos en «Agregar» y NO se veían.
// El S24 se conectaba «para saber quién es» cada ~10 s y la conexión caía sin preguntar: la dirección seguía apuntada como del
// contacto borrado (_macToNexoId) y _linkReadyUnknown no preguntaba. A y B se agregan, se borran los dos a la vez y abren «Agregar»:
// cada uno debe ver al otro con su nombre.
// Uso: node borradogrupo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const found = (p) => Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).map((d) => d.textContent.replace('+', '').trim());
const contacts = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')).map((e) => e.textContent);
async function scanFor(p, s) { for (let i = 0; i < s * 10; i++) { await sleep(100); if (found(p).length) return true; if (!p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); } return false; }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'borradogrupo', build: path.basename(buildDir) };
  const has = (p, nx) => p.win.bleInterface.getContacts().some((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
  const close = (p) => { if (p.win.document.getElementById('ble-panel').classList.contains('active')) p.win.bleInterface.togglePanel(); };
  A.win.bleInterface.togglePanel(); await scanFor(A, 40); click(A.win, A.win.document.querySelector('#ble-new-device > div button')); await sleep(2000); close(A);
  B.win.bleInterface.togglePanel(); await scanFor(B, 40); click(B.win, B.win.document.querySelector('#ble-new-device > div button')); await sleep(2000); close(B);
  r.contactos = (await wait(() => has(A, idB), 30)) && (await wait(() => has(B, idA), 30));
  const gid = A.win.bleInterface.groups.create('Tres', [idB]).id;
  r.grupo = A.win.bleInterface.groups.isGroup(gid);
  await sleep(1500);
  A.win.bleInterface.removeContact(idB.toUpperCase()); B.win.bleInterface.removeContact(idA.toUpperCase());
  await sleep(500);
  r.borrados = !has(A, idB) && !has(B, idA);
  // B escribe al grupo (el ex-contacto sigue en él): le llega a A como mensaje de grupo
  const env = { senderNexoId: idB.toUpperCase(), senderName: 'NEXO', groupId: gid, content: 'hola grupo', text: 'hola grupo', messageId: 'msg' + Date.now(), msgId: 'msg' + Date.now(), timestamp: Date.now() };
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:messageReceived', { detail: env }));
  await sleep(1500);
  r.recreado = has(A, idB);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.contactos && r.grupo && r.borrados && !r.recreado && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BORRADOGRUPO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_borradogrupo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_borradogrupo.txt'), logs.join('\n')); process.exit(1); });
