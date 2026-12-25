// D-13 en un GRUPO (2.ª lectura en frío, 25-12). A y B comparten un grupo:
//  G1  el tope quita fotos MÍAS viejas con pie; quien entra pide los mensajes anteriores → le llega el pie («nunca textos») y no «archivo grande»;
//  G2  la sincronía me trae fotos de hace 3 días que me faltaban (sin avisos ni «sin leer»): mientras no abra el grupo, el tope no las toca,
//      ni días después; abierto el grupo, sí (contraprueba).
// Uso: node topegrupo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const ojos = require('./tope_ojos');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [], r = { build: path.basename(buildDir) };
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); ojos(win); const pl = native.plugin(), lf = pl.listFiles; pl.listFiles = async (x) => { const q = await lf(x); return { files: q.files, sizes: q.files.map((f, i) => (/^nexo_att_/.test(f) ? 60 * 1048576 : q.sizes ? q.sizes[i] : 0)) }; }; win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(150); } return false; }
function fin() {
  r.errores = logs.filter((l) => /TypeError|undefined is not|\[TOPE\] .*: (?!\d+ archivo)/.test(l)).slice(0, 4);
  const ok = !r.error && !r.errores.length && Object.keys(r).every((k) => r[k] !== false);
  r.resultado = ok ? 'OK' : 'FALLO'; console.log('TOPEGRUPO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_topegrupo.txt'), logs.join('\n')); process.exit(ok ? 0 : 1);
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  B.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = B.win.document.querySelector('#ble-new-device > div button'); if (!add && !B.win.bleInterface.isScanning) click(B.win, B.win.document.getElementById('ble-scan-btn')); }
  if (!add) { r.error = 'no empareja'; fin(); }
  click(B.win, add); await sleep(2500); B.win.bleInterface.togglePanel();
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  // B crea el grupo con A
  B.win.NEXO_newGroupWith(); await sleep(400);
  const sheet = B.win.document.getElementById('nexo-group-sheet');
  sheet.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new B.win.Event('change')); });
  const gnm = sheet.querySelector('#nexo-group-name'); gnm.value = 'Los dos'; gnm.dispatchEvent(new B.win.Event('input'));
  click(B.win, sheet.querySelector('#nexo-group-create')); await sleep(800);
  const gid = Object.keys(B.win.bleInterface.groups.list)[0];
  B.win.dispatchEvent(new B.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300);
  r.invitado = await waitFor(() => !!A.win.bleInterface.groups.get(gid), 60000);
  const D = 24 * 3600000, ahora = Date.now(), datos = Buffer.alloc(3000, 7).toString('base64'), T = () => B.win.NEXO_tope;
  const reloj = B.win.Date.now, conReloj = async (ms, fn) => { B.win.Date.now = () => Date.now() + ms; try { return await fn(); } finally { B.win.Date.now = reloj; } };
  const lee = (p) => p.win.vaultLoadMessages(gid), quitados = async () => (await lee(B)).filter((m) => m.attQuitado).map((m) => m.msgId.slice(0, 18)).sort().join();
  // G1: dos fotos mías viejas, con pie; el tope quita la más vieja
  const mia = (n, dias) => 'gm' + (ahora - dias * D) + 'mia' + n;
  for (const [n, dias] of [[1, 6], [2, 5]]) await conReloj(-dias * D, () => B.win.vaultAppendMessage(gid, { msgId: mia(n, dias), messageId: mia(n, dias), _own: true, groupId: gid, status: 'delivered', timestamp: ahora - dias * D, content: '[adjunto]', attachmentType: 'image', attachmentPayload: datos, attachmentMeta: { format: 'jpeg', size: 2250, caption: 'pie de la mia ' + n } }));
  await sleep(500);
  T().pon(gid, 100 * 1048576); await T().aplica(gid); r.quita_la_mia = (await quitados()) === mia(1, 6).slice(0, 18);
  T().pon(gid, 0);
  A.win.bleInterface.groups.acceptInvite(gid); await sleep(1500);
  const hist = () => A.win.document.getElementById('nx-grp-hist');
  try { await A.win.bleInterface.openChat(gid); } catch (e) {}
  r.boton = await waitFor(() => !!hist(), 10000); click(A.win, hist());
  const deA = async (n, dias) => (await lee(A)).find((m) => String(m.msgId || m.messageId).indexOf(mia(n, dias)) === 0);
  r.llega_historial = await waitFor(async () => !!(await deA(1, 6)) && !!(await deA(2, 5)), 40000);
  const q1 = await deA(1, 6) || {};
  r.pie_viaja = /pie de la mia 1/.test(String(q1.content)); r.no_dice_grande = !/Archivo grande/.test(String(q1.content)); r.dice = String(q1.content).slice(0, 90);
  // G2: la sincronía trae tres fotos de A de hace 3 días; el grupo no se ha abierto desde entonces
  const suya = (n) => 'gm' + (ahora - 3 * D + n) + 'suya' + n;
  const it = [1, 2, 3].map((n) => ({ i: suya(n), f: idA, ts: ahora - 3 * D + n, c: '[adjunto]', at: 'image', ap: datos, am: { format: 'jpeg', size: 2250 } }));
  it.forEach((o, i) => A.win.bleInterface.sendChatMessage(idB, JSON.stringify({ type: 'nexo_act', act: 'gsy', g: gid, it: [o] }), 'msg' + Date.now() + 'gsy' + i, 0).catch(() => {}));
  const deB = async () => (await lee(B)).filter((m) => /suya/.test(m.msgId));
  r.sincronia = await waitFor(async () => (await deB()).filter((m) => m.attachmentRef).length === 3, 60000);
  B.win.NEXO_notifier.unreadIds.delete(gid); const g = B.win.bleInterface.groups.get(gid); g.unreadCount = 0;
  const vistas = async () => (await deB()).filter((m) => m.attQuitado).length;
  T().pon(gid, 100 * 1048576); await T().aplica(gid); r.nadie_las_vio_hoy = (await vistas()) === 0;
  await conReloj(2 * D, () => T().aplica(gid)); r.nadie_las_vio_dos_dias = (await vistas()) === 0;
  try { await B.win.bleInterface.openChat(gid); } catch (e) {}
  await sleep(5500); await conReloj(2 * D, () => T().aplica(gid)); r.vistas_si = await vistas(); if (r.vistas_si < 1) r.contraprueba = false;
  fin();
})().catch((e) => { r.error = String(e && e.stack).slice(0, 300); fin(); });
