// D-6 (dueño 22-12): CARPETAS de chats. A con dos contactos (B y C) y un grupo.
//  C1  sin carpetas no hay pestañas; en el menú de un chat, «Carpetas» crea la primera con él dentro y salen «Todos» y la carpeta;
//  C2  tocarla deja solo sus chats; lo no leído suma en su pestaña; buscar mira en todos; una vacía lo dice y se puede volver;
//  C3  un grupo entra desde su menú; un chat puede estar en dos; sacarlo; cambiar el nombre; un nombre con HTML es texto;
//  C4  tras reiniciar siguen; quitar de la lista y archivar siguen igual;  C5  borrar la carpeta no borra chats;  C6  18 idiomas.
// Uso: node carpetas.js <dir_build>. Imprime CARPETAS {json} y escribe last_logs_carpetas.txt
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
const VOSEO = /(^|[^a-záéíóúüñ])(mirá|tocá|podés|tenés|querés|activá|silenciá|elegí|vos)(?![a-záéíóúüñ])/i;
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
// avisos de mensaje (no de llamada) de un chat desde la marca n0
const msgNotifs = (n, chat, n0) => n.notifLog.slice(n0).filter((x) => x.chatId === chat && !x.call && !x.callEnd && !x.update);

const L = '#main-contacts-list ';
const filas = (p) => Array.from(p.win.document.querySelectorAll(L + '.ble-contact-row .ble-contact-name')).map((e) => e.textContent.trim()).filter((x) => x !== 'Nexbeat').sort();
const pest = (p) => Array.from(p.win.document.querySelectorAll('#nx-carpetas .nx-carp')).map((b) => b.textContent + (b.classList.contains('on') ? '*' : ''));
// la lista se dibuja como mucho cada 300 ms (ble_ui.renderContactsList): se espera a ese dibujo
const toca = async (p, n) => { click(p.win, Array.from(p.win.document.querySelectorAll('#nx-carpetas .nx-carp')).find((b) => (b.querySelector('.nx-carp-n') || {}).textContent === n)); await sleep(450); };
const pinta = async (p) => { p.win.bleInterface.renderContactsList(); await sleep(450); };
const menuDe = async (p, n) => { const f = Array.from(p.win.document.querySelectorAll(L + '.ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent.trim() === n); click(p.win, f && f.querySelector('.ble-contact-avatar')); await sleep(200); };
const carp = async (p, n) => { await menuDe(p, n); click(p.win, $(p, '.ble-contact-menu [data-action="folders"]') || $(p, '#nexo-group-menu .gm-folders')); await sleep(200); };
const nombra = async (p, v) => { const i = $(p, '.carp-nombre'); if (!i) return false; i.value = v; click(p.win, $(p, '.carp-ok')); await sleep(450); return true; };
const marca = async (p, n, on) => { const l = Array.from(p.win.document.querySelectorAll('.carp-fila')).find((x) => x.textContent.trim() === n), c = l && l.querySelector('input'); if (c) { c.checked = on; c.dispatchEvent(new p.win.Event('change')); } const h = $(p, '#nexo-carp-hoja'); if (h) h.remove(); await sleep(450); };

(async () => {
  const r = { prueba: 'carpetas', build: path.basename(buildDir) };
  const radio = new Radio(), M = ['AA:AA:AA:AA:AA:01', 'BB:BB:BB:BB:BB:02', 'CC:CC:CC:CC:CC:03'];
  const N = M.map((m, i) => new NativePhone('ABC'[i], m, Object.assign({}, base))); N.forEach((n) => { radio.add(n); n.load(); });
  let [A, B, C] = await Promise.all(N.map((n, i) => boot('ABC'[i], n))); const nA = N[0];
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('CARPETAS ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_carpetas.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase(), idC = C.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const ok2 = (await addFound(A, 'B')) && (await addFound(A, 'C')); A.win.bleInterface.togglePanel();
  if (!ok2) { r.error = 'no empareja'; fin(false); }
  for (const x of [idB, idC]) { await openChat(A, x); typeSend(A, 'hola ' + x); await closeChat(A); }
  await waitFor(async () => (await has(B, idA, 'hola')) && (await has(C, idA, 'hola')), 30000);
  A.win.NEXO_newGroupWith(); await sleep(400); const sh = A.win.document.getElementById('nexo-group-sheet');
  sh.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const g = sh.querySelector('#nexo-group-name'); g.value = 'Equipo'; g.dispatchEvent(new A.win.Event('input')); click(A.win, sh.querySelector('#nexo-group-create')); await sleep(900); await closeChat(A); await pinta(A);
  const G = '👥 Equipo';

  r.C1_antes = pest(A); r.C1_filas = filas(A); await carp(A, 'B'); r.C1_pide = await nombra(A, 'Familia'); r.C1_pest = pest(A);
  r.C1_ok = !r.C1_antes.length && r.C1_filas.join() === ['B', 'C', G].sort().join() && r.C1_pide && r.C1_pest.join() === 'Todos*,Familia';

  await toca(A, 'Familia'); r.C2_filas = filas(A); r.C2_pest = pest(A);
  await openChat(B, idA); typeSend(B, 'te leo [C2]'); await waitFor(() => has(A, idB, '[C2]'), 20000); await pinta(A); r.C2_num = pest(A);
  const s = A.win.document.getElementById('nexo-contacts-search-input'); r.C2_hay_lupa = !!s;
  await toca(A, 'Todos'); r.C2_todos = filas(A);
  r.C2_ok = r.C2_filas.join() === 'B' && r.C2_pest.join() === 'Todos,Familia*' && r.C2_num.join() === 'Todos,Familia1*' && r.C2_todos.length === 3;

  await carp(A, G); click(A.win, $(A, '.carp-nueva')); await sleep(200); await nombra(A, '<b>Fútbol</b>'); await carp(A, 'B'); await marca(A, '<b>Fútbol</b>', true);
  await toca(A, '<b>Fútbol</b>'); r.C3_dos = filas(A); r.C3_html = !$(A, '#nx-carpetas b');
  await toca(A, 'Familia'); await carp(A, 'B'); await marca(A, 'Familia', false); r.C3_vacia = [filas(A).length, (($(A, '.nx-carp-vacia') || {}).textContent) || '', pest(A).length];
  await toca(A, 'Familia'); click(A.win, $(A, '.carp-renombra')); await sleep(200); await nombra(A, 'Casa'); r.C3_nombre = pest(A).map((x) => x.replace(/\d*\*?$/, ''));
  r.C3_ok = r.C3_dos.join() === ['B', G].sort().join() && r.C3_html && r.C3_vacia[0] === 0 && /Aún no hay chats/.test(r.C3_vacia[1]) && r.C3_vacia[2] === 3 && r.C3_nombre.join() === 'Todos,Casa,<b>Fútbol</b>';

  await sleep(500); A.win.close(); nA.destroyActivity(); await sleep(800); nA.load(); A = await boot('A', nA); await sleep(1200); await pinta(A);
  r.C4_pest = pest(A).map((x) => x.replace(/\d*\*?$/, '')); await toca(A, '<b>Fútbol</b>'); r.C4_filas = filas(A);
  await menuDe(A, 'B'); click(A.win, $(A, '.ble-contact-menu [data-action="archive"]')); await sleep(300); await pinta(A); r.C4_archivado = filas(A);
  r.C4_ok = r.C4_pest.join() === 'Todos,Casa,<b>Fútbol</b>' && r.C4_filas.join() === ['B', G].sort().join() && r.C4_archivado.join() === G;

  await toca(A, '<b>Fútbol</b>'); click(A.win, $(A, '.carp-borra')); await sleep(450); r.C5_pest = pest(A); r.C5_filas = filas(A); r.C5_siguen = (A.win.vaultLoadContacts() || []).length;
  await toca(A, 'Casa'); await toca(A, 'Casa'); click(A.win, $(A, '.carp-borra')); await sleep(450); r.C5_sin = pest(A).length;
  r.C5_ok = r.C5_pest.join() === 'Todos*,Casa' && r.C5_filas.join() === ['C', G].sort().join() && r.C5_siguen === 2 && r.C5_sin === 0;

  // C7: un contacto reinstalado se junta con su NEXO ID nuevo (aquí, de C a B): sigue en la carpeta
  A.win.NEXO_listView.setArchived(idB, false); await pinta(A); await carp(A, 'C'); await nombra(A, 'Unida');
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:contacto:unido', { detail: { de: idC, a: idB } })); await sleep(450); await toca(A, 'Unida'); r.C7_filas = filas(A); r.C7_ok = r.C7_filas.join() === 'B';

  const { importSrc } = require('./srcmod'); r.C6_faltan = [];
  for (const l of ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh']) {
    const T = (await importSrc('ui/i18n/' + l + '_b.js')).default;
    ['carp_t', 'carp_todos', 'carp_nueva', 'carp_ph', 'carp_hecha', 'carp_nombre', 'carp_borra', 'carp_nota', 'carp_vacia'].forEach((k) => { if (!T[k] || VOSEO.test(T[k]) || (k === 'carp_hecha' && !/\{n\}/.test(T[k]))) r.C6_faltan.push(l + '.' + k); });
  }
  r.C6_ok = !r.C6_faltan.length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin([1, 2, 3, 4, 5, 6, 7].every((n) => r['C' + n + '_ok']) && !r.errores.length);
})().catch((e) => { console.log('CARPETAS ' + JSON.stringify({ prueba: 'carpetas', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_carpetas.txt'), logs.join('\n')); process.exit(1); });
