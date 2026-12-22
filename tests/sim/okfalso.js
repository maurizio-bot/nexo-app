// SEG-M5: lo que se descarta no se confirma. Un texto largo o un archivo por trozos que no llegó cifrado se descarta y NO sale su
// confirmación (✓✓), por Bluetooth, Wi-Fi, internet y Jump; y el mensaje de verdad con ese mismo id entra después.
// Uso: node okfalso.js <dir_build>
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
  if (!ok) { console.log('OKFALSO ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(0); }
  const r = {}, wait = async (f, s) => { for (let k = 0; k < s * 10; k++) { if (await f()) return true; await sleep(100); } return false; };
  const bi = P.A.win.bleInterface, ack = bi.ackSystem, idA = bi.localNexoId.toLowerCase(), idB = P.B.win.bleInterface.localNexoId.toLowerCase();
  const conf = new Set(), of = ack._sendFinalAck, oa = ack.sendAck;
  ack._sendFinalAck = function (d, id) { conf.add(id); return of.apply(this, arguments); };
  ack.sendAck = function (d, id) { conf.add(id); return oa.apply(this, arguments); };
  const M = 'CC:CC:CC:CC:CC:03', EXTR = 'nxzzzz9999';
  const porBT = (o) => nat.A.emit('onPayloadReceived', { deviceId: M, content: JSON.stringify(o) });
  const porLAN = (o) => bi._onLanPayload(idB, JSON.stringify(o)), porNET = (o) => bi._onNetPayload(idB, JSON.stringify(o));
  const manda = (via, t, id, cuerpo, fr, extra) => { const n = 2, m = Math.ceil(cuerpo.length / 2); [cuerpo.slice(0, m), cuerpo.slice(m)].forEach((d, i) => via(Object.assign({ v: 2, t, m: id, i, n, d }, i ? {} : Object.assign({ f: 'B', fr, ts: Date.now(), seq: 90 }, t === 'f' ? { tp: 'image', mt: 'image/jpeg', fs: 300 } : {}, extra || {})))); };
  const TXT = 'FALSO ' + 'x'.repeat(300), FOTO = Buffer.from(TXT).toString('base64'), ids = [];
  const pon = (via, t, id, fr, extra) => { ids.push(id); manda(via, t, id, t === 'c' ? TXT : FOTO, fr, extra); };
  pon(porBT, 'c', 'msgokbtc', idB); pon(porBT, 'f', 'msgokbtf', idB);
  pon(porLAN, 'c', 'msgoklanc', idB); pon(porLAN, 'f', 'msgoklanf', idB);
  pon(porNET, 'c', 'msgoknetc', idB); pon(porNET, 'f', 'msgoknetf', idB);
  pon(porBT, 'c', 'msgokjmpc', idB, { dt: idA, hp: 1 }); pon(porBT, 'f', 'msgokjmpf', idB, { dt: idA, hp: 1 });
  pon(porBT, 'c', 'msgokextc', EXTR); pon(porBT, 'f', 'msgokextf', EXTR); pon(porBT, 'f', 'msgokexta', EXTR, { tp: 'avbig' }); pon(porBT, 'f', 'msgokexts', EXTR, { tp: 'stmedia' });
  pon(porBT, 'f', 'msgokfx', EXTR, { tp: 'fenix' });
  pon(porBT, 'c', 'msgoksello', 'sx:basura');
  r.juntados = await wait(() => ids.every((id) => !ack.incomingBuffers.has(id)), 10);
  await sleep(1500);
  r.confirmados_en_falso = ids.filter((id) => conf.has(id) || (ack.completedMessages.get(id) && !ack.completedMessages.get(id).pending));
  r.extrano_agregado = P.A.win.vaultLoadContacts().some((c) => String(c.nexoId).toLowerCase() === EXTR);
  r.guardado = (await P.A.win.vaultLoadMessages(idB)).concat(await P.A.win.vaultLoadMessages(EXTR)).filter((m) => ids.includes(m.msgId || m.messageId || m.id)).map((m) => m.msgId || m.messageId || m.id);
  // B (contacto de verdad, cifrado) manda una foto de perfil/estado/trozo de Fénix con un id que no es de los suyos: tampoco se confirma
  const ackB = P.B.win.bleInterface.ackSystem, devA = P.B.win.bleInterface._resolveDeviceIdForNexoId(idA), cif = { msgokcifa: 'avbig', msgokcifg: 'gavbig', msgokcifs: 'stmedia', msgokciff: 'fenix' };
  const abiertos = new Set(), od = ack._dispatchFileComplete; ack._dispatchFileComplete = function (id, d, m, done, w) { abiertos.add(id); return od.apply(this, arguments); };
  for (const id of Object.keys(cif)) { Promise.resolve(ackB.sendFile(devA, id, FOTO, { type: cif[id], name: 'x', mime: 'image/jpeg', to: idA })).catch(() => {}); await wait(() => abiertos.has(id), 20); await sleep(300); const st = ackB.outgoingStreams.get(id); if (st) { try { st.abort(); } catch (e) {} ackB.outgoingStreams.delete(id); } } // (sin confirmar, B lo reintentaría: se corta para mandar el siguiente)
  r.cifrados_llegan = Object.keys(cif).every((id) => abiertos.has(id)); r.cuales = [...abiertos]; r.cifrados_confirmados = Object.keys(cif).filter((id) => conf.has(id));
  ack._dispatchFileComplete = od;
  // El de verdad: B escribe uno largo, se adelanta uno falso con su id, y el de B tiene que entrar igual
  let mudo = true; const oe = nat.A.emit;
  nat.A.emit = function (ev, d) { if (mudo && ev === 'onPayloadReceived' && d && d.deviceId !== M) return; return oe.apply(this, arguments); };
  const largo = 'DE VERDAD ' + 'z'.repeat(400);
  await openChatWith(P.B, 'A'); await sendText(P.B, largo);
  let idV = null;
  r.B_lo_tiene = await wait(async () => { const m = (await P.B.win.vaultLoadMessages(idA)).find((x) => x.content === largo); idV = m && (m.msgId || m.messageId || m.id); return !!idV; }, 10);
  manda(porBT, 'c', idV, TXT, idB); await sleep(1000);
  mudo = false;
  r.el_de_verdad_llega = await wait(async () => (await P.A.win.vaultLoadMessages(idB)).some((m) => m.content === largo), 90);
  const good = r.juntados && !r.confirmados_en_falso.length && r.cifrados_llegan && !r.cifrados_confirmados.length && !r.extrano_agregado && !r.guardado.length && r.B_lo_tiene && r.el_de_verdad_llega;
  r.resultado = good ? 'OK' : 'FALLO';
  console.log('OKFALSO ' + JSON.stringify(r));
  if (process.env.DBG) console.log(logs.slice(-60).join('\n'));
  process.exit(0);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
