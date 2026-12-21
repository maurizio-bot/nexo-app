// S-16b (diag. 3588/3592: «sd … sin firma válida o fuera de tiempo» y la respuesta de sincronía ignorada). Quien CONTESTA un «ss»
// guarda la sesión 120 s en memoria (ble_sync SESSION_MS); el número del «ss» vale 24 h. Si entre su «sr» y el «sd» de quien pidió
// pasan más de 120 s en ese teléfono (2.º plano/doze, relé, aceptar tarde) o se reinicia, el «sd» se tira y nadie vuelve a pedir:
// esa vuelta de sincronía se pierde. Aquí B contesta y su reloj salta 130 s (como tras un rato dormido) antes de que llegue el «sd».
// Debe pasar: B igual recupera el texto de A que había perdido (vuelve a pedir la sincronía). Uso: node sdtarde.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k)); if (!a) return d; const v = a.split('=')[1]; return v === undefined ? true : Number(v); };
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: arg('io-delay', 0), asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
// Lo que recibe cada teléfono por radio
const air = {};
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { (air[this.name] = air[this.name] || []).push(String(chunk)); return orig.call(this, from, chunk, source); };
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
// Pulsa el "+" de la fila del teléfono `name` en "dispositivos nuevos" (puede haber otros listados)
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
const status = (p, text) => { const el = Array.from(p.win.document.querySelectorAll('#messages-container .message.own')).find((m) => m.textContent.indexOf(text) >= 0); const s = el && el.querySelector('.msg-status'); return s ? s.className.replace('msg-status status-', '') : null; };
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }

(async () => {
  const radio = new Radio();
  const names = ['A', 'B'];
  const nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n + n).join(':') + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const id = (n) => P[n].win.bleInterface.localNexoId;
  const r = { prueba: 'sdtarde', build: path.basename(buildDir) };
  P.A.win.bleInterface.togglePanel(); r.empareja = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel(); await sleep(800);
  const idA = id('A'), idB = id('B');
  const has = async (p, cid, t) => (await p.win.vaultLoadMessages(cid)).filter((m) => (m.content || m.text) === t);
  const sendAndWait = async (p, other, cid, t) => { await sendText(p, t); return waitFor(async () => (await has(other, cid, t)).length > 0, 30000); };
  await openChatWith(P.A, 'B');
  for (const t of ['A0 hola', 'A1 se pierde en B', 'A2 B lo borra']) r['llega_' + t.substring(0, 2)] = await sendAndWait(P.A, P.B, idA, t);
  await closeChat(P.A);
  await openChatWith(P.B, 'A');
  for (const t of ['B0 hola', 'B1 se pierde en A', 'B2 ok']) r['llega_' + t.substring(0, 2)] = await sendAndWait(P.B, P.A, idB, t);
  await closeChat(P.B);
  await sleep(3000);
  const cB = P.A.win.vaultLoadContacts().find((c) => c.nexoId.toLowerCase() === idB.toLowerCase()) || {};
  r.pareja_con_clave = cB.proto === 2 && !!cB.publicKey;
  // (1) las pérdidas
  const a1 = (await has(P.B, idA, 'A1 se pierde en B'))[0] || {};
  const a1id = a1.msgId, a1ts = Number((/^msg_?(\d{13})/.exec(a1id || '') || [])[1] || 0);
  await P.B.win.vaultSaveMessages(idA, (await P.B.win.vaultLoadMessages(idA)).filter((m) => m.msgId !== a1id));
  const b1id = ((await has(P.A, idB, 'B1 se pierde en A'))[0] || {}).msgId;
  await P.A.win.vaultSaveMessages(idB, (await P.A.win.vaultLoadMessages(idB)).filter((m) => m.msgId !== b1id));
  const a2id = ((await has(P.B, idA, 'A2 B lo borra'))[0] || {}).msgId;
  await P.B.win.vaultDeleteMessage(idA, a2id);
  // 02-12 (dueño, diag. vivo↔S24↔tablet 3205): una pérdida VIEJA (de hace días, de versiones anteriores) se recupera igual pero
  // SIN alarma (sin síntoma ni diagnóstico automático); solo cuenta aparte como «viejos recuperados»
  const tpl = ((await has(P.A, idB, 'A0 hola'))[0]) || {};
  const oldTs = Date.now() - 5 * 86400000, oldId = 'msg' + oldTs + 'viejo9x';
  await P.A.win.vaultSaveMessages(idB, (await P.A.win.vaultLoadMessages(idB)).concat([Object.assign({}, tpl, { msgId: oldId, id: oldId, content: 'A9 viejo', text: 'A9 viejo', timestamp: oldTs, status: 'read' })]));
  await sleep(500);
  r.perdidas_hechas = !!a1id && !!b1id && !!a2id && !(await has(P.B, idA, 'A1 se pierde en B')).length && !(await has(P.A, idB, 'B1 se pierde en A')).length;
  // B contesta el «ss» de A y, justo después, su reloj avanza 130 s (el «sd» de A le llega «tarde»)
  const ab = P.B.win.bleInterface.ackSystem, realAns = ab._syncAnswered, RealNow = P.B.win.Date.now.bind(P.B.win.Date);
  let salto = 0, saltos = 0;
  P.B.win.Date.now = () => RealNow() + salto;
  ab._syncAnswered = function() { const v = realAns.apply(this, arguments); if (!saltos++) salto += 130000; return v; };
  const bi = P.A.win.bleInterface; bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idB), idB);
  r.B_recupera_A1_s = await waitFor(async () => (await has(P.B, idA, 'A1 se pierde en B')).length > 0, 90000);
  r.B_sd_tirado = logs.some((l) => /\[B\].*«sd» de .* sin firma válida o fuera de tiempo/.test(l));
  r.saltos = saltos;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.pareja_con_clave && r.perdidas_hechas && saltos > 0 && r.B_recupera_A1_s != null;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SDTARDE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_sdtarde.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SDTARDE ' + JSON.stringify({ prueba: 'sdtarde', resultado: 'FALLO', error: String(e && e.message) })); fs.writeFileSync(path.join(__dirname, 'last_logs_sdtarde.txt'), logs.join('\n')); process.exit(1); });
