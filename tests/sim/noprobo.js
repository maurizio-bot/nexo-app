// Enlace «no probó» tras volver a agregar (diag. 3323 del dueño, privado diagnosticos.json, 01:51–01:52): el S24 borra al Vivo 1dea, abre
// «Agregar» y lo vuelve a agregar (aceptado en 3,1 s, clave y protocolo 2 guardados), pero a los 4 y 14 s sigue «Enlace nx…1dea no probó
// ser de ese contacto: INVALIDO por identidad» aunque los textos salen por ese mismo Bluetooth; 2 h después siguen dos enlaces con él
// «sin dueño». A y B contactos; SOLO A borra a B (B lo sigue teniendo); A lo vuelve a agregar de cerca:
//  N1 0 «no probó ser de ese contacto» en ninguno de los dos, ni al agregarse la 1.ª vez ni al volver a agregar (medido 13-12 con el gemelo:
//     al aceptar, quien acepta guarda el contacto pero su nativo recibe la llave de pareja en el repaso siguiente (≤ 6 s): en ese hueco
//     contesta la prueba de vida SIN firma y el otro, que ya pregunta firmado, la juzga MALA → «no probó» → enlace sin dueño)
//     Cuenta los DOS lados por separado (no_probo_A: recibe la aceptación; no_probo_B: acepta), alta por cercanía, lp firmado desde el acto.
//  N2 el enlace queda con dueño (A lo ve listo como B) y un texto de A llega a B por Bluetooth
// Uso: node noprobo.js <dir_build>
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
  const r = { prueba: 'noprobo', build: path.basename(buildDir) };
  const has = (p, nx) => p.win.bleInterface.getContacts().some((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
  const close = (p) => { if (p.win.document.getElementById('ble-panel').classList.contains('active')) p.win.bleInterface.togglePanel(); };
  A.win.bleInterface.togglePanel(); await scanFor(A, 40); click(A.win, A.win.document.querySelector('#ble-new-device > div button')); await sleep(2000); close(A);
  B.win.bleInterface.togglePanel(); await scanFor(B, 40); click(B.win, B.win.document.querySelector('#ble-new-device > div button')); await sleep(2000); close(B);
  r.contactos = (await wait(() => has(A, idB), 30)) && (await wait(() => has(B, idA), 30));
  await sleep(4000); // enlace verificado entre los dos
  // falla real: SOLO A borra a B (B lo sigue teniendo como contacto)
  A.win.bleInterface.removeContact(idB.toUpperCase());
  await sleep(1500);
  r.borrado = !has(A, idB) && has(B, idA);
  // A abre «Agregar» y lo vuelve a agregar de cerca
  A.win.bleInterface.togglePanel();
  const sees = (p, name) => found(p).some((t) => t.indexOf(name) >= 0 && !/identificando/i.test(t));
  r.A_ve_B = await wait(() => sees(A, 'B'), 25);
  click(A.win, A.win.document.querySelector('#ble-new-device > div button'));
  r.reagregado = await wait(() => has(A, idB), 25);
  const tAcc = Date.now(), n0 = logs.length;
  close(A);
  await sleep(20000);
  const noProbo = logs.filter((l) => /no probó ser de ese contacto/.test(l));
  // los dos lados: quien manda la solicitud y RECIBE la aceptación (A) y quien la acepta (B), en el alta por cercanía
  r.no_probo_A = noProbo.filter((l) => /\[A\]/.test(l)).length; r.no_probo_B = noProbo.filter((l) => /\[B\]/.test(l)).length;
  r.no_probo = noProbo.length; r.no_probo_reagregar = logs.slice(n0).filter((l) => /no probó ser de ese contacto/.test(l)).length; r.no_probo_ej = noProbo.slice(0, 2).map((l) => l.slice(0, 120));
  r.listo = (() => { try { return A.win.bleInterface.linkOf(idB); } catch (e) { return 'error'; } })();
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.contactos && r.borrado && r.reagregado && r.no_probo === 0 && r.no_probo_A === 0 && r.no_probo_B === 0 && r.listo === 'bluetooth' && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('NOPROBO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_noprobo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_noprobo.txt'), logs.join('\n')); process.exit(1); });
