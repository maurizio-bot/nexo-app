// SEG-PQ1 en la app de verdad: dos teléfonos por Bluetooth; la renovación poscuántica viaja sola, oculta, como cualquier acción del chat.
//  D  quien contestó la sesión dice «lo entiendo» y al otro le llega;
//  N  sesión de hace 2 días y solo Bluetooth: la oferta (~2,3 KB) NO sale;
//  E  de hace 8 días: oferta, respuesta y mezcla; los dos con la misma época y sin claves de más guardadas;
//  T  los textos de antes, durante y después llegan una vez, y no se ve nada raro (ni burbujas, ni sin leer);
// Uso: node pqrapp.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const vis = {};
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => (vis[name] || 'visible') === 'hidden' });
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const $ = (p, sel) => p.win.document.querySelector(sel);
async function openChat(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeSend(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
const has = async (p, cid, txt) => (await msgsOf(p, cid)).some((m) => !m.hidden && String(m.content).indexOf(txt) >= 0);
(async () => {
  const r = { prueba: 'pqrapp', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { console.log('PQRAPP ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); fs.writeFileSync(path.join(__dirname, 'last_logs_pqrapp.txt'), logs.join('\n')); process.exit(1); }
  await openChat(A, idB); typeSend(A, 'hola B');
  r.emparejados_s = await waitFor(() => has(B, idA, 'hola B'), 30000);
  await closeChat(A);
  await sleep(1500);
  await openChat(B, idA); typeSend(B, 'hola A'); r.vuelta_s = await waitFor(() => has(A, idB, 'hola A'), 30000); await closeChat(B); await closeChat(A);
  const est = (n) => JSON.parse(n.files.get('nexo_ratchet.json') || '{}'), ses = (n, de) => ((est(n).sessions || {})[de] || [])[0] || {};
  const visto = (re) => logs.filter((l) => re.test(l)).length;
  const copias = async (p, cid, t) => (await msgsOf(p, cid)).filter((m) => !m.hidden && String(m.content).indexOf(t) >= 0).length;
  const T = [];
  const texto = async (p, q, cid, de, t) => { T.push([p.name, t]); await openChat(p, cid); typeSend(p, t); const s = await waitFor(() => has(q, de, t), 30000); await closeChat(p); return s; };
  // quien abrió la sesión que se usa (la que tiene 'i')
  await texto(A, B, idB, idA, 'uno'); await texto(B, A, idA, idB, 'dos');
  const abrioA = () => String(ses(nA, idB).id)[0] === 'i';
  r.D_s = await waitFor(() => { const [n, o] = abrioA() ? [nA, idB] : [nB, idA]; return (ses(n, o).q || {}).di === 1; }, 30000);
  // La sesión pasa a ser de hace [dias]: se cierra la app de quien la abrió, se cambia la fecha en su archivo y se abre
  async function envejece(dias) {
    const esA = abrioA(), n = esA ? nA : nB, o = esA ? idB : idA, p = esA ? A : B;
    p.win.close(); n.destroyActivity(); await sleep(1000);
    const e = est(n); e.sessions[o].forEach((s) => { s.created = Date.now() - dias * 86400000; if (s.q) { s.q.av = 0; delete s.q.f; } }); n.files.set('nexo_ratchet.json', JSON.stringify(e));
    vis[p.name] = 'visible'; n.setAppActive(true); n.load(); const x = await boot(p.name, n); if (esA) A = x; else B = x; await sleep(1500);
  }
  await envejece(2); await texto(A, B, idB, idA, 'tres'); await texto(B, A, idA, idB, 'cuatro'); await sleep(2000);
  r.N_ofertas = visto(/Renovación poscuántica con .*: oferta/); r.abre = abrioA() ? 'A' : 'B'; // quien abrió apunta la época 1 aunque la app no mande la oferta: se mira en quien contesta (abre uno u otro, según quién llegue antes)
  r.N_epoca = ((abrioA() ? ses(nB, idA) : ses(nA, idB)).q || {}).e || 0;
  await envejece(8); await texto(A, B, idB, idA, 'cinco'); await texto(B, A, idA, idB, 'seis');
  r.E_s = await waitFor(() => (ses(nA, idB).q || {}).f && (ses(nB, idA).q || {}).f, 40000);
  r.E = [ses(nA, idB).q, ses(nB, idA).q].map((q) => Object.keys(q || {}).sort().join()); r.E_e = [(ses(nA, idB).q || {}).e, (ses(nB, idA).q || {}).e];
  r.E_log = [visto(/: oferta de la/), visto(/: respuesta de la/), visto(/: hecha/)];
  await texto(A, B, idB, idA, 'siete'); await texto(B, A, idA, idB, 'ocho');
  r.T = []; for (const [de, t] of T) r.T.push(await copias(A, idB, t), await copias(B, idA, t));
  r.T_visibles = [(await msgsOf(A, idB)).filter((m) => !m.hidden).length, (await msgsOf(B, idA)).filter((m) => !m.hidden).length];
  r.T_pqr_a_la_vista = (await msgsOf(A, idB)).concat(await msgsOf(B, idA)).filter((m) => !m.hidden && /"act":"pqr"/.test(String(m.content))).length;
  r.T_guardados = (await msgsOf(A, idB)).concat(await msgsOf(B, idA)).filter((m) => m._own && /"act":"pqr"/.test(String(m.content))).length; // lo mío no se queda en el chat (si no, se reenviaría y crecería)
  r.T_desatascos = visto(/Desatasco con|Desfase de cifrado|Renovación poscuántica no válida/);
  r.D_ok = r.D_s !== null; r.N_ok = r.N_ofertas === 0 && r.N_epoca === 0;
  r.E_ok = r.E_s !== null && r.E_e[0] >= 1 && r.E_e[0] === r.E_e[1] && !/sem|S|m\b|h/.test(r.E.join().replace(/av|at/g, '')) && r.E_log.every((n) => n >= 1);
  r.T_ok = r.T.every((n) => n === 1) && r.T_visibles[0] === r.T_visibles[1] && !r.T_pqr_a_la_vista && !r.T_guardados && !r.T_desatascos;
  r.resultado = r.D_ok && r.N_ok && r.E_ok && r.T_ok ? 'OK' : 'FALLO';
  console.log('PQRAPP ' + JSON.stringify(r));
  logs.push('PQRAPP ' + JSON.stringify(r)); // con quién abrió, también en verde
  fs.writeFileSync(path.join(__dirname, 'last_logs_pqrapp.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('PQRAPP FALLO ' + (e && e.stack)); fs.writeFileSync(path.join(__dirname, 'last_logs_pqrapp.txt'), logs.join('\n')); process.exit(1); });
