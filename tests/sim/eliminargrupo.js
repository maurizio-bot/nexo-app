// F-90, lo que halló la lectura en frío. A y B se tienen, están cerca y comparten un grupo:
//  H1  A escribe en el grupo con B lejos y lo elimina antes de que le llegue: al volver a verse, B recibe lo del grupo (lo suyo de 1 a 1, no);
//  H2  B, que ya no está en la libreta de A, borra para todos un mensaje suyo del grupo: a A se le borra;
//  H3  A vuelve a agregar a B: siguen hablando en el grupo y 1 a 1;
//  H4  A bloquea a B, lo elimina y después lo desbloquea; B le escribe: ni se entera (su caja sigue igual) ni recibe ✓✓;
//  H5  si la app de A muere a media eliminación, al abrirla se termina de borrar.
// Imprime ELIMINARGRUPO {json} y escribe last_logs_eliminargrupo.txt. Uso: node eliminargrupo.js <dir_build>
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
const out = (r, code) => { console.log('ELIMINARGRUPO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_eliminargrupo.txt'), logs.join('\n')); process.exit(code); };

const tiene = (p, nx) => p.win.bleInterface.getContacts().some((c) => String(c.nexoId || c.deviceUUID || '').toLowerCase() === nx);
const barra = (p) => { const b = p.win.document.getElementById('nx-sinmi-bar'); return b ? b.textContent : ''; };
const quita = (p, nx) => p.win.bleInterface.removeContact(nx, 'el usuario lo borró (menú del contacto)');
const enGrupo = async (p, gid, t) => (await msgsOf(p, gid)).some((m) => !m.deleted && String(m.content).indexOf(t) >= 0);

(async () => {
  const r = { prueba: 'eliminargrupo', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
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

  // ---------- H1 ----------
  radio.block(nA, nB); await sleep(1500);
  A.win.NEXO_openGroupChat(gid); await sleep(600); typeSend(A, '[H1] al grupo');
  await closeChat(A); await openChat(A, idB); typeSend(A, '[H1] solo para B'); await sleep(1500); await closeChat(A);
  quita(A, idB); await sleep(2500);
  r.H1_uno_a_uno_queda = (await msgsOf(A, idB)).filter((m) => !m.hidden).length;
  radio.unblock(nA, nB);
  r.H1_llega_s = await waitFor(() => enGrupo(B, gid, '[H1] al grupo'), 60000);
  r.H1_ok = r.grupo_s !== null && r.grupo_B_a_A_s !== null && r.H1_uno_a_uno_queda === 0 && r.H1_llega_s !== null && !tiene(A, idB) && !(await has(B, idA, '[H1] solo'));

  // ---------- H2 ----------
  await closeChat(B); await openChat(B, idA);
  A.win.bleInterface._msgRequest && typeSend(B, '[H2] uno a uno'); // si no lo supo al eliminarlo (estaba lejos), lo sabe al escribir
  r.H2_barra_s = await waitFor(() => !!barra(B), 30000);
  await closeChat(B); B.win.NEXO_openGroupChat(gid); await sleep(800);
  const mb = (await msgsOf(B, gid)).find((m) => m._own && /del grupo, de B/.test(String(m.content)));
  const el = B.win.document.querySelector('.message[data-msg-id="' + mb.msgId + '"]');
  if (el) el.dispatchEvent(new B.win.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await sleep(400);
  const op = (re) => Array.from(B.win.document.querySelectorAll('button')).filter((b) => re.test(b.textContent.trim())).pop();
  click(B.win, op(/^Eliminar$/)); await sleep(400); r.H2_menu = !!op(/para todos/i); click(B.win, op(/para todos/i)); await sleep(400);
  r.H2_borrado_s = await waitFor(async () => !(await enGrupo(A, gid, 'del grupo, de B')), 40000);
  r.H2_ok = r.H2_barra_s !== null && r.H2_borrado_s !== null;

  // ---------- H3 ----------
  A.win.bleInterface.togglePanel(); r.H3_agregado = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  await closeChat(B); await openChat(B, idA);
  r.H3_caja_s = await waitFor(() => tiene(A, idB) && !barra(B), 40000);
  await openChat(A, idB); typeSend(A, '[H3] A'); typeSend(B, '[H3] B');
  r.H3_hablan_s = await waitFor(async () => delivered(await statusOf(A, idB, '[H3] A')) && delivered(await statusOf(B, idA, '[H3] B')), 60000);
  await closeChat(A); A.win.NEXO_openGroupChat(gid); await sleep(600); typeSend(A, '[H3] grupo');
  r.H3_grupo_s = await waitFor(() => enGrupo(B, gid, '[H3] grupo'), 40000);
  await closeChat(A);
  r.H3_ok = r.H3_agregado && r.H3_caja_s !== null && r.H3_hablan_s !== null && r.H3_grupo_s !== null;

  // ---------- H4 ----------
  A.win.__nexoBlock.set(idB, true); await sleep(500); typeSend(B, '[H4] bloqueado'); await sleep(2500);
  quita(A, idB); await sleep(1500); A.win.__nexoBlock.set(idB, false); await sleep(500);
  typeSend(B, '[H4] tras desbloquear'); try { B.win.bleInterface._resendPendingMessages(idA); } catch (e) {}
  await sleep(10000);
  r.H4_barra = barra(B); r.H4_estados = [await statusOf(B, idA, '[H4] bloqueado'), await statusOf(B, idA, '[H4] tras')];
  r.H4_ok = !r.H4_barra && !r.H4_estados.some(delivered) && !tiene(A, idB);

  // ---------- H5 ----------
  A.win.bleInterface.togglePanel(); await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  await waitFor(() => tiene(A, idB), 30000); await openChat(A, idB); typeSend(A, '[H5] secreto'); await sleep(3000); await closeChat(A);
  const chatB = () => Array.from(nA.files.entries()).filter(([f, t]) => f.indexOf('msgs_v2_' + idB) >= 0 && /\[H5\] secreto/.test(String(t))).length;
  r.H5_antes = chatB();
  A.win.vaultOlvidaChat = () => new Promise(() => {}); // Android mata la app antes de que se borre
  quita(A, idB); await sleep(1500); r.H5_a_medias = chatB();
  A.win.close(); nA.destroyActivity(); await sleep(1000); nA.setAppActive(true); nA.load(); A = await boot('A', nA);
  r.H5_borrado_s = await waitFor(() => chatB() === 0, 15000);
  r.H5_ok = r.H5_antes > 0 && r.H5_a_medias > 0 && r.H5_borrado_s !== null;

  const ok = ['H1_ok', 'H2_ok', 'H3_ok', 'H4_ok', 'H5_ok'].every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  out(r, ok ? 0 : 1);
})().catch((e) => { console.error(e && e.stack); out({ prueba: 'eliminargrupo', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") }, 1); });
