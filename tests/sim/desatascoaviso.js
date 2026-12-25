// F-180 (dueño 25-12, S24 y S23: «Desatasco repetido 3 veces en 2 min», sin que falte nada en el chat). Un aviso oculto largo (el propio «reenvíame
// esto» del desatasco) vuelve después de reabrir la app (quien lo mandó no vio su ✓✓ y sigue con lo ya cifrado): su clave ya se gastó y no está en ningún chat, porque no va en ninguno. Se pedía otra
// vez, y el otro nunca lo reenvía (es un aviso suyo): cada vez que llegaba, se volvía a pedir, sin fin.
//  D1  vuelve tras reabrir: se pide como mucho una vez; el otro contesta que eso no lo reenvía y no se pide más, aunque se reabra dos veces
//  D2  con un teléfono de antes, que no lo contesta: dos veces y para
// Uso: node desatascoaviso.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native, ls) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const win = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.NEXO_NET_RELAYS = RELAYS; w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); w.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; w.HTMLElement.prototype.scrollTo = function () {}; Object.keys(ls || {}).forEach((k) => w.localStorage.setItem(k, ls[k])); },
  }).window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { const t0 = Date.now(); for (let i = 0; i < s * 5; i++) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };
(async () => {
  const r = { prueba: 'desatascoaviso' }, fallos = [], ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info === undefined ? '' : ' ' + JSON.stringify(info))); };
  RELAYS = ['ws://127.0.0.1:9']; // solo Bluetooth
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const fin = () => { r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; console.log('DESATASCOAVISO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_desatascoaviso.txt'), logs.join('\n')); process.exit(fallos.length ? 1 : 0); };
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola');
  r.contactos_s = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 40);
  const cuenta = (re) => logs.filter((l) => re.test(l)).length, pide = () => cuenta(/\[B\].*Desatasco con .*: le pido que reenvíe/), vuelve = () => cuenta(/\[B\].*llega repetido y no está guardado/);
  const enlace = () => wait(() => A.win.bleInterface.linkOf(idB) === 'bluetooth' && B.win.bleInterface.linkOf(idA) === 'bluetooth', 60);
  // la app se cierra y se abre: lo del teléfono sigue, salvo (olvida) lo que ya no cabía en la lista de lo atendido (300)
  const reabrir = async (olvida) => {
    const ls = {}; for (let i = 0; i < B.win.localStorage.length; i++) { const k = B.win.localStorage.key(i); if (!(olvida && k === 'nexo_rx_prot')) ls[k] = B.win.localStorage.getItem(k); }
    nB.vida = (nB.vida || 0) + 1; B.win.close(); nB.destroyActivity(); await sleep(400); nB.load(); B = await boot('B', nB, ls); nA.setLoseRx(false); await enlace(); await sleep(8000);
  };
  // A pide a B ocho mensajes que no pudo leer: el aviso es largo, va en trozos. B lo atiende, pero su ✓✓ no llega: A sigue mandando lo ya cifrado
  const aviso = async (t) => {
    let leido = false;
    B.win.addEventListener('nexo:ble:messageReceived', (e) => { if (!leido && /"st":"rst"/.test(String(e.detail && e.detail.content))) { leido = true; nA.setLoseRx(true); } }, true);
    for (let i = 0; i < 8; i++) A.win.NEXO_resyncNote(idB, 'msg' + (1700000000000 + i) + t + 'falta' + i, 'DUP');
    r['leido_' + t] = await wait(() => leido, 60); await sleep(500);
  };
  const avisos = async () => (await A.win.vaultLoadMessages(idB)).filter((m) => m._own && /"st":"rst"/.test(String(m.content))).map((m) => m.status);
  // D1
  await enlace(); await aviso('uno'); r.D1_antes = await avisos();
  await reabrir(true); await wait(() => vuelve() > 0, 30); await sleep(8000); const v1 = vuelve(), p1 = pide(); await reabrir(false); await reabrir(false);
  r.D1_cuentas = { volvio: v1, pidio1: p1, pidio3: pide(), volvio3: vuelve(), aviso: await avisos() };
  ok('D1_vuelve_a_llegar', v1 > 0, r.D1_cuentas); ok('D1_una_vez_como_mucho', p1 <= 1 && pide() === p1, r.D1_cuentas);
  ok('D1_queda_confirmado', r.D1_cuentas.aviso.length > 0 && r.D1_cuentas.aviso.every((s) => /delivered|read/.test(s)), r.D1_cuentas);
  // D2: A es de antes y no contesta a lo que no puede reenviar
  A.win.NEXO_resyncOnAct = () => {};
  await sleep(16000); await aviso('dos'); const p2 = pide(); await reabrir(true); for (let i = 0; i < 3; i++) await reabrir(false);
  r.D2_pidio = pide() - p2; ok('D2_dos_y_para', r.D2_pidio >= 1 && r.D2_pidio <= 2, r.D2_pidio);
  fin();
})().catch((e) => { console.log('DESATASCOAVISO ' + JSON.stringify({ prueba: 'desatascoaviso', resultado: 'FALLO', fallos: [String((e && e.stack) || e).slice(0, 500)] })); process.exit(1); });
