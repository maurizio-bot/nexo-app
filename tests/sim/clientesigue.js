// Fase 2 de Bluetooth, paso 5 (30-11): al ABRIR la app ya no se cierran los enlaces que abrió ESTE teléfono. Antes la instancia que
// atendía con la app cerrada cerraba todos sus enlaces de cliente al retirarse (cleanupAllConnections) y la app los rehacía: cada vez
// que el usuario abría NEXO el Bluetooth con sus contactos cercanos se cortaba 1–10 s. Y con la app cerrada sigue la MISMA máquina.
// A y B por Bluetooth (sin internet), A conectado de cliente al servidor de B; A cierra la app y la vuelve a abrir:
//  F1  con A cerrada, un texto de B llega a su buzón y el enlace sigue;
//  F2  al abrir A, B NO pierde su enlace (ni una desconexión) y el nativo de A conserva el mismo enlace de cliente;
//  F3  la app nueva de A lo da por listo (≤ 8 s) y un texto en cada sentido llega (≤ 10 s), una sola vez el de la app cerrada.
// Contraprueba --kpaso3 (Kotlin de antes en A: cerraba sus enlaces al abrir): B ve la desconexión (F2 falla).
// Uso: node clientesigue.js <dir_build> [--kpaso3]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const KP3 = process.argv.includes('--kpaso3');
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  native.btCalls = native.btCalls || [];
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin();
      // espía: toda llamada Bluetooth hacia un dispositivo (escritura de texto, trozo binario o conexión)
      ['sendMessage', 'sendBinary', 'connectToDevice'].forEach((k) => {
        const o = pl[k]; if (typeof o !== 'function') return;
        pl[k] = (a) => { try { native.btCalls.push({ t: Date.now(), k, id: String((a && (a.deviceId || a.address)) || ''), off: !!native.btOff }); } catch (e) {} return o(a); };
      });
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 1000 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(10);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
  click(p.win, row); await sleep(500); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
function pickFile(p, name, b) {
  p.win.document.querySelector('.attach-menu-item[data-type="file"]').dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { configurable: true, value: [new p.win.File([b], name, { type: 'application/octet-stream' })] });
  fin.dispatchEvent(new p.win.Event('change'));
}
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const has = (p, from, pred) => p.win.vaultLoadMessages(from).then((l) => l.some(pred));

(async () => {
  const r = { prueba: 'clientesigue', build: path.basename(buildDir), kpaso3: KP3 };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({ kotlinPaso3: KP3 }, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB);
  const idB = B.win.bleInterface.localNexoId.toLowerCase(), idA = A.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { console.log('CLIENTESIGUE ' + JSON.stringify({ prueba: 'clientesigue', resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await sleep(3000);
  r.listo_antes = await waitFor(() => !!A.win.bleInterface._bleReadyFor(idB) && !!B.win.bleInterface._bleReadyFor(idA), 30000) !== null;
  r.llega_antes = await waitFor(() => has(B, idA, (m) => (m.content || m.text) === 'hola B'), 20000) !== null;
  r.A_cliente_de_B = nA.clients.has('bbbbbbbbbb02');
  const enlace0 = nA.clients.get('bbbbbbbbbb02');
  // A cierra la app: su Bluetooth sigue (closedMode) con la misma máquina del enlace
  const logFrom = logs.length;
  let perdido = false;
  const watch = setInterval(() => { if (!B.win.bleInterface._bleReadyFor(idA)) perdido = true; }, 100);
  A.win.close(); nA.destroyActivity(); await sleep(3000);
  await openChatWith(B, 'A'); sendText(B, 'con A cerrada');
  r.F1_cerrada_buzon = await waitFor(() => (nA.bgInbox || []).some((x) => /./.test(x.c || '')), 15000) !== null;
  await sleep(20000); // más que T_QUIET: la prueba de vida entre los dos nativos mantiene el enlace sin la app de A
  r.F1_sigue_con_A_cerrada = nA.clients.get('bbbbbbbbbb02') === enlace0 && !perdido;
  // A abre la app: la instancia nueva ADOPTA el enlace de cliente (takeOverFromClosed → adoptClientLinksFrom)
  nA.load(); A = await boot('A', nA);
  r.F3_listo_s = await waitFor(() => !!A.win.bleInterface._bleReadyFor(idB), 8000);
  r.F2_mismo_enlace = nA.clients.get('bbbbbbbbbb02') === enlace0;
  r.F2_adoptados = nA.stats.clientKept || 0;
  r.F3_cerrada_llega_una_vez = (await waitFor(() => has(A, idB, (m) => (m.content || m.text) === 'con A cerrada'), 10000)) !== null &&
    (await A.win.vaultLoadMessages(idB)).filter((m) => (m.content || m.text) === 'con A cerrada').length === 1;
  await openChatWith(A, 'B'); sendText(A, 'tras abrir');
  r.F3_A_a_B_s = await waitFor(() => has(B, idA, (m) => (m.content || m.text) === 'tras abrir'), 15000);
  sendText(B, 'hola A, sigo aquí');
  r.F3_B_a_A_s = await waitFor(() => has(A, idB, (m) => (m.content || m.text) === 'hola A, sigo aquí'), 15000);
  await sleep(1000);
  clearInterval(watch);
  const deB = logs.slice(logFrom).filter((l) => /\[B\]/.test(l));
  r.F2_B_conserva_enlace = !perdido;
  r.F2_desconexiones_en_B = deB.filter((l) => /Enlace .* desconectado/.test(l)).length;
  r.medio_muerto = logs.slice(logFrom).filter((l) => /medio muerto|congelado/.test(l)).length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|Assembly timeout|net::ERR|fetch|WebSocket/.test(l)).slice(0, 5);
  const ok = r.listo_antes && r.llega_antes && r.A_cliente_de_B && r.F1_cerrada_buzon && r.F1_sigue_con_A_cerrada && r.F2_B_conserva_enlace && r.F2_desconexiones_en_B === 0 &&
    r.F2_mismo_enlace && r.F2_adoptados >= 1 && r.F3_listo_s !== null && r.F3_cerrada_llega_una_vez && r.F3_A_a_B_s !== null && r.F3_A_a_B_s <= 10 &&
    r.F3_B_a_A_s !== null && r.F3_B_a_A_s <= 10 && r.medio_muerto === 0 && r.errores.length === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('CLIENTESIGUE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_clientesigue.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})();
