// F-80b (reglas de Mau, 23-12) — CUÁNDO se comparan los chats y CUÁNTO se recupera. Dos teléfonos SOLO por Bluetooth (sin internet):
//  R1  volver a la app: una comparación por contacto y nada más, aunque quede una diferencia y el chat siga abierto 40 s; ni al entrar en un chat,
//      ni al rehacerse el enlace;
//  R3  una diferencia que nadie puede cubrir (vídeo de hace días sin su archivo) no se vuelve a repasar: en la apertura siguiente, ni un «sd»;
//  R4  200 KB de texto atrasados: al volver, como mucho 100 KB y lo más reciente primero; el resto NO sigue solo; deslizar (R2) trae otros 100 KB;
//  R5  un archivo ya entregado que el otro perdió no se vuelve a mandar solo.
// Uso: node apertura.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function addFound(p) {
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = p.win.document.querySelector('#ble-new-device > div button'); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000); return !!add;
}
async function openChatWith(p, name) { let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); } click(p.win, row); await sleep(600); return !!row; }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
const mid = (m) => m.msgId || m.messageId || m.id;
const texts = async (p, nx) => (await p.win.vaultLoadMessages(nx)).filter((m) => m && typeof m.content === 'string');
const has = async (p, nx, t) => (await texts(p, nx)).some((m) => m.content === t);
// Pierde un mensaje sin lápida (como un relé congelado o un guardado que falló): se reescribe la lista sin él
async function lose(p, nx, pred) {
  const all = await p.win.vaultLoadMessages(nx);
  const keep = all.filter((m) => !pred(m));
  await p.win.vaultSaveMessages(nx, keep);
  return all.length - keep.length;
}
// Deslizar hacia arriba al final del chat (el gesto de verdad, como chatpull.js)
function puller(p) {
  const W = p.win, mc = W.document.getElementById('messages-container');
  Object.defineProperty(mc, 'scrollTop', { value: 4200, configurable: true });
  Object.defineProperty(mc, 'scrollHeight', { value: 5000, configurable: true });
  Object.defineProperty(mc, 'clientHeight', { value: 800, configurable: true });
  const touch = (type, y) => { const ev = new W.Event(type, { bubbles: true, cancelable: true }); ev.touches = type === 'touchend' ? [] : [{ clientY: y, clientX: 150 }]; mc.dispatchEvent(ev); };
  return async () => { W.__nexoChatPullAt = 0; touch('touchstart', 600); for (let y = 590; y >= 200; y -= 10) touch('touchmove', y); touch('touchend', 200); await sleep(400); return W.__nexoChatPullAt > 0; };
}
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'apertura', build: path.basename(buildDir) };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('APERTURA ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_apertura.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  A.win.bleInterface.togglePanel(); if (!(await addFound(A))) { r.error = 'no empareja'; return fin(false); } A.win.bleInterface.togglePanel();
  // lo que cada teléfono manda por su enlace: peticiones («ss») y pasos («sd») de la comparación
  const sale = [];
  [A, B].forEach((p) => { const bi = p.win.bleInterface, o = bi._sendMessageNative; bi._sendMessageNative = function (dev, s) { const m = /"t":"(ss|sd)"/.exec(String(s)); if (m) sale.push({ p: p.name, t: m[1], at: Date.now() }); return o.apply(this, arguments); }; });
  const cuenta = (t, desde, p) => sale.filter((x) => x.t === t && x.at >= desde && (!p || x.p === p)).length;
  const vis = (p, si) => { Object.defineProperty(p.win.document, 'hidden', { value: !si, configurable: true }); Object.defineProperty(p.win.document, 'visibilityState', { value: si ? 'visible' : 'hidden', configurable: true }); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); };
  // salir de la app y volver, como en el teléfono: la vista web y el aviso nativo
  const vuelve = async (p) => { vis(p, false); await sleep(2500); const t = Date.now(); vis(p, true); p.win.bleInterface._lastResumeAt = 0; p.win.bleInterface._onAppResumed('nativo'); return t; };
  await openChatWith(A, 'B'); await openChatWith(B, 'A');
  for (let i = 1; i <= 2; i++) { sendText(A, 'a' + i); await sleep(700); sendText(B, 'b' + i); await sleep(700); }
  r.emparejados = (await wait(async () => (await has(B, idA, 'a2')) && (await has(A, idB, 'b2')), 40)) === true;
  vis(B, false); // B, en segundo plano: solo contesta
  await sleep(16000);

  // R5 y R3: dos vídeos/archivos de A que B no tiene: uno entregado hace 5 días y sin su archivo; otro entregado, con él
  const guardados = async (p, nx, l) => p.win.vaultSaveMessages(nx, (await p.win.vaultLoadMessages(nx)).concat(l).sort((a, b) => a.timestamp - b.timestamp));
  const tpl = (await texts(A, idB)).find((m) => m.content === 'a1'), viejo = (dias, suf, x) => { const ts = Date.now() - dias * 86400000, id = 'msg' + ts + suf; return Object.assign({}, tpl, { msgId: id, id, timestamp: ts, seq: undefined, status: 'delivered' }, x); };
  await guardados(A, idB, [viejo(5, 'sinarch', { content: '', text: '', attachmentType: 'video', attMissing: true, attachmentMeta: { name: 'v.mp4', size: 5e6 } }),
    viejo(4, 'conarch', { content: '', text: '', attachmentType: 'file', attachmentPayload: 'data:text/plain;base64,' + Buffer.from('entregado '.repeat(300)).toString('base64'), attachmentMeta: { name: 'x.txt', size: 3000, mime: 'text/plain' } })]);
  const archB = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => /conarch$/.test(m.msgId || '')).length;
  // R1: A vuelve a la app con el chat abierto y se queda mirando 40 s
  const t1 = await vuelve(A);
  r.R1_compara_s = await wait(() => cuenta('ss', t1, 'A') >= 1, 12);
  await sleep(40000);
  r.R1_peticiones_40s = cuenta('ss', t1);
  r.R1_pasos_40s = cuenta('sd', t1);
  r.R5_archivo_no_vuelve = (await archB()) === 0;
  // …entra y sale del chat, y se corta y se rehace el enlace
  const t2 = Date.now();
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(500); await openChatWith(A, 'B'); await sleep(2500);
  radio.block(nA, nB); r.R1_cortado = (await wait(() => A.win.bleInterface.linkOf(idB) !== 'bluetooth', 30)) === true;
  await sleep(1500); radio.unblock(nA, nB); r.R1_rehecho = (await wait(() => A.win.bleInterface.linkOf(idB) === 'bluetooth', 60)) === true; await sleep(6000);
  r.R1_peticiones_sin_abrir = cuenta('ss', t2);
  // R3: otra apertura con la misma diferencia imposible
  const t3 = await vuelve(A);
  r.R3_compara = (await wait(() => cuenta('ss', t3, 'A') >= 1, 12)) === true; await sleep(6000);
  r.R3_pasos = cuenta('sd', t3);

  // R4: 50 textos de 4 KB de A que B no tiene (de ayer, uno por minuto)
  const base4 = Date.now() - 26 * 3600000, N = 50, K = 4096;
  await guardados(A, idB, Array.from({ length: N }, (_, i) => { const ts = base4 + i * 60000, c = ('g' + String(i).padStart(2, '0') + ' ').padEnd(K, 'z'); return Object.assign({}, tpl, { msgId: 'msg' + ts + 'g' + String(i).padStart(2, '0'), id: 'msg' + ts + 'g' + String(i).padStart(2, '0'), timestamp: ts, seq: undefined, status: 'delivered', content: c, text: c }); }));
  const enB = async () => (await B.win.vaultLoadMessages(idA)).map((m) => (/^g(\d\d) z/.exec(String(m.content || '')) || [])[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
  const quieto = async (min, s) => { let n = -1, t = Date.now(), t0 = t; while (Date.now() - t0 < s * 1000) { const k = (await enB()).length; if (k !== n) { n = k; t = Date.now(); } if (n >= min && Date.now() - t > 9000) break; await sleep(500); } return enB(); };
  await vuelve(A);
  const l1 = await quieto(1, 60);
  r.R4_primera = l1.length; r.R4_kb = Math.round(l1.length * K / 1024); r.R4_mas_viejo = l1[0];
  r.R4_ok = l1.length > 15 && l1.length * K <= 100 * 1024 && l1[0] === N - l1.length; // seguidos, desde el final
  await sleep(17000); r.R4_no_sigue_solo = (await enB()).length === l1.length;
  r.R2_desliza = await puller(A)();
  const l2 = await quieto(l1.length + 1, 60);
  r.R2_segunda = l2.length; r.R2_ok = l2.length > l1.length + 15 && (l2.length - l1.length) * K <= 100 * 1024;
  r.R5_archivo_sigue_fuera = (await archB()) === 0;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  fin(r.emparejados && r.R1_compara_s && r.R1_peticiones_40s === 1 && r.R1_cortado && r.R1_rehecho && r.R1_peticiones_sin_abrir === 0 && r.R3_compara && r.R3_pasos === 0 && r.R4_ok && r.R4_no_sigue_solo && r.R2_desliza && r.R2_ok
    && r.R5_archivo_no_vuelve && r.R5_archivo_sigue_fuera && !r.errores.length);
})().catch((e) => { console.log('APERTURA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_apertura.txt'), logs.join('\n')); process.exit(1); });
