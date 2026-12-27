// SEG-R 8: lo que un miembro mete en un mensaje de GRUPO solo vale como mensaje del grupo. Dos teléfonos con un grupo en común:
//  N1  una acción del chat 1 a 1 (cambiar su foto) dentro de un mensaje de grupo no se aplica, corta ni larga, y no queda como mensaje;
//      directa y sin bloquear sí se aplica (la prueba mira donde debe); N2 tampoco si lo tengo bloqueado;
//  N5  nada 1 a 1 de alguien bloqueado entra por decir «nexo_grp» en cualquier parte: ni una acción (corta o larga) ni un texto;
//  N3  el aviso de un mensaje de grupo de quien no es mi contacto dice «Alguien nuevo» o el nombre con que se presenta en el grupo (F-221), no el del teléfono que mande con el mensaje;
//  N4  los mensajes normales del grupo siguen llegando.
//  R1  SEG-R 6: un adjunto que trae dentro referencias que son de cada teléfono (al buzón de otro archivo, a un archivo guardado) se guarda sin
//      ellas, en el grupo y 1 a 1, corto, largo y por el buzón de archivos; el del buzón conserva la suya, y el adjunto sigue llegando.
// Imprime ACCIONENGRUPO {json} y escribe last_logs_accionengrupo.txt. Uso: node accionengrupo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
const TAG = (p) => 'p=' + p.name + '_';
async function boot(p, ls) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      (ls || []).forEach(([k, v]) => win.localStorage.setItem(k, v)); // la vista web conserva su localStorage al reiniciar
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.NEXO_REQ_FLOOD = { min: 500 }; /* aquí se agregan y eliminan varias veces en segundos */ if (p.old) win.NEXO_NO_GRPSOBRE = true; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = p.native.plugin(), nm = pl.notifyMessage; p.avisos = []; pl.notifyMessage = function (a) { p.avisos.push(a); return nm.apply(pl, arguments); };
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
      // Cada conexión a un relé lleva la etiqueta del teléfono (el relé de prueba corta, calla o rechaza las de uno solo);
      // sin internet (p.noNet) ninguna conexión nueva abre
      const Real = win.WebSocket;
      const tagged = (u) => { try { const x = new URL(String(u)); if (x.hostname === '127.0.0.1') { x.searchParams.set('p', p.name + '_'); return x.toString(); } } catch (e) {} return u; };
      const WS = function (u, pr) { if (p.noNet) return new NoNetWS(u); return pr ? new Real(tagged(u), pr) : new Real(tagged(u)); };
      WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; WS.prototype = Real.prototype;
      win.WebSocket = WS;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  p.win = win;
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(250); } return null; }
const vis = (c) => { const s = String(c == null ? '' : c); if (s.charAt(0) === '{') { try { const o = JSON.parse(s); if (o && typeof o.t === 'string') return o.t; } catch (e) {} } return s; };
const own = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).find((m) => m._own && vis(m.content).trim() === text);
const has = async (p, chat, text) => (await p.win.vaultLoadMessages(chat)).some((m) => !m._own && vis(m.content).trim() === text);
const stOf = async (p, chat, text) => { const m = await own(p, chat, text); return m ? m.status : null; };
let relays = [];

const listaDe = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row .ble-contact-name')).map((e) => e.textContent);
const libreta = (p) => p.win.bleInterface.getBLEContacts().map((c) => String(c.nexoId || c.deviceUUID).toLowerCase());
async function abre(p, cid) { try { await p.win.bleInterface.openChat(cid); } catch (e) {} await sleep(600); }
function corta(p) { p.noNet = true; p.win.bleInterface.net.relays.forEach((rl) => { try { if (rl.ws) rl.ws.close(); } catch (e) {} }); }
// cerrar la app y abrirla: lo que solo vivía en memoria se pierde
async function reabre(p) { const ls = Object.keys(p.win.localStorage).map((k) => [k, p.win.localStorage.getItem(k)]); try { p.win.bleInterface.net._closeAll(); } catch (e) {} p.win.close(); await boot(p, ls); }
function vuelve(p) { p.noNet = false; p.win.bleInterface.net.relays.forEach((rl) => { rl.retryAt = 0; }); p.win.bleInterface.net.tick(); }
const online = (p) => p.win.bleInterface.net.online();
const save = () => fs.writeFileSync(path.join(__dirname, 'last_logs_accionengrupo.txt'), logs.join('\n'));
const entregado = (s) => s === 'delivered' || s === 'read';

(async () => {
  const r = { prueba: 'accionengrupo', build: path.basename(buildDir) };
  relays = [new NostrRelay(), new NostrRelay()];
  RELAYS = [await relays[0].start(), await relays[1].start()];
  const radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n, native: new NativePhone(n, mac, Object.assign({}, base, { wifi, noL2: true })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'a'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'b');
  for (const p of [A, B]) { radio.add(p.native); p.native.load(); }
  await Promise.all([boot(A), boot(B)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const fin = (code) => { save(); console.log('ACCIONENGRUPO ' + JSON.stringify(r)); process.exit(code); };
  B.win.bleInterface.togglePanel(); const ok0 = await addFound(B, 'A'); B.win.bleInterface.togglePanel();
  if (!ok0) { Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }); fin(1); }
  await openChatWith(A, 'B'); await openChatWith(B, 'A'); sendText(A, 'hola B'); await sleep(1000); sendText(B, 'hola A');
  r.hablan_s = await waitFor(async () => (await has(B, idA, 'hola B')) && (await has(A, idB, 'hola A')), 30000);
  await closeChat(A); await closeChat(B);
  // un grupo en común
  await closeChat(A); A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Los dos'; gnm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_s = await waitFor(() => !!B.win.bleInterface.groups.get(gid), 60000);
  try { B.win.bleInterface.groups.acceptInvite(gid); } catch (e) {}
  await closeChat(A); await closeChat(B);
  const G = B.win.bleInterface.groups, bi = A.win.bleInterface;
  const deB = async (t) => { G.sendText(gid, JSON.stringify({ type: 'nexo_txt', t })); return waitFor(() => has(A, gid, t), 40000); };
  const foto = () => { const c = bi.getBLEContacts().find((x) => String(x.nexoId || x.deviceUUID).toLowerCase() === idB); return (c && c.avh) || ''; };
  const accion = (h, largo) => JSON.stringify({ type: 'nexo_act', act: 'av', h, img: 'data:image/jpeg;base64,' + '/9j/'.repeat(largo ? 900 : 8), t: Date.now() });
  const actos = async () => (await A.win.vaultLoadMessages(gid)).filter((m) => String(m.content).indexOf('nexo_act') >= 0).length;
  // en un mensaje de grupo: se espera a que el teléfono de A lo confirme (lo tiene y lo atendió)
  const enGrupo = async (h, largo) => {
    const mid = G.sendText(gid, accion(h, largo));
    const s = await waitFor(() => { const st = G.st[mid]; return st && /delivered|read/.test(String(st.m[idA])); }, 45000);
    await sleep(1500);
    return { confirmado_s: s, foto: foto() };
  };
  r.normal_s = await deB('uno');
  r.N1_corta = await enGrupo('enGrupoCorta', false);
  r.N1_larga = await enGrupo('enGrupoLarga', true);
  B.win.bleInterface.sendChatMessage(idA, accion('directa', false), 'msg' + Date.now() + 'directa', 0).catch(() => {});
  r.N1_directa_s = await waitFor(() => foto() === 'directa', 30000);
  A.win.__nexoBlock.set(idB, true); await sleep(500);
  r.N2_corta = await enGrupo('bloqueadoCorta', false);
  r.N2_larga = await enGrupo('bloqueadoLarga', true);
  // N5: directas, con la palabra dentro
  const conPalabra = (h, largo) => JSON.stringify(Object.assign(JSON.parse(accion(h, largo)), { z: 'nexo_grp' }));
  for (const [i, w] of [conPalabra('palabraCorta', false), conPalabra('palabraLarga', true), 'texto con "nexo_grp" dentro'].entries()) { B.win.bleInterface.sendChatMessage(idA, w, 'msg' + Date.now() + 'palab' + i, 0).catch(() => {}); await sleep(5000); }
  r.N5 = { foto: foto(), textos: (await A.win.vaultLoadMessages(idB)).filter((m) => !m._own && String(m.content).indexOf('nexo_grp') >= 0).length };
  r.N5_ok = r.N5.foto === 'directa' && r.N5.textos === 0;
  A.win.__nexoBlock.set(idB, false); await sleep(500);
  r.N1_ok = r.N1_directa_s !== null && r.N1_corta.confirmado_s !== null && r.N1_larga.confirmado_s !== null && !/enGrupo/.test(r.N1_corta.foto + r.N1_larga.foto);
  r.N2_ok = r.N2_corta.confirmado_s !== null && r.N2_larga.confirmado_s !== null && r.N2_corta.foto === 'directa' && r.N2_larga.foto === 'directa';
  r.sin_burbuja = (await actos()) === 0;

  // R1: referencias ajenas dentro de un adjunto
  const AJENA = { v: 1, kind: 'file-pointer', alg: 'AES-256-GCM', k: 'QUpFTkE='.repeat(5), hash: 'AJENA' };
  const locales = (n) => ({ name: n, blobPtr: AJENA, fullRef: 'ref_AJENA', lazyRef: 'ref_AJENA', thumbOnly: true, cita: { AJENA: 1 } });
  const adj = (n, kb, mas) => JSON.stringify(Object.assign({ type: 'attachment', attachmentType: 'image', payload: Buffer.alloc(kb, 7).toString('base64'), meta: locales(n) }, mas || {}));
  const visto = async (chat, n) => { let m = null; const s = await waitFor(async () => { m = (await A.win.vaultLoadMessages(chat)).find((x) => !x._own && JSON.stringify(x).indexOf(n) >= 0); return !!m; }, 60000); const t = JSON.stringify(m || {}); return { s, limpio: s !== null && t.indexOf('AJENA') < 0, meta: m && m.attachmentMeta, donde: t.replace(/[A-Za-z0-9+/=]{60,}/g, '…').substring(0, 400) }; };
  G.sendText(gid, adj('gcorta.png', 60)); r.R1_grupo_corto = await visto(gid, 'gcorta.png');
  G.sendText(gid, adj('glarga.png', 6000)); r.R1_grupo_largo = await visto(gid, 'glarga.png');
  B.win.bleInterface.sendChatMessage(idA, adj('ucorta.png', 60), 'msg' + Date.now() + 'ucorta', 0).catch(() => {}); r.R1_uno_corto = await visto(idB, 'ucorta.png');
  B.win.bleInterface.sendChatMessage(idA, adj('ularga.png', 6000), 'msg' + Date.now() + 'ularga', 0).catch(() => {}); r.R1_uno_largo = await visto(idB, 'ularga.png');
  B.win.bleInterface.sendChatMessage(idA, ' ' + adj('uespacio.png', 60), 'msg' + Date.now() + 'uespac', 0).catch(() => {}); r.R1_uno_espacio = await visto(idB, 'uespacio.png');
  const idG = 'gm' + (Date.now() - 1000) + 'sinc'; // lo que me faltaba de un grupo, por la sincronía
  B.win.bleInterface.sendChatMessage(idA, JSON.stringify({ type: 'nexo_act', act: 'gsy', g: gid, it: [{ i: idG, f: idB, ts: Date.now(), c: adj('gsinc.png', 60) }] }), 'msg' + Date.now() + 'gsinc', 0).catch(() => {}); r.R1_sincronia = await visto(gid, 'gsinc.png');
  r.internet_s = await waitFor(() => [A, B].every((p) => p.win.bleInterface.net.online()), 60000);
  const pt = await B.win.bleInterface.ackSystem.stageBlobFor('gm' + Date.now() + 'buzon', Buffer.alloc(9000, 8).toString('base64'), { type: 'image', name: 'buzon.png' }, [idA]);
  G.sendText(gid, adj('buzon.png', 60, { payload: 'ptr', ptr: pt })); r.R1_buzon = await visto(gid, 'buzon.png');
  r.R1_buzon_la_suya = !!(r.R1_buzon.meta && r.R1_buzon.meta.blobPtr && r.R1_buzon.meta.blobPtr.hash === pt.hash);
  r.R1_ok = r.R1_buzon_la_suya && [r.R1_grupo_corto, r.R1_grupo_largo, r.R1_uno_corto, r.R1_uno_largo, r.R1_uno_espacio, r.R1_sincronia, r.R1_buzon].every((x) => x.limpio);
  [r.R1_grupo_corto, r.R1_grupo_largo, r.R1_uno_corto, r.R1_uno_largo, r.R1_uno_espacio, r.R1_sincronia, r.R1_buzon].forEach((x) => { delete x.meta; if (x.limpio) delete x.donde; });

  bi.removeContact(idB); await sleep(1500);
  B.win.bleInterface.localDeviceName = 'Soporte Nexbeat';
  // la app de A, en segundo plano: ahí es donde avisa el teléfono
  Object.defineProperty(A.win.document, 'hidden', { value: true, configurable: true }); Object.defineProperty(A.win.document, 'visibilityState', { value: 'hidden', configurable: true }); A.win.document.dispatchEvent(new A.win.Event('visibilitychange'));
  A.avisos.length = 0;
  r.N3_llega_s = await deB('dos'); r.N3_largo_s = await deB('largo ' + 'x'.repeat(1500));
  await waitFor(() => A.avisos.filter((a) => String(a.chatId).toLowerCase() === gid).length >= 2, 10000);
  r.N3_avisos = A.avisos.filter((a) => String(a.chatId).toLowerCase() === gid).map((a) => String(a.text).substring(0, 40));
  r.N3_ok = r.N3_avisos.length >= 2 && r.N3_avisos.every((t) => /^(B|Contacto de .+): /.test(t)) /* F-221: el nombre con que se presentó en el grupo; ni el ID ni el que puso después su teléfono */;
  r.N4_ok = r.normal_s !== null && r.N3_llega_s !== null && r.N3_largo_s !== null;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.N1_ok && r.N2_ok && r.N5_ok && r.sin_burbuja && r.N3_ok && r.N4_ok && r.R1_ok && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  fin(ok ? 0 : 1);
})().catch((e) => { console.log('ACCIONENGRUPO ' + JSON.stringify({ prueba: 'accionengrupo', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); save(); process.exit(1); });
