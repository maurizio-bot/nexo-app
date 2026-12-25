// Rojo de rev/a6ef06e (eliminargrupo H2, parte 9): B escribe a A justo cuando su Bluetooth se está rehaciendo y el enlace aún no probó de quién
// es. El texto se quedaba «en vuelo» sin salir hasta el reintento de los 30 s. A borró a B mientras estaban lejos y comparten un grupo.
//  T1  escrito en ese hueco, A lo recibe por radio en cuanto el enlace queda listo (no a los 30 s) y B se entera de que falta agregarse.
// Imprime TEXTOREHACE {json} y escribe last_logs_textorehace.txt. Uso: node textorehace.js <dir_build>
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
const vis = {}, preguntas = [];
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
      win.confirm = (q) => { preguntas.push(String(q)); return true; };
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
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
const statusOf = async (p, cid, txt) => { const m = (await msgsOf(p, cid)).find((x) => String(x.content).indexOf(txt) >= 0); return m ? m.status : null; };
const delivered = (st) => st === 'delivered' || st === 'read';
const msgNotifs = (n, chat, n0) => n.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call && !x.callEnd && !x.update);
const out = (r, code) => { console.log('TEXTOREHACE ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_textorehace.txt'), logs.join('\n')); process.exit(code); };

const tiene = (p, nx) => p.win.bleInterface.getContacts().some((c) => String(c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
const barra = (p) => { const b = p.win.document.getElementById('nx-sinmi-bar'); return b ? b.textContent : ''; };
const quita = (p, nx) => p.win.bleInterface.removeContact(nx, 'el usuario lo borró (menú del contacto)');
const enGrupo = async (p, gid, t) => (await msgsOf(p, gid)).some((m) => !m.deleted && String(m.content).indexOf(t) >= 0);

(async () => {
  const r = { prueba: 'textorehace', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { dialWaitsRange: true }));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let A = await boot('A', nA); const B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) out(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }), 1);
  await openChat(A, idB); typeSend(A, 'hola B'); await openChat(B, idA); typeSend(B, 'hola A');
  await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000);
  await closeChat(A);
  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Los dos'; gnm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_s = await waitFor(() => !!B.win.bleInterface.groups.get(gid), 60000);
  if (B.win.bleInterface.groups.isInvited && B.win.bleInterface.groups.isInvited(gid)) B.win.bleInterface.groups.acceptInvite && await B.win.bleInterface.groups.acceptInvite(gid);
  await closeChat(B); B.win.NEXO_openGroupChat(gid); await sleep(600); typeSend(B, 'del grupo, de B');
  r.grupo_B_a_A_s = await waitFor(() => enGrupo(A, gid, 'del grupo, de B'), 40000);

  radio.block(nA, nB); await sleep(1500);
  A.win.NEXO_openGroupChat(gid); await sleep(600); typeSend(A, 'al grupo'); await sleep(800); await closeChat(A);
  quita(A, idB); await sleep(2500);
  await closeChat(B); await openChat(B, idA);
  const bi = B.win.bleInterface, k = logs.length;
  const llama = nA._connectClient; let abre = false; // el que llama es B (papel c); A llama cuando B ya escribió
  nA._connectClient = function (...a) { if (!abre) return; return llama.apply(this, a); };
  // Quién llama lo decide el NEXO ID (al azar): aquí siempre B. Si al volver a verse B ya tenía una llamada en el aire (dialWaitsRange), esa se
  // completa, como en Android; antes el montaje la dejaba muerta, se cortaba sola y todo colgaba de cuándo volviera a llamar B (F-177)
  radio.unblock(nA, nB);
  r.llama_B_s = await waitFor(() => { const c = nB.clients.get('aaaaaaaaaa01'); if (!c) nB._connectClient(nA); return !!c && c.state === 'connected'; }, 60000);
  r.hueco_s = await waitFor(() => logs.slice(k).some((l) => /\[B\].*no probó ser de ese contacto/.test(l)), 60000);
  await sleep(1500); r.sin_dueno = !bi._macToNexoId.get('aaaaaaaaaa01');
  // El hecho, sin reloj: T1 vuelve a salir EN el aviso de enlace listo. Sin el arreglo lo salvaba el rodeo por otro teléfono a los 8 s (aquí A
  // hace también de ese otro: el rodeo se apaga) o el reintento de los 30 s, y según el azar la prueba no lo notaba (F-177)
  bi.relay.discover = () => {}; r.sale_al_listo = false; let listo = 0;
  const npr = bi._notifyPeerReady, scm = bi.sendChatMessage;
  bi._notifyPeerReady = function (...a) { listo++; try { return npr.apply(this, a); } finally { listo--; } };
  bi.sendChatMessage = function (...a) { if (listo && String(a[1]).indexOf('[T1]') >= 0) r.sale_al_listo = true; return scm.apply(this, a); };
  typeSend(B, '[T1] en el hueco'); await waitFor(async () => (await msgsOf(B, idA)).some((m) => String(m.content).indexOf('[T1]') >= 0), 20000);
  abre = true; if (!nA.clients.has('bbbbbbbbbb02')) nA._connectClient(nB); // ahora llama A: con este enlace B sabe que es él
  r.T1_barra_s = await waitFor(() => !!barra(B), 60000);
  const ok = r.llama_B_s !== null && r.hueco_s !== null && r.sin_dueno && r.sale_al_listo && r.T1_barra_s !== null;
  r.resultado = ok ? 'OK' : 'FALLO';
  out(r, ok ? 0 : 1);
})().catch((e) => { console.error(e && e.stack); out({ prueba: 'textorehace', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") }, 1); });
