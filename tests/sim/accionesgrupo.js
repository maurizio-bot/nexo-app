// F-23b: acciones de chat que se perdían o se desordenaban. A y B, con un grupo; las acciones, siempre con el menú o el doble toque de A.
//  L1  B arranca sin poder leer aún su lista de grupos y A edita, reacciona, fija y elimina en el grupo → al leerla, todo aplicado
//      (antes: «no es miembro o el grupo no está», descartado y ya confirmado con ✓✓: no volvía);
//  L2  igual con una edición LARGA (llega por trozos y se confirma al descifrarla) y B reinicia otra vez antes de poder leer la lista;
//  L3  las CORTAS que esperaban y B reinicia antes de poder leer la lista, con A ya apagado (como cuando el nativo ya dio el ✓✓: nadie las
//      reenvía, y el mismo paquete ya no se puede volver a abrir): se aplican, porque quedaron en disco;
//  L4  la larga que no se pudo guardar a la espera: se aplica al leerse la lista y A acaba teniendo su ✓✓ (no la reenvía sin fin);
//  L5  una foto de grupo que llega solo como puntero al buzón de archivos, con la lista sin leer: queda en disco pero SIN ✓✓ (sale al bajarla);
//      un texto corto igual, en cambio, la recibe ya;
//  O1  en el grupo, «quitar la reacción» llega antes que «ponerla» → queda quitada; al volver a ponerla, se ve;
//  O2  lo mismo en el chat 1 a 1;
//  O3  lo mismo cuando el mensaje aún no había llegado;
//  O4  una reacción sin hora (versión anterior) se sigue aplicando, y no pisa una con hora.
// Uso: node accionesgrupo.js <dir_build>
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
async function boot(name, native, ls) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      (ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); // la vista web conserva su localStorage al reiniciar
      win.NEXO_NET_RELAYS = RELAYS.map((u) => u + '/?p=' + name); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
    },
  });
  const win = dom.window;
  win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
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
// Lo que llega a P ya descifrado: anota cada acción y puede retener lo que cumpla `ret` hasta soltarlo (así se prueba el orden)
function espia(P) {
  const h = { vistas: [], ret: null, items: [] };
  const act = (c) => { try { const o = JSON.parse(c); return o && o.type === 'nexo_act' ? o : null; } catch (e) { return null; } };
  const mira = (c) => { const a = act(c); if (h.ret && h.ret(a, c)) return true; if (a) h.vistas.push(a); return false; };
  P.win.addEventListener('nexo:ble:messageReceived', (ev) => {
    const c = String((ev.detail && ev.detail.content) || '');
    if (!ev.detail || ev.detail._suelto) return;
    if (mira(c)) { ev.stopImmediatePropagation(); h.items.push(() => P.win.dispatchEvent(new P.win.CustomEvent('nexo:ble:messageReceived', { detail: Object.assign({}, ev.detail, { _suelto: 1 }) }))); }
  }, true);
  h.suelta = () => { h.ret = null; h.items.splice(0).forEach((f) => f()); };
  return h;
}
async function restart(p) {
  const ls = Object.keys(p.win.localStorage).map((k) => [k, p.win.localStorage.getItem(k)]);
  p.win.close(); p.native.moveFrozen = false; p.native.restartWanted = false; p.native.destroyActivity(); await sleep(1500); p.native.load();
  return boot(p.name, p.native, ls);
}
async function menu(p, id, cls) {
  const el = await (async () => { let e = null; await waitFor(() => !!(e = $(p, '.message[data-msg-id="' + id + '"]')), 5000); return e; })(); if (!el) return false;
  (el.querySelector('.msg-content') || el).dispatchEvent(new p.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  let it = null; await waitFor(() => !!(it = $(p, '#nexo-msg-menu ' + cls)), 3000); if (!it) return false;
  click(p.win, it); await sleep(400); return true;
}
async function edita(p, id, texto) { if (!(await menu(p, id, '.mm-edit'))) return false; typeSend(p, texto); await sleep(400); return true; }
async function dobleToque(p, id) {
  const el = $(p, '.message[data-msg-id="' + id + '"]'); if (!el) return false;
  const toca = () => ['pointerdown', 'pointerup'].forEach((t) => el.dispatchEvent(new p.win.MouseEvent(t, { bubbles: true, clientX: 120, clientY: 300 })));
  toca(); await sleep(60); toca(); await sleep(700); return true;
}

(async () => {
  const r = { prueba: 'accionesgrupo', build: path.basename(buildDir) };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('ACCIONESGRUPO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_accionesgrupo.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { r.error = 'no empareja'; return fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); await sleep(2000); await closeChat(A);
  await waitFor(() => !!contactOf(B, idA).nexoId, 20000);
  await openChat(B, idA); typeSend(B, 'hola A'); await closeChat(B);
  await waitFor(async () => (await msgsOf(A, idB)).some((m) => /hola A/.test(m.content || '')), 20000);
  await sleep(2500); // kx con fx (entienden acciones)
  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const nm = sheet.querySelector('#nexo-group-name'); nm.value = 'Acciones'; nm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_en_B_s = await waitFor(() => { const g = B.win.bleInterface.groups.get(gid); return !!(g && !g.inv && g.joinedAt); }, 60000);
  await openGroup(A, gid);
  const emo = (m, nx) => (m && m.reactions && m.reactions[nx]) || '';
  const suf = (id) => id + '_' + idB.substring(2);
  const enB = (cid, id) => byId(B, cid, id);
  const manda = async (cid, txt) => { typeSend(A, txt); const m = await ownWith(A, cid, new RegExp(txt.replace(/[[\]]/g, '\\$&'))); await sleep(5200); return m && m.msgId; }; // > 5 s: cada uno en su burbuja
  const id = {};
  for (const k of ['edita', 'reacciona', 'fija', 'elimina', 'larga', 'orden', 'edita3', 'elimina3']) id[k] = await manda(gid, '[' + k + '] original');
  r.mensajes_en_B_s = await waitFor(async () => { for (const k of Object.keys(id)) if (!(await enB(gid, suf(id[k])))) return false; return true; }, 60000);
  if (r.grupo_en_B_s === null || r.mensajes_en_B_s === null) return fin(false);

  // L1: B arranca sin poder leer su lista
  nB.failLoads = /^nexo_groups/;
  B = await restart(B); let e = espia(B);
  r.L1_hace = [await edita(A, id.edita, '[edita] nuevo'), await dobleToque(A, id.reacciona), await menu(A, id.fija, '.mm-pin'), await menu(A, id.elimina, '.mm-del-all')];
  // han llegado las cuatro: vistas ya en la app o esperando a la lista
  r.L1_llegan_s = await waitFor(() => new Set(e.vistas.filter((a) => a.g === gid).map((a) => a.act)).size + B.win.bleInterface.groups._later.length >= 4, 60000);
  r.L1_sin_lista = B.win.bleInterface.groups.loaded !== true;
  nB.failLoads = null;
  r.L1_lista_leida_s = await waitFor(() => B.win.bleInterface.groups.loaded === true, 90000);
  const fijado = () => B.win.localStorage && Array.from(nB.files.values()).concat(Object.keys(B.win.localStorage).map((k) => B.win.localStorage.getItem(k))).some((v) => String(v).indexOf('"' + suf(id.fija) + '":{"on":1') >= 0);
  const l1 = async () => ({ edita: (await enB(gid, suf(id.edita)) || {}).content === '[edita] nuevo', reacciona: /❤/.test(emo(await enB(gid, suf(id.reacciona)), idA)), fija: fijado(), elimina: (await enB(gid, suf(id.elimina)) || {}).deleted === true });
  await waitFor(async () => Object.values(await l1()).every(Boolean), 20000);
  r.L1 = await l1();
  r.L1_ok = r.L1_hace.every(Boolean) && r.L1_llegan_s !== null && r.L1_sin_lista && r.L1_lista_leida_s !== null && Object.values(r.L1).every(Boolean);

  // L2: edición larga y otro reinicio antes de poder leerla
  nB.failLoads = /^nexo_groups/;
  B = await restart(B); e = espia(B);
  const largo = '[larga] nuevo ' + 'x'.repeat(2500);
  r.L2_hace = await edita(A, id.larga, largo);
  r.L2_llega_s = await waitFor(() => e.vistas.some((a) => a.act === 'edit' && a.t === largo), 60000);
  r.L2_confirmada_s = await waitFor(async () => (await msgsOf(A, idB)).some((m) => m._own && m.hidden && String(m.content).indexOf('[larga] nuevo') >= 0 && /delivered|read/.test(m.status || '')), 40000);
  B = await restart(B); // aún sin poder leerla
  nB.failLoads = null; e = espia(B);
  r.L2_aplicada_s = await waitFor(async () => (await enB(gid, suf(id.larga)) || {}).content === largo, 90000);
  r.L2_espera_en_disco_s = await waitFor(() => !Array.from(nB.files.keys()).some((k) => /^nexo_grpw_/.test(k)), 20000); // no queda guardada
  r.L2_ok = r.L2_hace && r.L2_llega_s !== null && r.L2_aplicada_s !== null && r.L2_espera_en_disco_s !== null;

  // L4: el disco no deja guardar la larga que espera
  nB.failLoads = /^nexo_groups/; nB.failSaves = /^nexo_grpw_/;
  B = await restart(B); e = espia(B);
  const largo4 = '[larga] otra vez ' + 'y'.repeat(2500);
  r.L4_hace = await edita(A, id.larga, largo4);
  r.L4_no_guardada_s = await waitFor(() => (nB.stats.failedSaves || 0) > 0 && e.vistas.some((a) => a.t === largo4), 60000);
  const st4 = async () => ((await msgsOf(A, idB)).find((m) => m._own && m.hidden && String(m.content).indexOf('[larga] otra vez') >= 0) || {}).status || '';
  r.L4_sin_confirmar = !/delivered|read/.test(await st4());
  nB.failLoads = null; nB.failSaves = null;
  r.L4_aplicada_s = await waitFor(async () => (await enB(gid, suf(id.larga)) || {}).content === largo4, 90000);
  r.L4_confirmada_s = await waitFor(async () => /delivered|read/.test(await st4()), 120000);
  r.L4_ok = r.L4_hace && r.L4_no_guardada_s !== null && r.L4_sin_confirmar && r.L4_aplicada_s !== null && r.L4_confirmada_s !== null;

  // O: quitar llega antes que poner
  const viejas = () => logs.filter((l) => /\[B\] log: \[CHAT\] Reacción .* más vieja/.test(l)).length;
  const alReves = async (cid, aId, bId, tarde) => {
    const o = {}, wire = aId.replace(/_[0-9a-z]{8}$/, ''), n0 = e.vistas.length;
    if (tarde) o.sin_mensaje = !(await enB(cid, bId));
    else e.ret = (a) => !!(a && a.act === 'react' && a.id === wire && a.e);
    o.pone = await dobleToque(A, aId);
    o.retenida_s = await waitFor(() => e.items.length >= (tarde ? 2 : 1), 30000);
    o.quita = await dobleToque(A, aId);
    o.llega_quitar_s = await waitFor(() => e.vistas.slice(n0).some((a) => a.act === 'react' && a.id === wire && a.e === ''), 30000);
    await sleep(300);
    const v0 = viejas();
    if (tarde) { const tx = e.items.splice(0); e.ret = null; tx[1](); await sleep(500); tx[0](); o.llega_mensaje_s = await waitFor(async () => !!(await enB(cid, bId)), 15000); }
    else e.suelta();
    await waitFor(async () => viejas() > v0 || !!emo(await enB(cid, bId), idA), 8000);
    o.queda = emo(await enB(cid, bId), idA);
    await dobleToque(A, aId);
    o.otra_vez_s = await waitFor(async () => /❤/.test(emo(await enB(cid, bId), idA)), 30000);
    o.ok = o.pone && o.retenida_s !== null && o.quita && o.llega_quitar_s !== null && o.queda === '' && o.otra_vez_s !== null && (!tarde || (o.sin_mensaje && o.llega_mensaje_s !== null));
    return o;
  };
  r.O1 = await alReves(gid, id.orden, suf(id.orden));
  await closeChat(A); await openChat(A, idB);
  const uno = await manda(idB, '[uno] a uno');
  await waitFor(async () => !!(await enB(idA, uno)), 30000);
  r.O2 = await alReves(idA, uno, uno);
  let tId = null; // O3: se retienen el mensaje y la reacción
  e.ret = (a, c) => (!a && c.indexOf('[tarde]') >= 0) || !!(a && a.act === 'react' && a.id === tId && a.e);
  tId = await manda(idB, '[tarde] ' + 'llega tarde '.repeat(40).trim()); // largo: entra por trozos y se guarda desde el evento (se puede retener)
  await waitFor(() => e.items.length >= 1, 30000);
  r.O3 = await alReves(idA, tId, tId, true);

  // O4: sin hora (versión anterior): se aplica a uno sin hora; no pisa la que tiene
  const inj = (act) => B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:messageReceived', { detail: { content: JSON.stringify(Object.assign({ type: 'nexo_act', act: 'react' }, act)), senderNexoId: idA, deviceUUID: idA, messageId: 'inj' + Math.random().toString(36).slice(2, 8), timestamp: Date.now(), e2e: true } }));
  const hola = (await msgsOf(B, idA)).find((m) => !m._own && !m.hidden && /hola B/.test(m.content || ''));
  inj({ id: hola.msgId, e: '😢' }); const v4 = viejas(); inj({ id: uno, e: '😢' });
  r.O4_sin_hora_s = await waitFor(async () => emo(await enB(idA, hola.msgId), idA) === '😢', 8000);
  await waitFor(async () => viejas() > v4 || emo(await enB(idA, uno), idA) === '😢', 8000);
  r.O4_con_hora = emo(await enB(idA, uno), idA);
  r.O4_ok = r.O4_sin_hora_s !== null && /❤/.test(r.O4_con_hora);

  // L3: las cortas en espera y otro reinicio, con A ya apagado
  await closeChat(A); await openGroup(A, gid);
  nB.failLoads = /^nexo_groups/;
  B = await restart(B);
  r.L3_hace = [await edita(A, id.edita3, '[edita3] nuevo'), await menu(A, id.elimina3, '.mm-del-all')];
  r.L3_esperan_s = await waitFor(() => B.win.bleInterface.groups._later.length >= 2, 60000);
  const enDisco = () => Array.from(nB.files.keys()).filter((k) => /^nexo_grpw_/.test(k)).length;
  await waitFor(() => enDisco() >= 2, 10000); r.L3_en_disco = enDisco();
  A.win.close(); nA.destroyActivity(); await sleep(500);
  B = await restart(B);
  nB.failLoads = null;
  r.L3_aplicadas_s = await waitFor(async () => (await enB(gid, suf(id.edita3)) || {}).content === '[edita3] nuevo' && (await enB(gid, suf(id.elimina3)) || {}).deleted === true, 40000);
  r.L3_disco_limpio_s = await waitFor(() => enDisco() === 0, 20000);
  r.L3_ok = r.L3_hace.every(Boolean) && r.L3_esperan_s !== null && r.L3_aplicadas_s !== null && r.L3_disco_limpio_s !== null;

  // L5: puntero de foto y texto, ya descifrados (como los deja _prePayload)
  nB.failLoads = /^nexo_groups/;
  B = await restart(B);
  const bi = B.win.bleInterface, dados = [], sa = bi.ackSystem.sendAck;
  bi.ackSystem.sendAck = function (d, m) { dados.push(m); return sa.apply(this, arguments); };
  const llega5 = (i, c) => bi._handlePayload({ deviceId: 'net:' + idA, source: 'net', timestamp: Date.now(), e2eOk: true, content: JSON.stringify({ v: 1, type: 'chat', from: idA, msgId: suf(i), payload: { senderNexoId: idA, senderName: 'A',
    text: JSON.stringify({ type: 'nexo_grp', g: gid, n: 'Acciones', m: [idA, idB], i, c }) } }) });
  llega5('gmpuntero01', JSON.stringify({ type: 'attachment', attachmentType: 'image', payload: 'ptr', ptr: { v: 1 } }));
  llega5('gmtexto0001', '[L5] corto');
  r.L5_en_disco_s = await waitFor(() => enDisco() >= 2, 10000);
  r.L5_texto_confirmado_s = await waitFor(() => dados.includes(suf('gmtexto0001')), 10000);
  await sleep(500);
  r.L5_foto_sin_confirmar = !dados.includes(suf('gmpuntero01'));
  r.L5_ok = r.L5_en_disco_s !== null && r.L5_texto_confirmado_s !== null && r.L5_foto_sin_confirmar;

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|WebSocket/.test(l)).slice(0, 5);
  fin(r.L1_ok && r.L2_ok && r.L3_ok && r.L4_ok && r.L5_ok && r.O1.ok && r.O2.ok && r.O3.ok && r.O4_ok && !r.errores.length);
})().catch((e) => { console.log('ACCIONESGRUPO ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) })); fs.writeFileSync(path.join(__dirname, 'last_logs_accionesgrupo.txt'), logs.join('\n')); process.exit(1); });
