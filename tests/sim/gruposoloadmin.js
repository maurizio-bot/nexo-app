// Dueño 05-12 «solo los administradores escriben»: quien NO es admin no tiene barra de escribir (ni texto, ni adjuntar, ni micrófono)
// y, si su teléfono iba atrasado y escribió igual, los demás le contestan: se pone al día y su mensaje queda «No se entregó».
//  1. A crea el grupo con B y C (todos escriben); C escribe y llega.  2. A pone «solo administradores»: a C se le quita la barra.
//  3. C se atrasa (estado viejo, sin el cambio): vuelve a tener barra y escribe.  4. A lo descarta y le contesta: a C se le quita la
//     barra y su burbuja dice «No se entregó» (también guardado, rej = 1); B no lo guarda.
// Uso: node gruposoloadmin.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 10, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 300))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  // dueño 24-11: entrar a un grupo es una invitación; en esta prueba el usuario la acepta al momento
  win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { win.bleInterface.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50));
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
const q = (p, sel) => p.win.document.querySelector(sel);
async function openChatWith(p, name) {
  // 24-11: la fila de un grupo sale al aceptar la invitación (un momento después): se espera hasta 5 s
  let row = null; for (let i = 0; i < 25 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(200); }
  click(p.win, row); await sleep(500); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(200); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return !!(await c()); };
const vaultHas = async (p, cid, re) => (await p.win.vaultLoadMessages(cid)).some((m) => re.test(m.content || ''));
const gsOf = (p) => p.win.bleInterface.groups;
const st = (p, gid) => { const g = gsOf(p).get(gid); return g && g.s; };
const check = (p, sel) => { const cb = q(p, sel); if (cb) { cb.checked = true; cb.dispatchEvent(new p.win.Event('change')); } return !!cb; };

(async () => {
  const radio = new Radio();
  const names = ['A', 'B', 'C'];
  const natives = names.map((n, i) => new NativePhone(n, n + n + ':' + n + n + ':00:00:00:0' + (i + 1), opts));
  natives.forEach((n) => { radio.add(n); n.load(); });
  const [A, B, C] = await Promise.all(names.map((n, i) => boot(n, natives[i])));
  const id = (p) => p.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); for (const n of ['B', 'C']) await addFound(A, n); A.win.bleInterface.togglePanel();
  await sleep(1500);
  for (const n of ['B', 'C']) { await openChatWith(A, n); await sendText(A, 'hola ' + n); await sleep(2500); await closeChat(A); }

  // 1. Grupo en modo Control, todos escriben
  A.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = q(A, '#nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { const nm = cb.parentNode.querySelector('.nx-pick-name').textContent; if (nm === 'B' || nm === 'C') { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); } });
  A.win.__nexoGrpOpts = { md: 'c', ow: 0, oa: 1, ad: [] };
  const nmIn = sheet.querySelector('#nexo-group-name'); nmIn.value = 'Correos'; nmIn.dispatchEvent(new A.win.Event('input'));
  click(A.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  A.win.__nexoGrpOpts = null;
  const gid = Object.keys(gsOf(A).list)[0];
  await closeChat(A);
  r.v1_en_C = await wait(() => st(C, gid) && st(C, gid).v === 1 && st(C, gid).ow === 0, 60);
  r.v1_en_B = await wait(() => st(B, gid) && st(B, gid).v === 1, 60);
  await openChatWith(C, '👥 Correos');
  r.C_con_barra = !!q(C, '#message-input') && !q(C, '#input-area').classList.contains('nx-gro');
  await sendText(C, 'mi correo 1'); await sleep(300);
  r.llega_a_B = await wait(() => vaultHas(B, gid, /mi correo 1/), 30);

  // 2. Solo administradores escriben
  await gsOf(A).setSettings(gid, { ow: 1 });
  r.ow_en_C = await wait(() => st(C, gid).ow === 1, 60);
  r.C_sin_barra = await wait(() => q(C, '#input-area').classList.contains('nx-gro') && /Solo los administradores/.test((q(C, '#nx-gro-bar') || {}).textContent || ''), 10);

  // 3. C se atrasa (se perdió el cambio): su teléfono cree que puede escribir
  { const g = gsOf(C).get(gid); const old = g.sl[g.sl.length - 2]; g.sl = g.sl.slice(0, g.sl.length - 1); g.s = old; }
  C.win.dispatchEvent(new C.win.CustomEvent('nexo:groups', { detail: { id: gid } })); await sleep(300);
  r.C_atrasado_con_barra = st(C, gid).ow === 0 && !q(C, '#input-area').classList.contains('nx-gro');
  await sendText(C, 'mi correo 2'); await sleep(300);
  let mid = null;
  { const own = Array.from(C.win.document.querySelectorAll('#messages-container .message.own')).pop(); const s = own && own.querySelector('.msg-status'); mid = s && s.dataset.msgId; }
  r.burbuja_en_C = !!mid;

  // 4. A lo descarta y le contesta
  r.A_descarta = await wait(() => logs.some((l) => /\[A\].*descartado: solo los administradores escriben/.test(l)), 30);
  r.C_al_dia = await wait(() => st(C, gid).ow === 1, 30);
  r.C_sin_barra_otra_vez = await wait(() => q(C, '#input-area').classList.contains('nx-gro'), 10);
  r.C_no_se_entrego = await wait(() => { const s = mid && q(C, '.msg-status[data-msg-id="' + mid + '"]'); const m = s && s.closest('.message'); return !!m && m.classList.contains('nx-rej') && /No se entregó/.test((m.querySelector('.nx-rej-note') || {}).textContent || ''); }, 20);
  r.C_guardado_rej = await wait(async () => (await C.win.vaultLoadMessages(gid)).some((m) => (m.msgId || m.messageId) === mid && m.rej === 1), 10);
  await sleep(1500);
  r.ni_tick_tardio = (() => { const s = q(C, '.msg-status[data-msg-id="' + mid + '"]'); return !!s && s.textContent === '!'; })();
  r.B_no_lo_guarda = !(await vaultHas(B, gid, /mi correo 2/));

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css/.test(l)).slice(0, 5);
  const fails = Object.keys(r).filter((k) => r[k] === false);
  if (r.errores.length) fails.push('errores');
  r.resultado = fails.length ? 'FALLO' : 'OK';
  if (fails.length) r.fallan = fails;
  console.log('GRUPOSOLOADMIN ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_gruposoloadmin.txt'), logs.join('\n'));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_gruposoloadmin.txt'), logs.join('\n')); process.exit(1); });
