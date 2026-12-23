// Enlace «no probó» tras volver a agregar (diag. 3323 del dueño, privado diagnosticos.json, 01:51–01:52): el S24 borra al Vivo 1dea, abre
// «Agregar» y lo vuelve a agregar (aceptado en 3,1 s, clave y protocolo 2 guardados), pero a los 4 y 14 s sigue «Enlace nx…1dea no probó
// ser de ese contacto: INVALIDO por identidad» aunque los textos salen por ese mismo Bluetooth; 2 h después siguen dos enlaces con él
// «sin dueño». A y B contactos; SOLO A borra a B (B lo sigue teniendo); A lo vuelve a agregar de cerca:
//  N1 0 «no probó ser de ese contacto» en ninguno de los dos, ni al agregarse la 1.ª vez ni al volver a agregar (medido 13-12 con el gemelo:
//     al aceptar, quien acepta guarda el contacto pero su nativo recibe la llave de pareja en el repaso siguiente (≤ 6 s): en ese hueco
//     contesta la prueba de vida SIN firma y el otro, que ya pregunta firmado, la juzga MALA → «no probó» → enlace sin dueño)
//     Cuenta los DOS lados por separado (no_probo_A: recibe la aceptación; no_probo_B: acepta), alta por cercanía, lp firmado desde el acto.
//  N2 el enlace queda con dueño (A lo ve listo como B) y un texto de A llega a B por Bluetooth
//  N4 hermano: B borra a A (A queda «sin dueño») y lo vuelve a tener: el enlace se vuelve a probar en cuanto llega la llave (≤ 2,5 s, sin otra llamada)
//  N3 hermano: al borrar el contacto, su llave sale del nativo en el acto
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
  const nAg = logs.length;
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
  // N5 (revisora 8eb039d, arreglo V6): tras «Agregar» el enlace Bluetooth de A queda con deviceUUID = B (antes null: velocidad V6)
  r.N5_uuid = Array.from(A.win.bleInterface.connectedDevices.values()).some((d) => String(d && d.deviceUUID || '').toLowerCase() === idB.toLowerCase());
  // N6 chico 9 (diseño APROBADO 14-12): «Agregar» de cerca deja una línea por etapa, en orden, una sola vez y con el id truncado
  const ag = (q) => logs.slice(nAg).filter((l) => l.indexOf('[' + q + ']') >= 0 && /\[AGREGAR\]/.test(l));
  const etapas = (q, k) => ag(q).filter((l) => l.indexOf(' ' + k + ' e=') >= 0).map((l) => l.match(/ e=(\w+)/)[1]);
  const kB = '…' + idB.slice(-4), kA = '…' + idA.slice(-4), eA = etapas('A', kB), eB = etapas('B', kA);
  r.N6_A = eA.join(','); r.N6_B = eB.join(',');
  const enOrden = (l, q) => q.every((x, i) => l.indexOf(x) >= 0 && (i === 0 || l.indexOf(x) > l.indexOf(q[i - 1])));
  r.N6_agregar_etapas = enOrden(eA, ['visto', 'fila', 'pulso', 'sol1', 'acc_llega']) && enOrden(eB, ['req_llega', 'acc_sale'])
    && new Set(eA).size === eA.length && new Set(eB).size === eB.length && !ag('A').concat(ag('B')).some((l) => l.indexOf(idA) >= 0 || l.indexOf(idB) >= 0);
  // N2 un texto de A llega a B por ese mismo Bluetooth
  const openChat = async (p, name) => { const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === name); click(p.win, row); await sleep(500); return !!row; };
  const sendText = (p, t) => { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); };
  await openChat(A, 'B'); sendText(A, 'noprobo-n2');
  r.N2_texto_bt = await wait(() => B.win.document.body.textContent.indexOf('noprobo-n2') >= 0, 20);
  // N4 (hermano, 14-12): un enlace «sin dueño» se vuelve a probar EN CUANTO llega la llave, sin esperar al repaso ni a otro enlace.
  //    B borra a A (su nativo deja la llave de A en el acto: N3) → B ya no puede comprobar la firma de A → en B «no probó» (medido
  //    14-12: es B, el que borró, quien lo dice; correcto: ya no lo tiene) y el enlace queda sin dueño. B vuelve a tener a A (por su
  //    tarjeta, sin aceptación de por medio): la llave llega a su nativo y el enlace se vuelve a probar → listo en los dos ≤ 2,5 s, sin otra llamada
  const linkA = () => { try { return A.win.bleInterface.linkOf(idB); } catch (e) { return 'error'; } };
  const pkA = ((B.win.bleInterface.getContacts().find((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === idA)) || {}).publicKey || null;
  const n4a = logs.length;
  const lpB = () => { try { return nB.linkFsm.fsm.lpN; } catch (e) { return -1; } }, lpB0 = lpB();
  B.win.bleInterface.removeContact(idA.toUpperCase());
  const linkB = () => { try { return B.win.bleInterface.linkOf(idA); } catch (e) { return 'error'; } };
  // medido en CI (rev/244f576): B, que borró, deja de tener el enlace como de A en el acto («ble→ninguno»); el «no probó» llega después
  //   (~15 s, de la prueba periódica) y para entonces el enlace ya se cortó: se vuelve a agregar en cuanto B lo deja sin dueño
  // CAMBIOS de la revisora (2bf1c6d): linkOf ≠ bluetooth en B sale solo por el borrado; lo que mide el arreglo (3c1c24f) es que el nativo
  //   de B, al cambiar sus claves, vuelve a probar EN EL ACTO el enlace ya probado (un lp nuevo antes de 3 s; el repaso periódico va a ~15 s)
  r.N4_reprueba_al_borrar = lpB0 >= 0 && await wait(() => lpB() > lpB0, 3);
  // F-90 (23-12): quién de los dos pregunta primero a los ~15 s depende de quién oyó algo más tarde (al borrado le llega ahora un aviso), y si es
  //   B no hay «no probó». Lo que importa se mira en el nativo de B: sin la llave de A el enlace deja de estar COMPROBADO; con ella, otra vez
  const probadoB = () => { try { return [...nB.linkFsm.fsm.peers.values()].some((p) => p.proven); } catch (e) { return null; } };
  r.N4_sin_dueno = r.N4_reprueba_al_borrar && await wait(() => probadoB() === false, 30) && !(nB.ackKeys && nB.ackKeys.has(idA)) && !(nB.addKeys && nB.addKeys.has(idA));
  const dials0 = (nA.stats.linkDials || 0) + (nB.stats.linkDials || 0), n4 = logs.length;
  B.win.bleInterface.addSharedContacts([{ nexoId: idA.toUpperCase(), name: 'A', publicKey: pkA }], null, { quiet: true });
  const t4 = Date.now();
  const listoN4 = await wait(() => linkA() === 'bluetooth' && linkB() === 'bluetooth' && probadoB() === true, 8);
  r.N4_listo_s = listoN4 ? Math.round((Date.now() - t4) / 100) / 10 : null; r.N4_llamadas_nuevas = (nA.stats.linkDials || 0) + (nB.stats.linkDials || 0) - dials0;
  r.N4_sin_dueno_reprobado = !!pkA && r.N4_reprueba_al_borrar && r.N4_sin_dueno && listoN4 && r.N4_listo_s <= 2.5 && r.N4_llamadas_nuevas === 0;
  // N3 (hermano, 14-12): al BORRAR el contacto su llave sale del nativo en el acto (no al repaso siguiente, 6 s): si no, el nativo
  //    seguía firmando y aceptando la prueba de vida de alguien que ya no es contacto (aquí A borra a B, su único contacto)
  const nativeHas = (n, nx) => !!((n.ackKeys && n.ackKeys.has(nx)) || (n.addKeys && n.addKeys.has(nx)));
  r.N3_antes_tiene = nativeHas(nA, idB);
  A.win.bleInterface.removeContact(idB.toUpperCase());
  await sleep(700);
  r.N3_borrar_quita_llave = r.N3_antes_tiene && !has(A, idB) && !nativeHas(nA, idB);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.contactos && r.borrado && r.reagregado && r.no_probo === 0 && r.no_probo_A === 0 && r.no_probo_B === 0 && r.listo === 'bluetooth' && r.N5_uuid && r.N6_agregar_etapas && r.N2_texto_bt && r.N3_borrar_quita_llave && r.N4_sin_dueno_reprobado && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('NOPROBO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_noprobo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_noprobo.txt'), logs.join('\n')); process.exit(1); });
