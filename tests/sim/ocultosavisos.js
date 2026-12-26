// D-11, parte 2 (dueño 25-12: «silencio total»): B tiene oculto el chat de A. Con la app a la vista, detrás, congelada y cerrada, un mensaje y una
// llamada de A no dejan en B ni aviso, ni timbre, ni pantalla de llamada, ni su nombre; el mensaje se guarda y la llamada queda perdida DENTRO del
// chat, y a A le suena y le sale sin respuesta. Con la vibración elegida, un toque por mensaje y ninguno por llamada.
// Antes de ocultarlo se comprueba que lo mismo SÍ avisa y SÍ suena (si no, la prueba no diría nada).
// Dos teléfonos, Bluetooth, app real en jsdom. Uso: node ocultosavisos.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let RELAYS = [];
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const vis = {};
async function boot(name, native) {
  native.listeners = new Map();
  vis[name] = 'visible';
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.confirm = () => true;
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis[name] === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) { let row; for (let i = 0; i < 100 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); } click(p.win, row); await sleep(600); return !!row; }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return +((Date.now() - t0) / 1000).toFixed(1); } catch (e) {} await sleep(200); } return null; }

(async () => {
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), r = {}, fallos = [];
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const di = (k, v) => { r[k] = v; if (!v) fallos.push(k); };
  A.win.bleInterface.togglePanel(); di('empareja', await addFound(A, 'B')); A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await waitFor(() => B.win.vaultLoadMessages(idA).then((l) => l.some((m) => m.content === 'hola B')), 30000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(() => A.win.vaultLoadMessages(idB).then((l) => l.some((m) => m.content === 'hola A')), 30000);
  await closeChat(B);
  const llega = (t) => waitFor(() => B.win.vaultLoadMessages(idA).then((l) => l.some((m) => m.content === t)), 60000);
  const perdidas = () => B.win.vaultLoadMessages(idA).then((l) => l.filter((m) => /Llamada.*perdida/.test(m.content || '')).length);
  const listo = () => waitFor(() => A.win.bleInterface.calls.state() === null && A.win.bleInterface.linkOf(idB), 60000);
  // A llama; devuelve si le sonó. Cuelga cuando ya se ve lo que hace B
  const llama = async (visto) => {
    await listo(); const c = A.win.bleInterface.calls; let sono = false; c.start(idB, false);
    await waitFor(() => { const s = c.state(); if (s && s.rang) sono = true; return visto ? visto(sono) : sono; }, 20000);
    await sleep(500); c.hangup(); await listo(); return sono;
  };
  const enPantalla = () => !!B.win.document.getElementById('nexo-call-screen'); // la pantalla de llamada (en la app a la vista, lo que suena)
  const avisos = (t0) => nB.notifLog.filter((n) => n.t >= t0 && n.chatId !== 'nexo_fenix');

  // Control: sin ocultar, avisa y suena
  setVisible(B, false); let t0 = Date.now();
  sendText(A, 'control'); await llega('control'); di('control_avisa', await waitFor(() => avisos(t0).some((n) => !n.call), 20000) !== null);
  await llama(() => avisos(t0).some((n) => n.call)); di('control_suena', avisos(t0).some((n) => n.call));
  await waitFor(() => nB.notifications.size > 0, 5000);
  setVisible(B, true); let cp = false; await llama(() => (cp = cp || enPantalla())); di('control_pantalla', cp); setVisible(B, false); await sleep(300);

  // Se oculta y se abre la app otra vez (el archivo, como lo deja «Ocultar chat»)
  const oculta = async (vib) => {
    if (B.win) { B.win.close(); nB.destroyActivity(); await sleep(600); }
    nB.files.set('nexo_ocultos.json', JSON.stringify({ v: 1, s: 'ab'.repeat(16), g: [{ h: 'cd'.repeat(32), ids: [idA], vib }] }));
    nB.load(); nB.setAppActive(true); B = await boot('B', nB); await listo();
  };
  await oculta(false);
  di('quita_lo_ya_puesto', await waitFor(() => !nB.notifications.has(idA) && !(nB.missed && nB.missed.has(idA)), 8000) !== null);

  const fase = async (k, conApp) => {
    t0 = Date.now(); const antes = conApp ? await perdidas() : 0;
    let pinta = false; const mira = conApp ? setInterval(() => { if (enPantalla()) pinta = true; }, 40) : null;
    sendText(A, 'msj-' + k); if (conApp) di(k + '_se_guarda', await llega('msj-' + k) !== null);
    const sono = await llama(conApp ? null : () => Date.now() - t0 > 9000); // sin la app, lo que tarda el aviso de respaldo (4 s) y de sobra
    if (conApp) { di(k + '_a_quien_llama_le_suena', sono); di(k + '_perdida_dentro', await waitFor(async () => await perdidas() === antes + 1, 8000) !== null); }
    if (mira) { clearInterval(mira); di(k + '_nada_en_pantalla', !pinta); }
    const l = avisos(t0); r[k + '_avisos'] = l.map((n) => n.name + ': ' + n.text + (n.call ? ' [llamada]' : '')); di(k + '_callado', !l.length && !nB.ringingCall);
  };
  setVisible(B, true); await fase('a_la_vista', true);
  setVisible(B, false); await fase('detras', true);
  B.win.bleInterface._stopConnectionSupervisor(); nB.setFrozen(true); await fase('congelada', false); nB.setFrozen(false);
  di('congelada_llega_al_volver', await llega('msj-congelada') !== null);
  B.win.close(); nB.destroyActivity(); B.win = null; await sleep(800); await fase('cerrada', false);
  di('sin_vibrar_de_fabrica', !nB.vibrados);

  // Con la vibración elegida: un toque por mensaje, ninguno por llamada
  await oculta(true); di('cerrada_llega_al_abrir', await llega('msj-cerrada') !== null);
  setVisible(B, false); nB.vibrados = undefined; await fase('vibra', true);
  di('vibra_una_vez', !!nB.vibrados && nB.vibrados.size === 1); r.vibrados = nB.vibrados && nB.vibrados.size;
  r.fallos = fallos; r.ok = !fallos.length;
  console.log('OCULTOSAVISOS ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_ocultosavisos.txt'), logs.join('\n')); process.exit(r.ok ? 0 : 1);
})().catch((e) => { console.log('OCULTOSAVISOS ' + JSON.stringify({ ok: false, error: String(e && e.stack || e).slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_ocultosavisos.txt'), logs.join('\n')); process.exit(1); });
