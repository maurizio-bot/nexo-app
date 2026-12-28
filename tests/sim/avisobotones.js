// F-196 (dueño 26-12): los botones del aviso de un mensaje, «Responder» y «Silenciar», del lado de la app (el nativo: AvisoBotonesTest.kt).
//  B1  con la app detrás, lo escrito en el aviso le llega al otro una vez, con el id que fijó el teléfono, y el chat queda leído
//      (contador a 0 y el «leído» al otro); un mensaje llegado DESPUÉS de contestar sigue sin leer;
//  B2  con la app cerrada sale en el momento (F-233), sin esperar a que se abra; al abrirla no se repite, queda en su chat con el mismo id, y el
//      chat queda leído aunque el mensaje entre después; B2b en un grupo, igual; B2e tres seguidas llegan en orden; B2c con la app viva pero dormida, también; B2d sin llaves, al abrirla;
//  B3  la app murió entre mandarlo y borrarlo del teléfono: no sale dos veces;
//  B4  en un grupo;  B5  bloqueado: no sale ni se pierde (queda en la barra del chat, que dice «No se envió») y el aviso se entera;
//  B6  «Silenciar» y «Deshacer», con la app viva y cerrada: lo que da la app al arrancar no lo borra;
//  B7  lo escrito no sale en ningún registro;
//  B8  el contacto se unió a su NEXO ID nuevo: lo contestado en el aviso viejo le llega (también tras cerrar la app); sin su chat, no se da por
//      hecho en silencio: el aviso lo dice una vez y se guarda; si el contacto vuelve, queda en su barra y no sale sola;
//  B9  dos al mismo chat y la primera falla: la segunda no se le adelanta;
//  B10 escrita con el teléfono bloqueado (antes de Android 12): no sale sola, queda en la barra y el chat sigue sin leer.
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
  r.B2_cerrada_s = await waitFor(() => has(B, idA, '[R2]'), 25000); r.B2_cerrada = await cuantos(B, idA, '[R2]');
  // varias seguidas, sin el otro al alcance y luego sí: salen todas y en orden (B2e)
  radio.block(nA, nB); await sleep(300); ['uno', 'dos', 'tres'].forEach((x) => nA.tocaResponder(idB, x + ' secreto2 [R2e]')); await sleep(1500); r.B2e_lejos = await cuantos(B, idA, '[R2e]'); radio.unblock(nA, nB);
  r.B2e_s = await waitFor(async () => (await cuantos(B, idA, '[R2e]')) === 3, 45000); r.B2e_orden = (await msgsOf(B, idA)).map((m) => (/(\w+) secreto2 \[R2e\]/.exec(m.content) || [])[1]).filter(Boolean).join();
  const s2b = nA.tocaResponder(gid, 'grupo cerrada secreto7 [R2b]'); r.B2b_s = await waitFor(() => has(B, gid, '[R2b]'), 25000); r.B2b_sinapp = !nA.listeners.size;
  let mud = nA.muted; const vioSinSilencio = []; Object.defineProperty(nA, 'muted', { configurable: true, get: () => mud, set: (v) => { mud = v; } }); // durante el arranque el silencio del aviso no se pierde ni un momento
  const mira = setInterval(() => { if (nA.muted.get(gid) !== u2) vioSinSilencio.push(ts()); }, 5); const nLog = logs.length;
  nA.load(); A = await boot('A', nA);
  r.B2_sale_s = await waitFor(() => has(B, idA, '[R2]'), 30000); await waitFor(() => !pend(), 15000); await sleep(1500);
  r.B2_veces = await cuantos(B, idA, '[R2]'); r.B3_veces = await cuantos(B, idA, 'hola B'); r.B2_quedan = pend();
  setVisible(A, false); const n0 = unreadOf(A, idB); A.win.NEXO_notifier.incoming({ cid: idB, name: 'B', msgId: 'msgtardio00000001', preview: 'x' }); r.B2_tardio = unreadOf(A, idB) - n0;
  r.B2e_ok = r.B2e_lejos === 0 && r.B2e_orden === 'uno,dos,tres' && (await cuantos(B, idA, '[R2e]')) === 3 && r.B2b_sinapp;
  r.B2b_veces = [await cuantos(A, gid, '[R2b]'), await cuantos(B, gid, '[R2b]')]; r.B2b_ok = r.B2b_s !== null && r.B2b_sinapp && String(r.B2b_veces) === '1,1' && ((await msgsOf(A, gid)).find((m) => /\[R2b\]/.test(m.content)) || {}).msgId === s2b;
  r.B2_ok = r.B2_cerrada === 1 && r.B2_cerrada_s !== null && r.B2_sale_s !== null && r.B2_veces === 1 && r.B2_quedan === 0 && r.B2_tardio === 0 && ((await msgsOf(B, idA)).find((m) => /\[R2\]/.test(m.content)) || {}).msgId === s2;
  r.B3_reenvios = logs.slice(nLog).filter((l) => l.includes('[A]') && l.includes(ya.msgId) && !/contestado desde el aviso/.test(l)).map((l) => l.slice(0, 160)); r.B3_ok = r.B3_veces === 1 && !r.B3_reenvios.length;
  r.B6_cerrada = [(await waitFor(() => A.win.__nexoMute.until(gid) === u2, 5000)) !== null, nA.muted.get(gid) === u2, nA._pend().mudos.size]; clearInterval(mira); r.B6_arranque = vioSinSilencio.length;
  const guardado = JSON.parse((await nA.plugin().loadFromFile({ filename: 'nexo_muted.json' })).content || '{}'); r.B6_disco = !!guardado.muted && guardado.muted[gid] === u2;
  r.B6_ok = r.B6_vivo && r.B6_nativo && r.B6_deshace && r.B6_fuera && JSON.stringify(r.B6_cerrada) === '[true,true,0]' && r.B6_disco && !r.B6_arranque;

  // ---------- B2c y B2d: la app viva pero dormida (F-233) ----------
  await waitFor(() => { const q = nA._respLl().quedan()[idB]; return q && q.n >= 3; }, 10000); r.B2c_quedan = (nA._respLl().quedan()[idB] || {}).n; nA.setFrozen(true);
  nA.tocaResponder(idB, 'dormida secreto9 [R2c]'); r.B2c_s = await waitFor(() => has(B, idA, '[R2c]'), 20000); r.B2c_dormia = nA.jsFrozen === true;
  nA._respLl().o.c = {}; nA.tocaResponder(idB, 'sin llaves secreto3 [R2d]'); await sleep(3000); r.B2d_espera = await cuantos(B, idA, '[R2d]');
  nA.setFrozen(false); nA._avisoToca(); // el aviso a la app que esperaba (evaluateJavascript)
  r.B2d_s = await waitFor(() => has(B, idA, '[R2d]'), 25000); await waitFor(() => !pend(), 15000); await sleep(1500);
  r.B2c_veces = [await cuantos(A, idB, '[R2c]'), await cuantos(B, idA, '[R2c]'), await cuantos(B, idA, '[R2d]')]; r.B2c_ok = r.B2c_s !== null && r.B2c_dormia && r.B2d_espera === 0 && r.B2d_s !== null && String(r.B2c_veces) === '1,1,1' && !pend();

  // ---------- B9: dos al grupo y la primera falla ----------
  const env = A.win.NEXO_sendGroupText; let falla = 1; A.win.NEXO_sendGroupText = function () { if (falla-- > 0) throw new Error('prueba'); return env.apply(this, arguments); };
  nA._avisoToca = () => {}; nA.tocaResponder(gid, 'primera [R9a]'); await sleep(5); delete nA._avisoToca; nA.tocaResponder(gid, 'segunda [R9b]');
  await waitFor(async () => (await has(B, gid, '[R9a]')) && has(B, gid, '[R9b]'), 40000); await waitFor(() => !pend(), 8000); A.win.NEXO_sendGroupText = env;
  r.B9_orden = (await msgsOf(A, gid)).map((m) => (String(m.content).match(/R9./) || [])[0]).filter(Boolean).join(); r.B9_falla = falla < 0; r.B9_ok = r.B9_orden === 'R9a,R9b' && r.B9_falla && !pend();

  // ---------- B8: contacto unido a su NEXO ID nuevo, y contacto borrado ----------
  const pon = (id, name) => { const c = A.win.vaultLoadContacts(); c.push({ nexoId: id, deviceUUID: id, name, addedAt: Date.now() }); return A.win.vaultSaveContacts(c); };
  const v1 = 'nxviejo001', v2 = 'nxviejo002', v3 = 'nxborrado1'; await pon(v1, 'B viejo'); await pon(v3, 'Otro');
  await A.win.bleInterface._mergeContactInto(v1, idB); nA.tocaResponder(v1, 'al unido [R8a]');
  r.B8_unido_s = await waitFor(() => has(B, idA, '[R8a]'), 15000); await waitFor(() => !pend(), 8000);
  await pon(v2, 'B otra vez'); await A.win.bleInterface._mergeContactInto(v2, idB); await A.win.vaultFlushAll(); await sleep(300);
  A.win.close(); nA.destroyActivity(); await sleep(300); nA.tocaResponder(v2, 'al unido y cerrada [R8b]'); nA.tocaResponder(v1, 'dos veces unido [R8c]'); nA.load(); A = await boot('A', nA);
  r.B8_cerrada_s = await waitFor(async () => (await has(B, idA, '[R8b]')) && has(B, idA, '[R8c]'), 30000); await waitFor(() => !pend(), 8000);
  A.win.bleInterface.removeContact(v3, 'prueba'); const s8 = nA.tocaResponder(v3, 'a nadie [R8d]'); await waitFor(() => (nA.avisoSin || []).includes(s8), 8000); r.B8_borrado = (nA.avisoSin || []).includes(s8) && !(nA.avisoNo || []).includes(s8) && !(nA.avisoHechas || []).includes(s8) && pend() === 1;
  // si vuelve a ser contacto, no sale sola: queda en la barra de su chat; mientras no, no se repite el aviso
  const n8 = nA.avisoPide; nA._avisoToca(); await waitFor(() => nA.avisoPide > n8, 8000);
  await pon(v3, 'Otro'); nA._avisoToca(); await waitFor(() => !pend(), 8000); r.B8_vuelve = nA.avisoNo.includes(s8) && !(nA.avisoHechas || []).includes(s8) && (await cuantos(A, v3, '[R8d]')) === 0; r.B8_una = nA.avisoSin.filter((x) => x === s8).length;
  r.B8_veces = [await cuantos(B, idA, '[R8a]'), await cuantos(B, idA, '[R8b]'), await cuantos(B, idA, '[R8c]')].join(); r.B8_ok = r.B8_unido_s !== null && r.B8_cerrada_s !== null && r.B8_borrado && r.B8_una === 1 && r.B8_vuelve && r.B8_veces === '1,1,1';

  // ---------- B10: con el teléfono bloqueado ----------
  setVisible(A, true); await openChat(A, idB); await closeChat(A); setVisible(A, false);
  typeSend(B, 'sin leer [B10]'); await waitFor(() => unreadOf(A, idB) === 1, 20000);
  nA._avisoToca = () => {}; const s10 = nA.tocaResponder(idB, 'bloqueada secreto8 [R10]'); delete nA._avisoToca; Object.assign(nA._pend().resp.get(s10), { no: 1, vistos: [] }); nA._avisoToca();
  await waitFor(() => !pend(), 8000); r.B10_leer = unreadOf(A, idB); setVisible(A, true); await openChat(A, idB); await waitFor(() => barra(A), 5000);
  r.B10_barra = barra(A); r.B10_ok = /\[R10\]/.test(r.B10_barra || '') && /No se envió/.test(r.B10_barra || '') && r.B10_leer === 1 && (await cuantos(B, idA, '[R10]')) === 0 && (nA.avisoNo || []).includes(s10);

  // ---------- B5: bloqueado ----------
  setVisible(A, true); await openChat(A, idB);
  click(A.win, $(A, '#chat-contact-info')); await sleep(300); click(A.win, $(A, '.nx-panel .chat-block')); await sleep(300); click(A.win, $(A, '#nexo-block-menu .chat-block')); await sleep(400);
  const s5 = nA.tocaResponder(idB, 'bloqueado secreto6 [R5]'); await waitFor(() => !pend() && barra(A), 8000);
  const enBarra = async () => ((JSON.parse((await nA.plugin().loadFromFile({ filename: 'nexo_programados.json' })).content || '{}')).l || []).some((x) => /\[R5\]/.test(x.t) && x.no === 2 && x.cid === idB);
  r.B5_guardado = (await waitFor(enBarra, 5000)) !== null; r.B5_barra = barra(A); // la barra enseña el primero (el de B10); los dos están en su lista
  r.B5_no_sale = await cuantos(B, idA, '[R5]'); r.B5_ok = r.B5_guardado && r.B5_no_sale === 0 && !pend() && /No se envió/.test(r.B5_barra) && (nA.avisoNo || []).includes(s5);

  r.B7_ok = !logs.some((l) => /secreto\d/.test(l));
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin([1, 2, '2b', '2c', '2e', 3, 4, 5, 6, 7, 8, 9, 10].every((n) => r['B' + n + '_ok']) && !r.errores.length);
})().catch((e) => { console.log('AVISOBOTONES ' + JSON.stringify({ prueba: 'avisobotones', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_avisobotones.txt'), logs.join('\n')); process.exit(1); });
