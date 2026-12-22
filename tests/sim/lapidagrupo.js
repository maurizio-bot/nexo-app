// SEG-M6: en un grupo, «eliminar para todos» de A que llega a B antes que el mensaje: lo que mande otro miembro (C) sobre ese mismo
// mensaje no lo deshace, ni por orden ni por cantidad; y lo que A editó o eliminó sigue valiendo. Tres teléfonos, acciones por su camino.
// Uso: node lapidagrupo.js <dir_build>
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
const VOSEO = /(^|[^a-záéíóúüñ])(mirá|confirmá|tocá|aceptá|abrí|podés|tenés|querés|editá|escribí|vos)(?![a-záéíóúüñ])/i;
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
async function bubbleMenu(p, msgId) {
  const el = $(p, '.message[data-msg-id="' + msgId + '"]');
  if (!el) return false;
  (el.querySelector('.msg-content') || el).dispatchEvent(new p.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  for (let i = 0; i < 20 && !$(p, '#nexo-msg-menu'); i++) await sleep(100);
  await sleep(150);
  return !!$(p, '#nexo-msg-menu');
}
function dismissMenu(p) { const m = $(p, '#nexo-msg-menu'); if (m) m.remove(); }
// ¿El menú de este mensaje tiene «Editar»? (y lo cierra)
async function hasEdit(p, msgId) { if (!(await bubbleMenu(p, msgId))) return 'sin_menu'; const has = !!$(p, '#nexo-msg-menu .mm-edit'); dismissMenu(p); return has; }
async function edit(p, msgId, text) {
  if (!(await bubbleMenu(p, msgId))) return false;
  const it = $(p, '#nexo-msg-menu .mm-edit'); if (!it) { dismissMenu(p); return false; }
  click(p.win, it); await sleep(300);
  typeSend(p, text); await sleep(600); return true;
}
async function msgsOf(p, cid) { try { return (await p.win.vaultLoadMessages(cid)) || []; } catch (e) { return []; } }
async function ownWith(p, cid, re, ms) { let m = null; await waitFor(async () => !!(m = (await msgsOf(p, cid)).filter((x) => x._own && !x.hidden && re.test(String(x.content))).pop()), ms || 10000); return m; }
async function gotWith(p, cid, re, ms) { let m = null; await waitFor(async () => !!(m = (await msgsOf(p, cid)).filter((x) => !x._own && !x.hidden && re.test(String(x.content))).pop()), ms || 30000); return m; }
const byId = async (p, cid, id) => (await msgsOf(p, cid)).find((m) => (m.msgId || m.messageId) === id) || null;
const plain = (c) => { try { const o = JSON.parse(c); if (o && o.type === 'nexo_txt') return o.t; } catch (e) {} return String(c || ''); };
const bubbleText = (p, id) => { const el = $(p, '.message[data-msg-id="' + id + '"]'); return el ? ((el.querySelector('.msg-content') || {}).textContent || '') : null; };
const bubbleMark = (p, id) => { const el = $(p, '.message[data-msg-id="' + id + '"] .msg-meta .msg-edited'); return el ? el.textContent : null; };
const contactOf = (p, nx) => (p.win.vaultLoadContacts() || []).find((c) => String(c.nexoId || '').toLowerCase() === nx) || {};
const unreadOf = (p, cid) => { try { const u = (p.win.bleInterface.unreadSummary() || []).find((x) => String(x.chatId).toLowerCase() === cid); return u ? u.count : 0; } catch (e) { return -1; } };
const hiddenEdits = async (p, cid) => (await msgsOf(p, cid)).filter((m) => m.hidden && /"act":"edit"/.test(String(m.content)));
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
      if (/act\\?":\\?"edit/.test(c)) logs.push(ts() + ' [' + P.name + '] PRUEBA llega una edición');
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
  const r = { prueba: 'lapidagrupo', build: path.basename(buildDir) };
  const relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', base);
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB); const C = await boot('C', nC);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase(), idC = C.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); const okC = await addFound(A, 'C'); A.win.bleInterface.togglePanel();
  if (!okB || !okC) { console.log('LAPIDAGRUPO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); fs.writeFileSync(path.join(__dirname, 'last_logs_lapidagrupo.txt'), logs.join('\n')); process.exit(1); }
  await openChat(A, idB); typeSend(A, 'hola B'); await sleep(2000); await closeChat(A);
  await openChat(A, idC); typeSend(A, 'hola C'); await sleep(2000); await closeChat(A);
  r.B_tiene_a_A_s = await waitFor(() => !!contactOf(B, idA).nexoId && !!contactOf(C, idA).nexoId, 20000);
  await openChat(B, idA); typeSend(B, 'hola A'); await sleep(1500); await closeChat(B);
  await openChat(C, idA); typeSend(C, 'hola A, soy C'); await sleep(1500); await closeChat(C);
  await sleep(2500); // kx con fx (entienden acciones)
  const holdB = installHold(B);

  A.win.NEXO_newGroupWith(); await sleep(400); // 3222: «Crear grupo» desde el botón de agregar
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const nm = sheet.querySelector('#nexo-group-name'); nm.value = 'Edición'; nm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.E3_grupo_en_B_y_C_s = await waitFor(() => !!(B.win.bleInterface.groups.get(gid) && C.win.bleInterface.groups.get(gid)), 60000);
  r.E3_B_conoce_a_C_s = await waitFor(() => !!contactOf(B, idC).nexoId && !!contactOf(C, idB).nexoId, 30000);
  await sleep(1500);

  const act = (o) => JSON.stringify(Object.assign({ type: 'nexo_act', g: gid }, o));
  const deC = (o) => C.win.bleInterface.sendChatMessage(idB, act(o), 'fake_' + Date.now() + Math.random().toString(36).slice(2, 6)); // C lo manda de verdad a B
  // lo que B recibe de un «del» o una edición (para esperar el hecho, no un tiempo)
  const llegan = { }; B.win.addEventListener('nexo:ble:messageReceived', (ev) => { const d = ev.detail || {}, c = String(d.content || ''); if (c.indexOf('nexo_act') >= 0) { const o = JSON.parse(c), k = String(d.senderNexoId).toLowerCase() + o.act + o.id; llegan[k] = (llegan[k] || 0) + 1; } }, true);
  const llego = (who, a, id) => waitFor(() => !!llegan[who + a + id], 40000);
  const copiaB = (m) => m.msgId + '_' + idB.substring(2);
  async function caso(tk, pasos) {
    holdB.tokens.add(tk);
    await openGroup(A, gid); typeSend(A, tk + ' contenido');
    const m = await ownWith(A, gid, new RegExp(tk.replace(/[[\]]/g, '\\$&')));
    const c = { retenido_s: await waitFor(() => holdB.held(tk), 40000) };
    for (const p of pasos) c['paso_' + p.name] = await p(m);
    await sleep(500);
    holdB.release(tk);
    const deA = async () => (await msgsOf(B, gid)).find((y) => (y.msgId === copiaB(m) || y.msgId === copiaB(m) + '.' + idA) && String(y.senderNexoId).toLowerCase() === idA) || null; // SEG-M5b: si su id ya es de otro, entra con el de aquí
    c.entra_s = await waitFor(async () => !!(await deA()), 20000);
    await sleep(1200);
    const x = (await deA()) || {};
    c.eliminado = !!x.deleted; c.contenido = String(x.content || ''); c.lista = String((B.win.bleInterface.groups.get(gid) || {}).lastMessage || '').indexOf(tk) >= 0;
    return c;
  }
  async function borraA(m) { await openGroup(A, gid); if (!(await bubbleMenu(A, m.msgId))) return null; click(A.win, $(A, '#nexo-msg-menu .mm-del-all')); return llego(idA, 'del', m.msgId); }
  async function borraC(m) { deC({ act: 'del', id: m.msgId }); return llego(idC, 'del', m.msgId); }
  async function editaA(m) { await openGroup(A, gid); if (!(await edit(A, m.msgId, 'EDITADO POR A'))) return null; return llego(idA, 'edit', m.msgId); }
  async function llenaC() { for (let i = 0; i < 100; i++) inject(B, idC, { type: 'nexo_act', act: 'del', g: gid, id: 'gmrelleno' + i }); await sleep(1500); return 1; }
  r.A_y_luego_C = await caso('[L1]', [borraA, borraC]);
  r.C_y_luego_A = await caso('[L2]', [borraC, borraA]);
  r.A_edita_y_C = await caso('[L3]', [editaA, borraC]);
  r.C_y_A_edita = await caso('[L4]', [borraC, editaA]);
  r.A_y_C_llena = await caso('[L5]', [borraA, llenaC]);
  // C manda al grupo un mensaje SUYO con el id del de A: no gasta la lápida de A
  r.A_y_C_mismo_id = await caso('[L7]', [borraA, async function copiaC(m) {
    await B.win.vaultAppendMessage(gid, { msgId: copiaB(m), content: 'de C', text: 'de C', senderNexoId: idC, timestamp: Date.now(), _own: false });
    return 1; }]);
  r.solo_C = await caso('[L6]', [borraC]);
  const pasos = (c) => Object.keys(c).filter((k) => /_s$|^paso_/.test(k)).every((k) => c[k] !== null);
  const fuera = (c) => pasos(c) && c.eliminado && !c.contenido && !c.lista;
  const ok = fuera(r.A_y_luego_C) && fuera(r.C_y_luego_A) && fuera(r.A_y_C_llena) && fuera(r.A_y_C_mismo_id) &&
    [r.A_edita_y_C, r.C_y_A_edita].every((c) => pasos(c) && !c.eliminado && c.contenido === 'EDITADO POR A') && pasos(r.solo_C) && !r.solo_C.eliminado && r.solo_C.contenido === '[L6] contenido';
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('LAPIDAGRUPO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_lapidagrupo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('FALLO:', e.stack); process.exit(1); });
