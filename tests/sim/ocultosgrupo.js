// D-11, parte 2: la llamada de un GRUPO oculto tampoco suena. B tiene oculto el grupo «Familia» (no a A); A llama desde ese grupo con B detrás,
// congelado, cerrado y a la vista: ni timbre, ni pantalla, ni aviso. La invitación dice de qué grupo es (cifrado) y su id lleva una marca que solo
// entiende quien tiene la clave de la pareja. El id sigue con la forma de siempre (gcs + 12), que es lo que miran las versiones anteriores.
// Al revés, en ocultosengrupo.js (dueño 26-12): con A oculto y el grupo a la vista, la llamada de ese grupo SÍ suena y avisa, con el nombre del grupo y nunca el de A; la
// que hace A fuera de un grupo sigue callada.
// Antes de ocultarlo, lo mismo SÍ suena; y con otro grupo de A a la vista, también. Dos teléfonos, app real en jsdom. Uso: node ocultosgrupo.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let RELAYS = [];
const PERSONA = process.env.NEXO_OC_PERSONA === '1', NOMBRE = PERSONA ? 'OCULTOSENGRUPO' : 'OCULTOSGRUPO'; // la pone ocultosengrupo.js
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const vis = {};
async function boot(name, native) {
  native.listeners = new Map();
  vis[name] = 'visible';
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.confirm = () => true;
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] });
      Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => vis[name] === 'hidden' });
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
function setVisible(p, on) { vis[p.name] = on ? 'visible' : 'hidden'; p.native.setAppActive(on); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) { let row; for (let i = 0; i < 100 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); } click(p.win, row); await sleep(600); return !!row; }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return +((Date.now() - t0) / 1000).toFixed(1); } catch (e) {} await sleep(200); } return null; }

(async () => {
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), r = {}, fallos = [];
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const di = (k, v) => { r[k] = v; if (!v) fallos.push(k); };
  A.win.bleInterface.togglePanel(); di('empareja', await addFound(A, 'B')); A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B'); await waitFor(() => B.win.vaultLoadMessages(idA).then((l) => l.some((m) => m.content === 'hola B')), 30000);
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(() => A.win.vaultLoadMessages(idB).then((l) => l.some((m) => m.content === 'hola A')), 30000);
  await closeChat(B); await closeChat(A);
  const grupo = async (n) => { const g = A.win.bleInterface.groups.create(n, [idB]).id; A.win.NEXO_openGroupChat(g); await sleep(600); sendText(A, 'hola ' + n); await waitFor(() => B.win.bleInterface.groups.get(g), 30000); return g.toLowerCase(); };
  const oculto = await grupo('Familia'), otro = await grupo('Trabajo'); di('grupos', !!(B.win.bleInterface.groups.get(oculto) && B.win.bleInterface.groups.get(otro)));
  const ids = []; const g0 = A.win.bleInterface.gcall, s0 = A.win.bleInterface.sendChatMessage.bind(A.win.bleInterface);
  A.win.bleInterface.sendChatMessage = (nx, txt, mid) => { if (/"op":"invite"/.test(String(txt))) ids.push(mid); return s0(nx, txt, mid); };
  const listo = () => waitFor(() => !g0.gc && A.win.bleInterface.linkOf(idB), 60000);
  const enPantalla = () => !!(B.win && (B.win.document.getElementById('nexo-gcall-screen') || (B.win.bleInterface.gcall && B.win.bleInterface.gcall.gc)));
  // Con B congelada, la llamada ANTERIOR (de un grupo a la vista) puede seguir en su pantalla si no le llegó el «colgué»: no cuenta como que suena la nueva
  const cual = () => { const g = B.win && B.win.bleInterface.gcall && B.win.bleInterface.gcall.gc; return g ? String(g.gid) : ''; };
  // A llama desde ese grupo: ¿sonó en B? [callado]: se espera el plazo entero (el aviso de respaldo tarda 4 s)
  const llama = async (gid, callado) => {
    await listo(); const t0 = Date.now(), antes = cual(); g0.start([idB], false, gid).catch(() => {});
    const sono = () => (enPantalla() && cual() !== antes) || !!nB.ringingCall || nB.notifLog.some((n) => n.t >= t0 && n.chatId !== 'nexo_fenix');
    const s = (await waitFor(sono, callado ? 9000 : 30000)) !== null;
    g0.hangup(); await listo(); await waitFor(() => !enPantalla(), 20000); nB.ringingCall = null; return s;
  };
  const oculta = async (con, ids = [oculto]) => {
    if (B.win) { B.win.close(); nB.destroyActivity(); await sleep(600); }
    if (con) nB.files.set('nexo_ocultos.json', JSON.stringify({ v: 1, s: 'ab'.repeat(16), g: [{ h: 'cd'.repeat(32), ids, vib: false }] }));
    nB.load(); nB.setAppActive(true); vis.B = 'visible'; B = await boot('B', nB); await listo();
  };
  const congela = () => { setVisible(B, false); B.win.bleInterface._stopConnectionSupervisor(); nB.setFrozen(true); };
  if (!PERSONA) {
  // Control: sin ocultar
  di('control_a_la_vista_suena', await llama(oculto)); congela(); di('control_congelada_suena', await llama(oculto)); nB.setFrozen(false);
  await oculta(true);
  di('a_la_vista_calla', !(await llama(oculto, true)));
  setVisible(B, false); di('detras_calla', !(await llama(oculto, true)));
  congela(); di('congelada_otro_grupo_suena', await llama(otro));
  di('congelada_calla', !(await llama(oculto, true))); nB.setFrozen(false);
  B.win.close(); nB.destroyActivity(); B.win = null; await sleep(800);
  di('cerrada_calla', !(await llama(oculto, true)));
  } else {
  // A oculto, los grupos a la vista
  await oculta(true, [idA]);
  const otraVez = async (k, gid, nombre) => { // [nombre]: el que tiene que decir el aviso del teléfono (null = la app a la vista, sin aviso)
    const n0 = nB.notifLog.length, s = await llama(gid, !gid); di(k, gid ? s : !s);
    const av = nB.notifLog.slice(n0).filter((n) => n.chatId !== 'nexo_fenix'); if (nombre && s) { r[k + '_dice'] = [...new Set(av.map((n) => n.name))].join('|'); di(k + '_nombre', av.length > 0 && av.every((n) => n.name === nombre)); }
  };
  await otraVez('persona_a_la_vista_suena', otro, null);
  await otraVez('persona_sin_grupo_calla', '', null);
  setVisible(B, false); await otraVez('persona_detras_suena', otro, 'Trabajo');
  congela(); await otraVez('persona_congelada_suena', otro, 'Trabajo'); await otraVez('persona_congelada_sin_grupo_calla', '', null); nB.setFrozen(false);
  B.win.close(); nB.destroyActivity(); B.win = null; await sleep(800);
  await otraVez('persona_cerrada_suena', otro, 'Trabajo');
  // sin atender (se acaba el timbre): la perdida es del grupo y tocarla abre el grupo
  nB.callRingMs = 1500; const nP = nB.notifLog.length; g0.start([idB], false, otro).catch(() => {});
  await waitFor(() => nB.notifLog.slice(nP).some((n) => n.missedCall), 20000); g0.hangup(); const per = nB.notifLog.slice(nP).filter((n) => n.missedCall);
  r.perdida = per.map((n) => n.name + '|' + (n.chatId === otro ? 'grupo' : n.chatId === idA ? 'A' : '?')); di('persona_perdida_del_grupo', per.length === 1 && per[0].name === 'Trabajo' && per[0].chatId === otro);
  }
  di('id_de_siempre', ids.length >= (PERSONA ? 6 : 7) && ids.every((x) => /^gcs[0-9a-f]{12}$/.test(x)) && new Set(ids).size === ids.length);
  r.ids = ids.length; r.fallos = fallos; r.ok = !fallos.length;
  console.log(NOMBRE + ' ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_' + NOMBRE.toLowerCase() + '.txt'), logs.concat(JSON.stringify(r)).join('\n')); process.exit(r.ok ? 0 : 1);
})().catch((e) => { console.log(NOMBRE + ' ' + JSON.stringify({ ok: false, error: String(e && e.stack || e).slice(0, 400) })); fs.writeFileSync(path.join(__dirname, 'last_logs_' + NOMBRE.toLowerCase() + '.txt'), logs.join('\n')); process.exit(1); });
