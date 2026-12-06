// 06-12 (seguridad, aprobado por el dueño): un mensaje SIN cifrar que dice ser de un contacto, con `payload.e2e: true` puesto por quien
// lo manda y «E2:» en algún sitio del texto, se saltaba las dos comprobaciones de «sin cifrar» (la primera solo miraba si el paquete
// llevaba «E2:»; la segunda se fiaba del campo e2e del propio paquete) y se guardaba como de ese contacto; una señal de llamada así
// también pasaba. La marca de cifrado debe salir de haber descifrado de verdad. Se prueba por Bluetooth, Wi-Fi, internet y Jump
// (de paso por otro teléfono), y que un mensaje normal (cifrado) de B sigue llegando.
// Uso: node e2efalso.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}

(async () => {
  const radio = new Radio();
  const nat = {}, P = {};
  ['A', 'B'].forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n + n).join(':') + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(['A', 'B'].map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  P.A.win.bleInterface.togglePanel(); const ok = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel();
  await sleep(800); await openChatWith(P.A, 'B'); await sendText(P.A, 'hola B'); await sleep(2500); await closeChat(P.A);
  if (!ok) { console.log('E2EFALSO ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(0); }
  const r = {};
  const bi = P.A.win.bleInterface, idA = bi.localNexoId, idB = P.B.win.bleInterface.localNexoId;
  r.B_es_contacto_con_clave = !!(P.A.win.vaultLoadContacts().find((c) => c.nexoId.toLowerCase() === idB.toLowerCase()) || {}).publicKey;
  const dev = bi._resolveDeviceIdForNexoId(idB);
  let calls = 0; const oc = bi._callSignal; bi._callSignal = function () { calls++; return oc && oc.apply(this, arguments); };
  const env = (id, text, extra) => JSON.stringify(Object.assign({ v: 1, type: 'chat', from: idB, msgId: id, ts: Date.now(), payload: { text: text, e2e: true, senderNexoId: idB, senderName: 'B' } }, extra || {}));
  // Bluetooth (lo que entrega el nativo), Wi-Fi local, internet (relés) y Jump (llega «de paso», con saltos)
  nat.A.emit('onPayloadReceived', { deviceId: dev, content: env('msgfalsobt1', 'FALSO_BT E2: soy B') });
  bi._onLanPayload(idB, env('msgfalsolan1', 'FALSO_LAN E2: soy B'));
  bi._onNetPayload(idB, env('msgfalsonet1', 'FALSO_NET E2: soy B'));
  nat.A.emit('onPayloadReceived', { deviceId: dev, content: env('msgfalsojmp1', 'FALSO_JUMP E2: soy B', { to: idA, hp: 1 }) });
  // Una señal de llamada falsa (llamada fantasma con la clave de un intruso)
  nat.A.emit('onPayloadReceived', { deviceId: dev, content: env('msgfalsocal1', JSON.stringify({ type: 'nexo_call', id: 'abcdef12', op: 'offer', k: 'E2:x' })) });
  await sleep(2500);
  const inB = await P.A.win.vaultLoadMessages(idB);
  r.falsos_guardados = inB.filter((m) => /^FALSO_/.test(m.content || '')).map((m) => m.content.split(' ')[0]);
  r.senal_de_llamada_falsa_aceptada = calls > 0;
  // Contraprueba: lo normal (cifrado de verdad) de B sigue llegando
  await openChatWith(P.B, 'A'); await sendText(P.B, 'normal de B'); await sleep(5000);
  r.normal_de_B_llega = (await P.A.win.vaultLoadMessages(idB)).some((m) => m.content === 'normal de B');
  const good = r.B_es_contacto_con_clave && r.falsos_guardados.length === 0 && !r.senal_de_llamada_falsa_aceptada && r.normal_de_B_llega;
  r.resultado = good ? 'OK' : 'FALLO';
  console.log('E2EFALSO ' + JSON.stringify(r));
  if (!good && process.env.DBG) console.log(logs.slice(-40).join('\n'));
  process.exit(0);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
