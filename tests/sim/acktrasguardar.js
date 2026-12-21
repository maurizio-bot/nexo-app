// S-19 (diag. automático nx1e50c95d, 3600 06:26 MX: «[CUADRE] PÉRDIDA comprobada: …c283 no tenía 2 mensajes míos con ✓✓»).
// El receptor mandaba el ✓✓ ANTES de guardar (ble_receive.js: sendAck y luego _vaultAppendMessage, asíncrono y con los fallos
// tragados); con un id repetido daba ✓✓ sin mirar si se había guardado. Un ✓✓ de algo que el otro no tiene es una pérdida.
// Debe pasar: con el guardado de B lento (6 s) el ✓✓ llega a A después de guardarse; con el primer guardado fallido, A no recibe
// ✓✓ hasta que B lo guarda de verdad (su reenvío lo trae otra vez y esta vez se guarda).
// Uso: node acktrasguardar.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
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
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(2500);
  r.contactos = (await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 30)) !== null;
  // B guarda despacio ('tarde': el candado del chat ocupado, 6 s) o falla el primer guardado ('falla': devuelve null, como
  // «Protocol JSON rejected» o un error tragado). Es el almacén real de B, envuelto; el ✓✓ lo manda la app de B como siempre.
  const real = B.win.vaultAppendMessage, fallos = { falla: 1 };
  B.win.vaultAppendMessage = function(cid, m, own) {
    const t = String((m && (m.content || m.text)) || '');
    logs.push('[prueba] B guarda ' + JSON.stringify(t.slice(0, 20)) + ' own=' + own);
    if (!own && t === 'tarde') return new Promise((res) => setTimeout(res, 6000)).then(() => real.apply(this, arguments));
    if (!own && fallos[t] > 0) { fallos[t]--; return Promise.resolve(null); }
    return real.apply(this, arguments);
  };
  const t0 = Date.now();
  const estadoEnA = async (txt) => { const m = (await A.win.vaultLoadMessages(idB)).find((x) => x.content === txt); return m && m.status; };
  const enB = async (txt) => (await B.win.vaultLoadMessages(idA)).some((x) => x.content === txt);
  const medir = async (txt, s) => {
    const o = { ack_s: null, guardado_s: null }, t1 = Date.now();
    while (Date.now() - t1 < s * 1000 && (o.ack_s === null || o.guardado_s === null)) {
      const st = await estadoEnA(txt);
      if (o.ack_s === null && (st === 'delivered' || st === 'read')) o.ack_s = Math.round((Date.now() - t1) / 100) / 10;
      if (o.guardado_s === null && await enB(txt)) o.guardado_s = Math.round((Date.now() - t1) / 100) / 10;
      await sleep(100);
    }
    return o;
  };
  sendText(A, 'tarde');
  r.tarde = await medir('tarde', 30);
  sendText(A, 'falla');
  r.falla = await medir('falla', 120);
  // ✓✓ nunca antes del guardado (margen: el paso del sondeo); y lo que falló se guarda al final (el ✓✓ no lo da por entregado)
  const antes = (o) => o.ack_s !== null && (o.guardado_s === null || o.ack_s + 0.3 < o.guardado_s);
  r.tarde_ack_antes_de_guardar = antes(r.tarde);
  r.falla_ack_antes_de_guardar = antes(r.falla);
  r.falla_guardado_al_final = r.falla.guardado_s !== null;
  r.duracion_s = Math.round((Date.now() - t0) / 1000);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.contactos && r.tarde.ack_s !== null && !r.tarde_ack_antes_de_guardar && !r.falla_ack_antes_de_guardar && r.falla_guardado_al_final && r.falla.ack_s !== null;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('ACKGUARDADO ' + JSON.stringify(r)); logs.push('[prueba] ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_acktrasguardar.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_acktrasguardar.txt'), logs.join('\n')); process.exit(1); });
