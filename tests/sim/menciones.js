// D-1 (dueño 22-12): MENCIONES con @ en grupos. A conoce a B y a C (B y C no se conocen); grupo de los tres.
//  M1  A escribe «hola @» en el grupo → sale la lista de miembros (sin él mismo); al seguir escribiendo se filtra; tocar uno pone su nombre
//      en la caja; en un correo («ana@») o en un chat 1 a 1 no sale;
//  M2  al enviarla, viaja dentro del cifrado con el NEXO ID del mencionado ({type:'nexo_txt', t:'… @Nombre …', mn:[[nx, nombre]]}: una
//      versión vieja ve «@Nombre»); en los tres teléfonos sale resaltado; tocarlo en C abre la ficha de B; el de B se marca como suyo;
//  M3  B silencia el grupo y deja la app en segundo plano: un mensaje normal o que menciona a otro NO avisa; el que lo menciona a él, SÍ;
//  M4  Ajustes del grupo → apagar «Avisarme si me mencionan»: tampoco avisa la mención (y la parte nativa lo sabe); al encenderlo, sí;
//  M5  «@Nombre» escrito a mano también vale; editar el mensaje quitando el nombre quita el resaltado; un nombre con HTML es texto;
//  M6  los textos en los 18 idiomas.
// Uso: node menciones.js <dir_build>. Imprime MENCIONES {json} y escribe last_logs_menciones.txt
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

async function lista(p) { await sleep(120); return Array.from(p.win.document.querySelectorAll('#nx-mn-lista .nx-mn-item')); }
function escribe(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; try { i.setSelectionRange(t.length, t.length); } catch (e) {} i.dispatchEvent(new p.win.Event('input', { bubbles: true })); }
const envia = (p) => click(p.win, p.win.document.getElementById('send-btn'));
const nombres = (els) => els.map((e) => ((e.querySelector('.nx-pick-name') || {}).textContent || '').trim());
async function llega(p, gid, marca, ms) { let m = null; await waitFor(async () => !!(m = (await msgsOf(p, gid)).find((x) => !x.hidden && String(x.content).indexOf(marca) >= 0)), ms || 40000); return m; }
const burbuja = (p, marca) => Array.from(p.win.document.querySelectorAll('.message')).find((e) => ((e.querySelector('.msg-content') || {}).textContent || '').indexOf(marca) >= 0) || null;

(async () => {
  const r = { prueba: 'menciones', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base)), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({}, base));
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB); const C = await boot('C', nC);
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log('MENCIONES ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_menciones.txt'), logs.join('\n')); process.exit(ok ? 0 : 1); };
  [B, C].forEach((p) => p.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { p.win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50)));
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase(), idA = id(A), idB = id(B), idC = id(C);
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'), okC = await addFound(A, 'C'); A.win.bleInterface.togglePanel();
  if (!okB || !okC) { r.error = 'no empareja'; fin(false); }
  await openChat(A, idB); typeSend(A, 'hola B'); r.par_B_s = await waitFor(() => has(B, idA, 'hola B'), 30000); await closeChat(A);
  await openChat(A, idC); typeSend(A, 'hola C'); r.par_C_s = await waitFor(() => has(C, idA, 'hola C'), 30000);
  escribe(A, 'hola @'); r.M1_en_uno_a_uno = (await lista(A)).length; escribe(A, ''); await closeChat(A);
  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = A.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Mención'; gnm.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(A.win.bleInterface.groups.list)[0];
  r.grupo_s = await waitFor(() => [B, C].every((p) => { const g = p.win.bleInterface.groups.get(gid); return g && !g.inv; }), 60000);
  const nomB = A.win.bleInterface.groups.memberName(idB), nomC = A.win.bleInterface.groups.memberName(idC);
  await sleep(1500);

  // ---------- M1: la lista de miembros ----------
  A.win.NEXO_openGroupChat(gid); await sleep(600);
  escribe(A, 'hola @'); r.M1_todos = nombres(await lista(A));
  escribe(A, 'hola @' + nomC.slice(0, 1).toLowerCase()); r.M1_filtra = nombres(await lista(A));
  escribe(A, 'ana@'); r.M1_correo = (await lista(A)).length;
  escribe(A, 'hola @'); const it = (await lista(A)).find((e) => nombres([e])[0] === nomB);
  click(A.win, it); await sleep(150);
  const caja = A.win.document.getElementById('message-input');
  r.M1_caja = caja.value; r.M1_cierra = (await lista(A)).length === 0;
  escribe(A, caja.value + ','); r.M1_coma = caja.value; escribe(A, r.M1_caja); // el espacio que pone solo sobra delante de un signo
  r.M1_ok = r.M1_coma === 'hola @' + nomB + ',' && r.M1_en_uno_a_uno === 0 && r.M1_todos.slice().sort().join() === [nomB, nomC].sort().join() && r.M1_filtra.indexOf(nomC) === 0 && r.M1_correo === 0 && r.M1_caja === 'hola @' + nomB + ' ' && r.M1_cierra;

  // ---------- M2: viaja con su NEXO ID, resaltado y con ficha ----------
  [B, C].forEach((p) => p.win.NEXO_openGroupChat(gid)); await sleep(600);
  escribe(A, caja.value + 'mira esto [M2]'); envia(A);
  const mB = await llega(B, gid, '[M2]'), mC = await llega(C, gid, '[M2]');
  const jB = (() => { try { return JSON.parse(mB.content); } catch (e) { return {}; } })();
  r.M2_viaja = { type: jB.type, t: jB.t, mn: jB.mn };
  await sleep(800);
  const marca = (p) => { const b = burbuja(p, '[M2]'), e = b && b.querySelector('.nx-mn'); return e ? { t: e.textContent, yo: e.classList.contains('nx-mn-yo') } : null; };
  r.M2_A = marca(A); r.M2_B = marca(B); r.M2_C = marca(C);
  const bc = burbuja(C, '[M2]'); click(C.win, bc && bc.querySelector('.nx-mn')); await sleep(300);
  const ficha = $(C, '#nexo-member-card'); r.M2_ficha = ficha ? (ficha.querySelector('.nx-mcard-id') || {}).textContent : null; if (ficha) ficha.remove();
  const at = '@' + nomB, suyoB = A.win.bleInterface.groups.get(gid).nom && A.win.bleInterface.groups.get(gid).nom[idB];
  r.M2_ok = !!mC && jB.type === 'nexo_txt' && !!suyoB && jB.t === 'hola @' + suyoB + ' mira esto [M2]' && JSON.stringify(jB.mn) === JSON.stringify([[idB, suyoB]]) &&
    r.M2_A && r.M2_A.t === at && [r.M2_B, r.M2_C].every((x) => x && (x.t === '@' + suyoB || x.t === at)) && r.M2_B.yo && !r.M2_C.yo && !r.M2_A.yo && new RegExp(idB, 'i').test(r.M2_ficha || '');

  // un apodo que A le puso a B (Información → nombre, como el usuario) no sale de su teléfono, sepa A cómo se llama B en el grupo o no
  const llama = async (n) => { await closeChat(A); await openChat(A, idB); click(A.win, $(A, '#chat-contact-name')); await sleep(250); const i = $(A, '.nx-info-name'); i.value = n; i.dispatchEvent(new A.win.Event('change')); await sleep(200); A.win.document.querySelectorAll('.nx-panel').forEach((x) => x.remove()); await closeChat(A); A.win.NEXO_openGroupChat(gid); await sleep(500); };
  const nomDeB = () => ((A.win.bleInterface.groups.get(gid).nom || {})[idB]) || null; r.M2_nombre_de_B = nomDeB();
  await llama('Mi apodo'); r.M2_llamado = A.win.bleInterface.groups.memberName(idB);
  escribe(A, 'hey @' + nomB + ' [M2b]'); envia(A); const m2b = await llega(C, gid, '[M2b]'); await sleep(500);
  r.M2_apodo = { viaja: m2b && m2b.content, A: (((burbuja(A, '[M2b]') || A.win.document).querySelector('.nx-mn')) || {}).textContent };
  delete A.win.bleInterface.groups.get(gid).nom; escribe(A, 'eh @' + nomB + ' [M2c]'); envia(A); const m2c = await llega(C, gid, '[M2c]'); r.M2_sin_nombre = m2c && m2c.content;
  r.M2_ok = r.M2_ok && r.M2_llamado === nomB /* en el grupo, el suyo también en mi teléfono (F-221) */ && !!r.M2_nombre_de_B && !!m2b && !!m2c && !/apodo/.test(m2b.content + m2c.content) && m2b.content.indexOf('"' + r.M2_nombre_de_B + '"') > 0 && !/Alguien nuevo/.test(m2c.content) && m2c.content.indexOf('"' + r.M2_nombre_de_B + '"') > 0 && m2c.content.toLowerCase().indexOf('@' + idB) < 0 /* F-221 */ && /"mn":\[\[/.test(m2c.content) && r.M2_apodo.A === '@' + nomB;
  await llama(nomB);

  // ---------- M3: silenciado, solo avisa lo que lo menciona ----------
  await closeChat(B); B.win.__nexoMute.set(gid, 0); setVisible(B, false); await sleep(400);
  let n0 = nB.notifLog.length;
  escribe(A, 'nadie [M3a]'); envia(A); await llega(B, gid, '[M3a]');
  escribe(A, 'oye @' + nomC + ' [M3b]'); envia(A); await llega(B, gid, '[M3b]');
  await sleep(5500); // el aviso de respaldo del nativo sale a los 4 s
  r.M3_callados = msgNotifs(nB, gid, n0).length;
  escribe(A, 'oye ' + at + ' [M3c]'); envia(A);
  r.M3_avisa_s = await waitFor(() => msgNotifs(nB, gid, n0).some((x) => /\[M3c\]/.test(x.text || '')), 40000);
  r.M3_ok = r.M3_callados === 0 && r.M3_avisa_s !== null;

  // con la app de B CERRADA: lo decide la parte nativa (abre el mensaje y mira si lo menciona)
  const deB = (e) => setTimeout(() => { try { B.win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50);
  await sleep(1500); B.win.close(); nB.destroyActivity(); await sleep(1200); n0 = nB.notifLog.length;
  escribe(A, 'nadie [M3d]'); envia(A); await sleep(2500); escribe(A, 'oye ' + at + ' [M3e]'); envia(A);
  r.M3_cerrada_s = await waitFor(() => msgNotifs(nB, gid, n0).some((x) => /\[M3e\]/.test(x.text || '')), 30000);
  r.M3_cerrada_callados = msgNotifs(nB, gid, n0).filter((x) => !/\[M3e\]/.test(x.text || '')).map((x) => x.text);
  vis.B = 'visible'; nB.setAppActive(true); nB.load(); B = await boot('B', nB); B.win.addEventListener('nexo:groups:invite', deB); await llega(B, gid, '[M3e]');
  r.M3_ok = r.M3_ok && r.M3_cerrada_s !== null && !r.M3_cerrada_callados.length;

  // ---------- M4: se puede apagar ----------
  setVisible(B, true); await sleep(300);
  const ajuste = async () => { B.win.NEXO_openGroupMenu(gid); await sleep(200); click(B.win, $(B, '#nexo-group-menu .gm-settings')); await sleep(400); return $(B, '#nexo-gset .gset-mn-box'); };
  const cierra = () => { const s = $(B, '#nexo-gset'); if (s) s.remove(); };
  let box = await ajuste(); r.M4_encendido = !!(box && box.checked);
  if (box) { box.checked = false; box.dispatchEvent(new B.win.Event('change')); } await sleep(300); cierra();
  r.M4_nativo_sabe = !!(nB.sinMn && nB.sinMn.has(gid));
  setVisible(B, false); await sleep(400); n0 = nB.notifLog.length;
  escribe(A, 'otra ' + at + ' [M4a]'); envia(A); await llega(B, gid, '[M4a]'); await sleep(5500);
  r.M4_callado = msgNotifs(nB, gid, n0).length;
  setVisible(B, true); await sleep(300); box = await ajuste(); r.M4_sigue_apagado = !!(box && !box.checked);
  if (box) { box.checked = true; box.dispatchEvent(new B.win.Event('change')); } await sleep(300); cierra();
  setVisible(B, false); await sleep(400);
  escribe(A, 'y ' + at + ' [M4b]'); envia(A);
  r.M4_vuelve_s = await waitFor(() => msgNotifs(nB, gid, n0).some((x) => /\[M4b\]/.test(x.text || '')), 40000);
  setVisible(B, true);
  r.M4_ok = r.M4_encendido && r.M4_nativo_sabe && r.M4_callado === 0 && r.M4_sigue_apagado && r.M4_vuelve_s !== null;

  // ---------- M5: a mano, editado y con HTML ----------
  B.win.NEXO_openGroupChat(gid); await sleep(600);
  escribe(A, 'a mano ' + at + ', ya [M5a]'); envia(A); const m5 = await llega(B, gid, '[M5a]'); await sleep(500);
  await waitFor(() => !!burbuja(B, '[M5a]'), 5000); const m5b = burbuja(B, '[M5a]'); r.M5_a_mano = !!(m5b && m5b.querySelector('.nx-mn'));
  const propio = (await msgsOf(A, gid)).find((x) => x._own && String(x.content).indexOf('[M5a]') >= 0);
  const ba = A.win.document.querySelector('.message[data-msg-id="' + (propio && (propio.msgId || propio.messageId)) + '"] .msg-content');
  if (ba) { ba.dispatchEvent(new A.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await sleep(400); click(A.win, $(A, '#nexo-msg-menu .mm-edit')); await sleep(300); escribe(A, 'sin nadie [M5b]'); envia(A); }
  r.M5_editado_s = m5 ? await waitFor(() => { const e = burbuja(B, '[M5b]'); return !!e && !e.querySelector('.nx-mn'); }, 30000) : null;
  const { importSrc } = require('./srcmod');
  let puro = null; try { puro = await importSrc('ui/menciones_texto.js'); } catch (e) {}
  if (puro) {
    const M = (t, mn) => puro.menciones(JSON.stringify({ type: 'nexo_txt', t, mn }));
    r.M5_puro = [M('x @Ana', [['nx11111111', 'Ana']]).length === 1, M('x @Ana', [['<b>', 'Ana']]).length === 0, M('x @Ana', [['nx11111111', 7]]).length === 0, M('x', 'no').length === 0,
      puro.trozos('@Ana María y @Ana', [['nx11111111', 'Ana'], ['nx22222222', 'Ana María']]).filter((z) => z.nx).map((z) => z.nx).join() === 'nx22222222,nx11111111',
      puro.trozos('correo@Ana @Anabel', [['nx11111111', 'Ana']]).every((z) => !z.nx),
      puro.meMenciona(JSON.stringify({ type: 'nexo_txt', t: 'hola', mn: [['nx11111111', 'Ana']] }), 'nx11111111') === false,
      JSON.stringify(puro.buscaMenciones('ve @Mi amor y @Leo', [['nx11111111', 'Mi amor', 'Ana'], ['nx22222222', 'Leo', 'Leo'], ['nx33333333', 'Leo', 'Leo B']], ['nx33333333'])) === JSON.stringify({ t: 've @Ana y @Leo B', mn: [['nx11111111', 'Ana'], ['nx33333333', 'Leo B']] }),
      puro.buscaMenciones('ve @Leo', [['nx22222222', 'Leo', 'Leo'], ['nx33333333', 'Leo', 'Leo B']], []).mn.length === 0,
      ((u) => puro.trozos('@Ana ', [['nx11111111', 'Ana'], ['nx22222222', 'Ana']], u)[0].nx + puro.trozos(' @Ana', [['nx11111111', 'Ana'], ['nx22222222', 'Ana']], u)[1].nx)({}) === 'nx11111111nx22222222',
      puro.trozos('@Ana @Ana', [['nx11111111', 'Ana'], ['nx22222222', 'Ana']]).filter((z) => z.nx).map((z) => z.nx).join() === 'nx11111111,nx22222222'];
  }
  escribe(A, ''); 
  A.win.NEXO_sendGroupText(gid, JSON.stringify({ type: 'nexo_txt', t: 'ojo @<img src=x> [M5c]', mn: [['nx00000000', '<img src=x>']] }), 'ojo');
  await llega(B, gid, '[M5c]'); await sleep(500);
  const hb = burbuja(B, '[M5c]'); r.M5_html = !!(hb && !hb.querySelector('img[src="x"]') && (hb.querySelector('.nx-mn') || {}).textContent === '@<img src=x>');
  r.M5_ok = r.M5_a_mano && r.M5_editado_s !== null && !!r.M5_puro && r.M5_puro.every(Boolean) && r.M5_html;

  // ---------- M6: textos ----------
  r.M6_faltan = [];
  for (const l of ['es', 'it', 'en', 'pt', 'fr', 'de', 'id', 'hi', 'uk', 'ru', 'tr', 'vi', 'th', 'tl', 'ar', 'ja', 'ko', 'zh', 'fa', 'ur', 'my', 'sw', 'am', 'bn', 'ps', 'ne', 'ha', 'ht', 'mg']) {
    const T = Object.assign({}, (await importSrc('ui/i18n/' + l + '.js')).default, (await importSrc('ui/i18n/' + l + '_b.js')).default);
    ['mn_lista', 'mn_avisar', 'mute_note_grp'].forEach((k) => { if (!T[k] || VOSEO.test(T[k])) r.M6_faltan.push(l + '.' + k); });
  }
  r.M6_ok = !r.M6_faltan.length;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch|micrófono|getUserMedia/.test(l)).slice(0, 5);
  fin(r.grupo_s !== null && r.M1_ok && r.M2_ok && r.M3_ok && r.M4_ok && r.M5_ok && r.M6_ok && !r.errores.length);
})().catch((e) => { console.log('MENCIONES ' + JSON.stringify({ prueba: 'menciones', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_menciones.txt'), logs.join('\n')); process.exit(1); });
