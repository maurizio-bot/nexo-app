// F-196 (dueño 26-12): los botones del aviso de un mensaje, «Responder» y «Silenciar», del lado de la app (el nativo: AvisoBotonesTest.kt).
//  B1  con la app detrás, lo escrito en el aviso le llega al otro una vez, con el id que fijó el teléfono, y el chat queda leído
//      (contador a 0 y el «leído» al otro); un mensaje llegado DESPUÉS de contestar sigue sin leer;
//  B2  con la app cerrada no se pierde: sale al abrirla, una sola vez, y su chat queda leído aunque el mensaje entre después;
//  B3  la app murió entre mandarlo y borrarlo del teléfono: no sale dos veces;
//  B4  en un grupo;  B5  bloqueado: no sale ni se pierde (queda en la barra del chat);
//  B6  «Silenciar» y «Deshacer», con la app viva y cerrada: lo que da la app al arrancar no lo borra;
//  B7  lo escrito no sale en ningún registro.
// Uso: node avisobotones.js <dir_build>. Imprime AVISOBOTONES {json} y escribe last_logs_avisobotones.txt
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
const unreadOf = (p, cid) => { try { const u = (p.win.bleInterface.unreadSummary() || []).find((x) => String(x.chatId).toLowerCase() === cid); return u ? u.count : 0; } catch (e) { return -1; } };

const cuantos = async (p, cid, txt) => (await msgsOf(p, cid)).filter((m) => !m.hidden && String(m.content).indexOf(txt) >= 0).length;
const barra = (p) => { const b = $(p, '#nx-prog-bar'); return b ? b.textContent : null; };

(async () => {
  const r = { prueba: 'avisobotones', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('AVISOBOTONES ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_avisobotones.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  B.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { B.win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); r.par_s = await waitFor(() => has(B, idA, 'hola B'), 30000);
  await openChat(B, idA); await closeChat(A); setVisible(A, false);
  const estado = async (txt) => { const m = (await msgsOf(B, idA)).find((x) => String(x.content).indexOf(txt) >= 0); return m && m.status; };
  const pend = () => nA._pend().resp.size;

  // ---------- B1: la app detrás ----------
  typeSend(B, 'a que hora [B1]'); r.B1_aviso_s = await waitFor(() => unreadOf(A, idB) === 1 && nA.notifications.has(idB), 20000);
  const s1 = nA.tocaResponder(idB, 'voy secreto1 [R1]');
  r.B1_llega_s = await waitFor(() => has(B, idA, '[R1]'), 15000); await waitFor(() => !pend(), 8000);
  r.B1_id = ((await msgsOf(B, idA)).find((m) => /\[R1\]/.test(m.content)) || {}).msgId === s1; r.B1_veces = await cuantos(B, idA, '[R1]');
  r.B1_leido = unreadOf(A, idB); r.B1_leido_s = await waitFor(async () => (await estado('[B1]')) === 'read', 15000); r.B1_quedan = pend();
  // lo que llega DESPUÉS de contestar, con la app aún sin atender el botón, sigue sin leer
  typeSend(B, 'antes [B1b]'); await waitFor(() => unreadOf(A, idB) === 1 && nA.notifications.has(idB), 20000);
  nA._avisoToca = () => {}; nA.tocaResponder(idB, 'voy secreto2 [R1b]'); delete nA._avisoToca; await sleep(30);
  typeSend(B, 'despues [B1c]'); await waitFor(() => unreadOf(A, idB) === 2, 20000); nA._avisoToca();
  await waitFor(() => has(B, idA, '[R1b]'), 15000); await waitFor(() => !pend(), 8000); await waitFor(async () => (await estado('[B1b]')) === 'read', 15000);
  r.B1_despues = [unreadOf(A, idB), await estado('[B1b]'), (await estado('[B1c]')) !== 'read'];
  r.B1_ok = r.B1_aviso_s !== null && r.B1_llega_s !== null && r.B1_id && r.B1_veces === 1 && r.B1_leido === 0 && r.B1_leido_s !== null && r.B1_quedan === 0 && JSON.stringify(r.B1_despues) === '[1,"read",true]';

  // ---------- B4: en un grupo ----------
  setVisible(A, true); await sleep(200); A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Fiesta'; gnm.dispatchEvent(new A.win.Event('input')); click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0]; await waitFor(() => { const g = B.win.bleInterface.groups.get(gid); return g && !g.inv; }, 30000);
  await closeChat(A); setVisible(A, false);
  const s4 = nA.tocaResponder(gid, 'al grupo secreto4 [R4]');
  r.B4_llega_s = await waitFor(() => has(B, gid, '[R4]'), 25000); await waitFor(() => !pend(), 8000);
  r.B4_mio = ((await msgsOf(A, gid)).find((m) => /\[R4\]/.test(m.content)) || {}).msgId === s4; r.B4_veces = [await cuantos(A, gid, '[R4]'), await cuantos(B, gid, '[R4]')]; r.B4_otro = ((await msgsOf(B, gid)).find((m) => /\[R4\]/.test(m.content)) || {}).msgId; r.B4_id = s4;
  r.B4_ok = r.B4_llega_s !== null && /^gm/.test(s4) && r.B4_mio && String(r.B4_veces) === '1,1' && !pend();

  // ---------- B6 con la app viva ----------
  const M = () => A.win.__nexoMute.until(idB), H8 = 8 * 3600000, u1 = Date.now() + H8;
  nA.tocaSilenciar(idB, u1); r.B6_vivo = (await waitFor(() => M() === u1, 5000)) !== null; await waitFor(() => !nA._pend().mudos.size, 5000); r.B6_nativo = nA.muted.get(idB) === u1;
  nA.tocaSilenciar(idB, -1); r.B6_deshace = (await waitFor(() => M() === null, 5000)) !== null; await waitFor(() => !nA._pend().mudos.size, 5000); r.B6_fuera = !nA.muted.has(idB);

  // ---------- B2, B3 y B6 con la app cerrada ----------
  const ya = (await msgsOf(A, idB)).find((m) => /hola B/.test(m.content)); // ya mandado: hace de «murió antes de borrarlo del teléfono»
  A.win.close(); nA.destroyActivity(); await sleep(300);
  const s2 = nA.tocaResponder(idB, 'cerrada secreto5 [R2]'), u2 = Date.now() + H8; nA._pend().resp.get(s2).vistos = ['msgtardio00000001'];
  nA._pend().resp.set(ya.msgId, { id: ya.msgId, chat: idB, t: 'hola B', at: Date.now(), vistos: [] }); nA.tocaSilenciar(gid, u2);
  await sleep(1500); r.B2_cerrada = await cuantos(B, idA, '[R2]');
  nA.load(); A = await boot('A', nA);
  r.B2_sale_s = await waitFor(() => has(B, idA, '[R2]'), 30000); await waitFor(() => !pend(), 15000); await sleep(1500);
  r.B2_veces = await cuantos(B, idA, '[R2]'); r.B3_veces = await cuantos(B, idA, 'hola B'); r.B2_quedan = pend();
  setVisible(A, false); const n0 = unreadOf(A, idB); A.win.NEXO_notifier.incoming({ cid: idB, name: 'B', msgId: 'msgtardio00000001', preview: 'x' }); r.B2_tardio = unreadOf(A, idB) - n0;
  r.B2_ok = r.B2_cerrada === 0 && r.B2_sale_s !== null && r.B2_veces === 1 && r.B2_quedan === 0 && r.B2_tardio === 0 && ((await msgsOf(B, idA)).find((m) => /\[R2\]/.test(m.content)) || {}).msgId === s2;
  r.B3_ok = r.B3_veces === 1;
  r.B6_cerrada = [(await waitFor(() => A.win.__nexoMute.until(gid) === u2, 5000)) !== null, nA.muted.get(gid) === u2, nA._pend().mudos.size];
  const guardado = JSON.parse((await nA.plugin().loadFromFile({ filename: 'nexo_muted.json' })).content || '{}'); r.B6_disco = !!guardado.muted && guardado.muted[gid] === u2;
  r.B6_ok = r.B6_vivo && r.B6_nativo && r.B6_deshace && r.B6_fuera && JSON.stringify(r.B6_cerrada) === '[true,true,0]' && r.B6_disco;

  // ---------- B5: bloqueado ----------
  setVisible(A, true); await openChat(A, idB);
  click(A.win, $(A, '#chat-contact-info')); await sleep(300); click(A.win, $(A, '.nx-panel .chat-block')); await sleep(300); click(A.win, $(A, '#nexo-block-menu .chat-block')); await sleep(400);
  nA.tocaResponder(idB, 'bloqueado secreto6 [R5]'); await waitFor(() => !pend() && barra(A), 8000); await sleep(500);
  r.B5_barra = barra(A); r.B5_no_sale = await cuantos(B, idA, '[R5]'); r.B5_ok = /\[R5\]/.test(r.B5_barra || '') && r.B5_no_sale === 0 && !pend();

  r.B7_ok = !logs.some((l) => /secreto\d/.test(l));
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin([1, 2, 3, 4, 5, 6, 7].every((n) => r['B' + n + '_ok']) && !r.errores.length);
})().catch((e) => { console.log('AVISOBOTONES ' + JSON.stringify({ prueba: 'avisobotones', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_avisobotones.txt'), logs.join('\n')); process.exit(1); });
