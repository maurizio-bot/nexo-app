// F-24 (#46) — LO MÍO QUE PERDÍ YO: un texto que escribí, que el otro tiene, y que en MI teléfono ya no está, no volvía nunca (la sincronía solo
// manda cada quien lo suyo, y nadie puede mandarme mensajes con mi nombre). Ahora mi teléfono guarda aparte la huella de lo que escribí
// (vault_mios.js), se lo pide al otro y solo lo acepta si coincide. Dos teléfonos por Bluetooth, almacén y cifrado de verdad:
//   (1) A escribe 5 textos (uno largo), entregados; una sincronía. A pierde tres y borra otro; en B uno de los perdidos se CAMBIA y además se
//       inventa uno que A nunca escribió;
//   (2) una sincronía → A recupera el corto y el largo: una vez, como suyos, con ✓✓ y con su hora; y lo dice;
//   (3) ni el cambiado ni el inventado entran, y el borrado por A no vuelve;
//   (4) otra sincronía no los repite, y a B no le llega nada otra vez.
// Contraprueba con la build anterior: no vuelve nada.
// Uso: node sincromios.js <dir_build>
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
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 400))));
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
  const radio = new Radio(), names = ['A', 'B'], nat = {}, P = {};
  names.forEach((n, i) => { nat[n] = new NativePhone(n, Array(5).fill(n + n).join(':') + ':0' + (i + 1), opts); radio.add(nat[n]); nat[n].load(); });
  (await Promise.all(names.map((n) => boot(n, nat[n])))).forEach((p) => { P[p.name] = p; });
  const r = { prueba: 'sincromios', build: path.basename(buildDir) };
  P.A.win.bleInterface.togglePanel(); r.empareja = await addFound(P.A, 'B'); P.A.win.bleInterface.togglePanel(); await sleep(800);
  const idA = P.A.win.bleInterface.localNexoId, idB = P.B.win.bleInterface.localNexoId;
  const has = async (p, cid, t) => (await p.win.vaultLoadMessages(cid)).filter((m) => (m.content || m.text) === t);
  const largo = 'A4 largo ' + 'ñandú €'.repeat(60), textos = ['A0 hola', 'A1 se pierde en A', 'A2 A lo borra', 'A3 se pierde y B lo cambia', largo];
  await openChatWith(P.A, 'B');
  r.llegan = true;
  for (const t of textos) { await sendText(P.A, t); if ((await waitFor(async () => (await has(P.B, idA, t)).length > 0, 30000)) == null) r.llegan = false; }
  r.dobles = await waitFor(async () => (await P.A.win.vaultLoadMessages(idB)).filter((m) => m._own && textos.includes(m.content) && m.status === 'delivered').length === textos.length, 15000);
  await closeChat(P.A);
  const nSync = () => logs.filter((l) => /\[A\].*\[SYNC\] nx\w+: (chat igual|\d+ día)/.test(l)).length;
  // una sincronía terminada (con reintento: si ya hay una en marcha, la nueva espera a que acabe)
  const sync = async () => { const n0 = nSync(), bi = P.A.win.bleInterface; return waitFor(async () => { if (nSync() > n0) return true; if (Math.floor(Date.now() / 250) % 12 === 0) bi.ackSystem.sendSessionSync(bi._resolveDeviceIdForNexoId(idB), idB); return false; }, 45000); };
  r.sync1 = await sync();
  await sleep(1500);
  const m = {}; for (const t of textos) m[t] = (await has(P.A, idB, t))[0] || {};
  await P.A.win.vaultDeleteMessage(idB, m['A2 A lo borra'].msgId);
  const fuera = [textos[1], textos[3], largo].map((t) => m[t].msgId);
  await P.A.win.vaultSaveMessages(idB, (await P.A.win.vaultLoadMessages(idB)).filter((x) => !fuera.includes(x.msgId)));
  const falso = 'msg' + (Date.now() - 60000) + 'inventa9x';
  const lb = (await P.B.win.vaultLoadMessages(idA)).map((x) => (x.msgId === m[textos[3]].msgId ? Object.assign({}, x, { content: 'A3 CAMBIADO por B', text: 'A3 CAMBIADO por B' }) : x));
  await P.B.win.vaultSaveMessages(idA, lb.concat([Object.assign({}, lb.find((x) => x.content === 'A0 hola'), { msgId: falso, messageId: falso, content: 'A9 inventado', text: 'A9 inventado', timestamp: Date.now() - 60000 })]));
  const visibles = async (p, cid) => (await p.win.vaultLoadMessages(cid)).filter((x) => !x.hidden).length;
  const nB0 = await visibles(P.B, idA);
  r.perdidos = !(await has(P.A, idB, textos[1])).length && !(await has(P.A, idB, largo)).length;
  r.sync2 = await sync();
  r.vuelve_corto_s = await waitFor(async () => (await has(P.A, idB, textos[1])).length > 0, 20000);
  r.vuelve_largo_s = await waitFor(async () => (await has(P.A, idB, largo)).length > 0, r.vuelve_corto_s == null ? 1000 : 20000);
  const v = [(await has(P.A, idB, textos[1]))[0], (await has(P.A, idB, largo))[0]];
  r.como_mios = v.every((x, i) => x && x._own === true && x.status === 'delivered' && x.msgId === fuera[i ? 2 : 0] && Math.abs(x.timestamp - m[i ? largo : textos[1]].timestamp) < 5000);
  r.lo_dice = logs.some((l) => /\[A\].*recuperé 2 mensaje\(s\) míos/.test(l)) && /Mensajes tuyos que faltaban en este teléfono y han vuelto: 2/.test(P.A.win.document.body.textContent);
  r.sync3 = await sync(); await sleep(3000);
  const la = await P.A.win.vaultLoadMessages(idB);
  r.cambiado_no_entra = !la.some((x) => x.msgId === fuera[1] || /CAMBIADO/.test(x.content || ''));
  r.inventado_no_entra = !la.some((x) => x.msgId === falso || /inventado/.test(x.content || ''));
  r.borrado_no_vuelve = !(await has(P.A, idB, 'A2 A lo borra')).length;
  r.una_vez = (await has(P.A, idB, textos[1])).length === 1 && (await has(P.A, idB, largo)).length === 1;
  r.B_igual = (await visibles(P.B, idA)) === nB0;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.empareja && r.llegan && r.dobles != null && r.sync1 && r.perdidos && r.sync2 && r.vuelve_corto_s != null && r.vuelve_largo_s != null && r.como_mios && r.lo_dice && r.sync3 != null &&
    r.cambiado_no_entra && r.inventado_no_entra && r.borrado_no_vuelve && r.una_vez && r.B_igual && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SINCROMIOS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_sincromios.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SINCROMIOS ' + JSON.stringify({ prueba: 'sincromios', resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(path.join(__dirname, 'last_logs_sincromios.txt'), logs.join('\n')); process.exit(1); });
