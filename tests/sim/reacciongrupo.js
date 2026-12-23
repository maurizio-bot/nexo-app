// F-23: reaccionar a un mensaje de un GRUPO se veía puesto en mi teléfono y no se mandaba a nadie. Grupo de 3 (A lo crea), siempre con
// doble toque en la burbuja (el camino real):
//  R1  A reacciona a su mensaje: B y C lo ven en ese mensaje del grupo (y no en el chat 1 a 1 con A), sin aviso ni «no leído»;
//  R2  B (no creó el grupo) reacciona al mensaje de A: A y C lo ven; en los tres quedan las dos reacciones;
//  R3  B la quita (el mismo doble toque): se quita en A y C, y la de A sigue;
//  R4  la reacción de alguien que no es del grupo, o con un id raro, se ignora;
//  R5  la reacción que llega ANTES que su mensaje se aplica al llegar.
// Uso: node reacciongrupo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, wifi: null };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.map((u) => u + '/?p=' + name); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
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
async function openGroup(p, gid) { p.win.NEXO_openGroupChat ? p.win.NEXO_openGroupChat(gid) : null; await sleep(600); }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function typeIn(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); }
function typeSend(p, t) { typeIn(p, t); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(250); } return null; }
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
async function ownWith(p, cid, re, ms) { let m = null; await waitFor(async () => !!(m = (await msgsOf(p, cid)).filter((x) => x._own && !x.hidden && re.test(String(x.content))).pop()), ms || 10000); return m; }
const byId = async (p, cid, id) => (await msgsOf(p, cid)).find((m) => (m.msgId || m.messageId) === id) || null;
const contactOf = (p, nx) => (p.win.vaultLoadContacts() || []).find((c) => String(c.nexoId || '').toLowerCase() === nx) || {};
const unreadOf = (p, cid) => { try { const u = (p.win.bleInterface.unreadSummary() || []).find((x) => String(x.chatId).toLowerCase() === cid); return u ? u.count : 0; } catch (e) { return -1; } };
// Entregar a mano una acción ya descifrada (como la deja el transporte en la app) — para el orden y la suplantación
function inject(p, from, act) {
  p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:messageReceived', { detail: { content: JSON.stringify(act), senderNexoId: from, deviceUUID: from, messageId: 'inj' + Date.now() + Math.random().toString(36).slice(2, 6), timestamp: Date.now(), e2e: true } }));
}
// Retener lo que llega (ya descifrado) con una marca, hasta soltarlo: así la edición llega antes que su mensaje
function installHold(P) {
  const hold = { tokens: new Set(), items: [] };
  const bi = P.win.bleInterface, hp = bi._handlePayload;
  bi._handlePayload = function (d) {
    try {
      const c = String((d && (d.content || d.data)) || '');
      for (const tk of hold.tokens) if (c.indexOf(tk) >= 0 && c.indexOf('nexo_act') < 0) { hold.items.push({ tk, d, orig: hp, bi }); logs.push(ts() + ' [' + P.name + '] PRUEBA retenido ' + tk); return; }
    } catch (e) {}
    return hp.apply(this, arguments);
  };
  // 01-12 (escalón 3, texto cerca por Bluetooth): un texto troceado por Bluetooth se rearma en el flujo y entra como evento
  // «nexo:ble:messageReceived» sin volver a pasar por _handlePayload: se retiene también ahí (antes de que lo vea la app)
  P.win.addEventListener('nexo:ble:messageReceived', function (ev) {
    try {
      if (ev.detail && ev.detail._released) return;
      const c = String((ev.detail && ev.detail.content) || '');
      for (const tk of hold.tokens) if (c.indexOf(tk) >= 0 && c.indexOf('nexo_act') < 0) {
        ev.stopImmediatePropagation();
        hold.items.push({ tk, ev: ev.detail }); logs.push(ts() + ' [' + P.name + '] PRUEBA retenido ' + tk + ' (evento)'); return;
      }
    } catch (e) {}
  }, true);
  hold.release = (tk) => { hold.tokens.delete(tk); hold.items.filter((x) => x.tk === tk).forEach((x) => { logs.push(ts() + ' [' + P.name + '] PRUEBA suelto ' + tk); if (x.ev) P.win.dispatchEvent(new P.win.CustomEvent('nexo:ble:messageReceived', { detail: Object.assign({}, x.ev, { _released: true }) })); else x.orig.call(x.bi, x.d); }); hold.items = hold.items.filter((x) => x.tk !== tk); hold.tokens.delete(tk); };
  hold.held = (tk) => hold.items.some((x) => x.tk === tk);
  return hold;
}

(async () => {
  const r = { prueba: 'reacciongrupo', build: path.basename(buildDir) };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('REACCIONGRUPO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_reacciongrupo.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', base);
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); const B = await boot('B', nB); const C = await boot('C', nC);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase(), idC = C.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); const okC = await addFound(A, 'C'); A.win.bleInterface.togglePanel();
  if (!okB || !okC) { console.log('REACCIONGRUPO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); fs.writeFileSync(path.join(__dirname, 'last_logs_reacciongrupo.txt'), logs.join('\n')); process.exit(1); }
  await openChat(A, idB); typeSend(A, 'hola B'); await sleep(2000); await closeChat(A);
  await openChat(A, idC); typeSend(A, 'hola C'); await sleep(2000); await closeChat(A);
  r.B_tiene_a_A_s = await waitFor(() => !!contactOf(B, idA).nexoId && !!contactOf(C, idA).nexoId, 20000);
  await openChat(B, idA); typeSend(B, 'hola A'); await sleep(1500); await closeChat(B);
  await openChat(C, idA); typeSend(C, 'hola A, soy C'); await sleep(1500); await closeChat(C);
  await sleep(2500); // kx con fx (entienden acciones)
  const holdC = installHold(C);

  A.win.NEXO_newGroupWith(); await sleep(400); // 3222: «Crear grupo» desde el botón de agregar
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const nm = sheet.querySelector('#nexo-group-name'); nm.value = 'Reacciones'; nm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_en_B_y_C_s = await waitFor(() => !!(B.win.bleInterface.groups.get(gid) && C.win.bleInterface.groups.get(gid)), 60000);
  r.B_conoce_a_C_s = await waitFor(() => !!contactOf(B, idC).nexoId && !!contactOf(C, idB).nexoId, 30000);
  await sleep(1500);
  const emo = (m, nx) => (m && m.reactions && m.reactions[nx]) || '';
  const enPantalla = (p, id) => { const el = $(p, '.message[data-msg-id="' + id + '"] .msg-reactions'); return el ? el.textContent : ''; };
  const dobleToque = async (p, id) => {
    const el = $(p, '.message[data-msg-id="' + id + '"]'); if (!el) return false;
    const toca = () => ['pointerdown', 'pointerup'].forEach((t) => el.dispatchEvent(new p.win.MouseEvent(t, { bubbles: true, clientX: 120, clientY: 300 })));
    toca(); await sleep(60); toca(); await sleep(700); return true;
  };
  const suf = (id, nx) => id + '_' + nx.substring(2);
  typeSend(A, '[R1] del grupo');
  const g = await ownWith(A, gid, /\[R1\]/), wB = suf(g.msgId, idB), wC = suf(g.msgId, idC);
  r.llega_s = await waitFor(async () => !!(await byId(B, gid, wB) && await byId(C, gid, wC)), 40000);
  await openGroup(B, gid); await sleep(3000);
  const nB0 = nB.notifLog.length, nC0 = nC.notifLog.length, uC0 = unreadOf(C, gid);

  // R1: A a su propio mensaje
  r.R1_toca = await dobleToque(A, g.msgId);
  r.R1_A = emo(await byId(A, gid, g.msgId), idA);
  r.R1_B_y_C_s = await waitFor(async () => /❤/.test(emo(await byId(B, gid, wB), idA)) && /❤/.test(emo(await byId(C, gid, wC), idA)), 30000);
  await sleep(300); r.R1_B_pantalla = enPantalla(B, wB);
  r.R1_ok = r.R1_toca && /❤/.test(r.R1_A) && r.R1_B_y_C_s !== null && /❤/.test(r.R1_B_pantalla);
  if (!r.R1_ok) return fin(false);

  // R2: B al de A
  r.R2_toca = await dobleToque(B, wB);
  r.R2_A_y_C_s = await waitFor(async () => /❤/.test(emo(await byId(A, gid, g.msgId), idB)) && /❤/.test(emo(await byId(C, gid, wC), idB)), 30000);
  await sleep(300); r.R2_A_pantalla = enPantalla(A, g.msgId);
  const dos = async (p, id) => { const m = await byId(p, gid, id); return !!emo(m, idA) && !!emo(m, idB); };
  r.R2_las_dos = (await dos(A, g.msgId)) && (await dos(B, wB)) && (await dos(C, wC));
  r.R2_ok = r.R2_toca && r.R2_A_y_C_s !== null && /❤.*2/.test(r.R2_A_pantalla) && r.R2_las_dos;

  // R3: B la quita
  await dobleToque(B, wB);
  r.R3_quitada_s = await waitFor(async () => !emo(await byId(A, gid, g.msgId), idB) && !emo(await byId(C, gid, wC), idB), 30000);
  r.R3_ok = r.R3_quitada_s !== null && !emo(await byId(B, gid, wB), idB) && !!emo(await byId(A, gid, g.msgId), idA) && !!emo(await byId(C, gid, wC), idA);

  // R4: de fuera del grupo, o a un id que no es de un mensaje de grupo
  inject(B, 'nxzzzzzzzz', { type: 'nexo_act', act: 'react', id: g.msgId, g: gid, e: '😢' });
  const uno = (await msgsOf(B, idA)).find((m) => !m.hidden && !m._own);
  inject(B, idA, { type: 'nexo_act', act: 'react', id: uno.msgId, g: gid, e: '😢' });
  inject(B, idA, { type: 'nexo_act', act: 'react', id: g.msgId, g: 'grzzzzzzzz', e: '😢' });
  await sleep(1500);
  r.R4_ok = !emo(await byId(B, gid, wB), 'nxzzzzzzzz') && !/😢/.test(JSON.stringify([(await msgsOf(B, gid)).map((m) => m.reactions), (await msgsOf(B, idA)).map((m) => m.reactions)])) &&
    logs.filter((l) => /\[B\] warn: \[CHAT\] Reacción de grupo descartada/.test(l)).length === 3;

  // R5: antes que su mensaje
  holdC.tokens.add('[R5]'); typeSend(A, '[R5] llega tarde');
  const g5 = await ownWith(A, gid, /\[R5\]/), w5 = suf(g5.msgId, idC);
  r.R5_retenido_s = await waitFor(() => holdC.held('[R5]'), 30000);
  await dobleToque(A, g5.msgId);
  r.R5_espera_s = await waitFor(() => logs.some((l) => /\[C\] log: \[CHAT\] .* reaccionó a un mensaje que aún no llegó/.test(l)), 30000);
  holdC.release('[R5]');
  r.R5_aplicada_s = await waitFor(async () => /❤/.test(emo(await byId(C, gid, w5), idA)), 15000);
  r.R5_ok = r.R5_retenido_s !== null && r.R5_espera_s !== null && r.R5_aplicada_s !== null;

  // en ningún momento: aviso, «no leído» ni nada en el 1 a 1 por las reacciones
  r.avisos_B = nB.notifLog.slice(nB0).length; r.avisos_C = nC.notifLog.slice(nC0).filter((x) => !/R5/.test(x.text || '')).length;
  r.no_leidos_C = unreadOf(C, gid) - uC0; // solo el de R5
  r.en_1a1 = [...(await msgsOf(B, idA)), ...(await msgsOf(C, idA)), ...(await msgsOf(A, idB))].filter((m) => m.reactions && Object.keys(m.reactions).length).length;
  r.callada_ok = r.avisos_B === 0 && r.avisos_C === 0 && r.no_leidos_C <= 1 && r.en_1a1 === 0;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|WebSocket/.test(l)).slice(0, 5);
  fin(r.R1_ok && r.R2_ok && r.R3_ok && r.R4_ok && r.R5_ok && r.callada_ok && !r.errores.length);
})().catch((e) => { console.log('REACCIONGRUPO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) })); fs.writeFileSync(path.join(__dirname, 'last_logs_reacciongrupo.txt'), logs.join('\n')); process.exit(1); });
