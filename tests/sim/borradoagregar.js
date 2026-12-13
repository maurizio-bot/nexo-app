// Escaneo ab2f (diag 3323, TRASPASO 13-12): la tablet y el S24 se borraron los dos (12-12) y la tablet NO salió en «Agregar» del S24.
// Diferencia con borrarmutuo: los dos siguen en un GRUPO en común. A crea el grupo con B, se borran los dos y abren «Agregar»: cada uno
// debe ver al otro con su nombre (el grupo no debe dejarlo apuntado como contacto ni esconderlo).
// (Cabecera de borrarmutuo:) Falla real del dueño (12-12 00:05, APK 3318): la tablet borró al S24 y el S24 a la tablet; los dos en «Agregar» y NO se veían.
// El S24 se conectaba «para saber quién es» cada ~10 s y la conexión caía sin preguntar: la dirección seguía apuntada como del
// contacto borrado (_macToNexoId) y _linkReadyUnknown no preguntaba. A y B se agregan, se borran los dos a la vez y abren «Agregar»:
// cada uno debe ver al otro con su nombre.
// Uso: node borradoagregar.js <dir_build>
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
  const r = { prueba: 'borradoagregar', build: path.basename(buildDir) };
  const has = (p, nx) => p.win.bleInterface.getContacts().some((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
  const close = (p) => { if (p.win.document.getElementById('ble-panel').classList.contains('active')) p.win.bleInterface.togglePanel(); };
  // se agregan los dos (como la tablet y el S24 del dueño)
  A.win.bleInterface.togglePanel(); await scanFor(A, 40); click(A.win, A.win.document.querySelector('#ble-new-device > div button')); await sleep(2000); close(A);
  B.win.bleInterface.togglePanel(); await scanFor(B, 40); click(B.win, B.win.document.querySelector('#ble-new-device > div button')); await sleep(2000); close(B);
  r.contactos = (await wait(() => has(A, idB), 30)) && (await wait(() => has(B, idA), 30));
  // grupo en común (como la tablet y el S24): A lo crea con B y B lo recibe
  const gid = A.win.bleInterface.groups.create('Tres', [idB]).id;
  A.win.bleInterface.groups.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'hola grupo' })); // el grupo viaja con el primer mensaje
  const gB = B.win.bleInterface.groups;
  await wait(() => gB.isInvited(gid) || gB.isGroup(gid), 20); gB.acceptInvite(gid);
  r.grupo_B = await wait(() => gB.isGroup(gid) && !gB.isInvited(gid), 5);
  await sleep(3000); // charlan un rato: cada uno apunta de quién es la dirección del otro
  // falla real del dueño (12-12 00:05, APK 3318): borran los dos a la vez
  A.win.bleInterface.removeContact(idB.toUpperCase()); B.win.bleInterface.removeContact(idA.toUpperCase());
  // sin contacto, el enlace se cae (en los teléfonos del dueño ya no estaba al abrir «Agregar»): fuera de alcance un momento
  radio.block(nA, nB); await sleep(8000); radio.unblock(nA, nB);
  // ya borrados, los dos escriben al grupo (siguen en él): el grupo los vuelve a juntar por radio
  A.win.bleInterface.groups.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'sigo aqui A' }));
  B.win.bleInterface.groups.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'sigo aqui B' }));
  await sleep(6000);
  r.borrados = !has(A, idB) && !has(B, idA);
  // los dos abren «Agregar»: cada uno debe ver al otro con su nombre (no «identificando…» para siempre)
  const sees = (p, name) => found(p).some((t) => t.indexOf(name) >= 0 && !/identificando/i.test(t));
  // 1. Solo B abre «Agregar» (A no está visible: anuncia su código rotativo, con llave nueva tras borrar) → B debe identificarlo
  let t0 = Date.now();
  B.win.bleInterface.togglePanel();
  r.B_ve_A = await wait(() => sees(B, 'A'), 20); r.B_ve_A_ms = r.B_ve_A ? Date.now() - t0 : null;
  if (process.env.DBG) { const bb = B.win.bleInterface; r.dbg = { filas: found(B), anon: Array.from((bb._anonSeen || new Map()).values()).map((a) => a.deviceId), kx: Array.from((bb._kxPeers || new Map()).keys()), mac: Array.from(bb._macToNexoId.entries()) }; }
  // 2. A abre también «Agregar»: A debe ver a B
  t0 = Date.now();
  A.win.bleInterface.togglePanel();
  r.A_ve_B = await wait(() => sees(A, 'B'), 20); r.A_ve_B_ms = r.A_ve_B ? Date.now() - t0 : null;
  r.filas_A = found(A); r.filas_B = found(B);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const LIM = 8000; // sim (radio simulada, ritmo de 15 ms por paquete): en el teléfono, ≤ 2 s
  const ok = r.contactos && r.grupo_B && r.borrados && r.A_ve_B && r.B_ve_A && r.A_ve_B_ms <= LIM && r.B_ve_A_ms <= LIM && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('BORRADOAGREGAR ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_borradoagregar.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_borradoagregar.txt'), logs.join('\n')); process.exit(1); });
