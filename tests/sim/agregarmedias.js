// Diag. automáticos 3232 (Vivo Y03 nuevo ↔ S24, 05-12 23:50, «agregar de cerca tardó 29,5 s»), fallo (2): mientras dos teléfonos se
// agregan de cerca hay un rato en que UNO ya tiene al otro como contacto (con su llave: firma la prueba de vida `lp`) y el OTRO aún no
// (su aceptación no le ha llegado). El que no tiene la llave contestaba la `lp` firmada sin firma → el primero la leía como «no probó ser
// él» (MALA → idFail): el enlace bueno quedaba SIN DUEÑO y LinkDial volvía a llamar por otra dirección (2.º enlace MTU 23 → ble→ninguno).
// Aquí: B pide agregar a A (su solicitud de cerca lleva la llave de A, dicha en el kx de A); A acepta (en el simulador, sola) y a B no le
// llega la aceptación (se pierde, como con MTU 23). A queda con la llave de B; B solo con su solicitud pendiente.
//  M1  A nunca lee una respuesta de B como «no probó ser él» (0 respuestas MALA en la máquina de enlaces de A);
//  M2  el enlace A↔B sigue con dueño en A (B listo por Bluetooth, sin idFail);
//  M3  A no abre un 2.º enlace con B (≤ 1 dirección de B en las tablas de A durante la prueba).
// Uso: node agregarmedias.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(500);
  return !!add;
}
const wait = async (c, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(100); } return null; };
const hexOf = (a) => String(a || '').toLowerCase().replace(/[^0-9a-f]/g, '');

(async () => {
  const r = { prueba: 'agregarmedias', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { nearAutoAccept: false }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const biA = A.win.bleInterface, biB = B.win.bleInterface;
  const idA = biA.localNexoId.toLowerCase(), idB = biB.localNexoId.toLowerCase();
  // a B no le llega la aceptación de A (se pierde por el camino, como con el enlace lento del Vivo)
  const origNear = biB._onNearReq;
  let accTirados = 0;
  biB._onNearReq = function (dev, p, late) { if (p && p.k === 'acc') { accTirados++; return; } return origNear.apply(this, arguments); };
  // lo que A lee de cada respuesta a su prueba de vida
  const checks = { ok: 0, sinclave: 0, mala: 0 };
  const fsm = nA.linkFsm, origAck = fsm.lpAck.bind(fsm);
  fsm.lpAck = function (mac, id, check) { if (checks[check] !== undefined) checks[check]++; return origAck.apply(null, arguments); };
  // direcciones de B en las tablas de A
  const bMacs = new Set([hexOf(nB.address), hexOf(nB.initAddress)]);
  let maxBLinks = 0;
  const watch = setInterval(() => { try { const s = new Set(); nA.clients.forEach((v, k) => { if (bMacs.has(hexOf(k))) s.add(hexOf(k)); }); nA.serverConnected.forEach((v, k) => { if (bMacs.has(hexOf(k))) s.add(hexOf(k)); }); maxBLinks = Math.max(maxBLinks, s.size); } catch (e) {} }, 200);

  // B ve a A en «Agregar» y espera a tener su llave dicha de cerca (kx), como en la vida real tras unos segundos con el panel abierto
  biB.togglePanel();
  const pA = await addFound(B, 'A');
  r.b_pide = pA;
  r.b_llave_de_a = await wait(() => { const o = (biB._reqStore('nexo_req_out') || []).find((x) => x.id === idA); const k = biB._kxPeers && biB._kxPeers.get(idA); return !!(o && (o.pk || (k && k.pk))); }, 20000) !== null;
  r.a_agrega_s = await wait(() => nA.ackKeys && nA.ackKeys.has(idB), 30000); // A ya tiene la llave de B (se la dio a su nativo)
  // A, ya con la llave de B, vuelve a probar el enlace firmado (setAckKeys → keys): se deja correr el reloj de la prueba de vida
  await sleep(45000);
  clearInterval(watch);
  const snap = (() => { try { return nA.linkFsm.snap(idB, Date.now()); } catch (e) { return null; } })();
  r.acc_tirados = accTirados;
  r.M1_respuestas = checks;
  r.M2_estado = snap ? (snap.state || (snap.base && snap.base.state)) : null;
  r.M2_listo = !!biA._bleReadyFor(idB);
  r.M3_direcciones_b = maxBLinks;
  r.b_tiene_a = !!(nB.ackKeys && nB.ackKeys.has(idA));
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.b_pide && r.b_llave_de_a && accTirados > 0 && r.a_agrega_s !== null && !r.b_tiene_a && checks.mala === 0 && (checks.ok + checks.sinclave) > 0 && r.M2_listo && maxBLinks <= 1 && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('AGREGARMEDIAS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_agregarmedias.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('AGREGARMEDIAS ' + JSON.stringify({ prueba: 'agregarmedias', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_agregarmedias.txt'), logs.join('\n')); process.exit(1); });
