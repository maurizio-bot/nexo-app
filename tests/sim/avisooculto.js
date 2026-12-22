// F-72 (F-35, matriz de avisos): con «Ocultar el texto en los avisos» del chat, o con el bloqueo de la app, el aviso que pone el NATIVO (app
// congelada o cerrada) decía «Foto» o «Nota de voz»: el nativo no conocía ese ajuste. A y B por Bluetooth; A manda notas de voz de verdad:
//  O1  sin ocultar nada, congelada: el aviso dice «Nota de voz» (como siempre);
//  O2  «Ocultar el texto» tocado en el menú ⋮ del contacto, app congelada: el aviso sale, genérico (sin tipo de adjunto);
//  O3  igual con la app cerrada;
//  O4  «Mostrar el texto» otra vez + bloqueo de la app activado en Perfil → Seguridad: genérico; al quitarlo, vuelve «Nota de voz».
// El gemelo solo oculta si el Kotlin lo hace (lo lee de PluginBackground.kt). Uso: node avisooculto.js <dir_build>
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

(async () => {
  const r = { prueba: 'avisooculto', build: path.basename(buildDir) };
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base));
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA); let B = await boot('B', nB);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); const okB = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!okB) { console.log('AVISOOCULTO ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'no empareja' }))); fs.writeFileSync(path.join(__dirname, 'last_logs_avisooculto.txt'), logs.join('\n')); process.exit(1); }
  await openChat(A, idB); typeSend(A, 'hola B');
  r.emparejados_s = await waitFor(() => has(B, idA, 'hola B'), 30000);
  await closeChat(A);
  await sleep(1500);
  const nameOfA = ((B.win.vaultLoadContacts() || []).find((c) => String(c.nexoId || '').toLowerCase() === idA) || {}).name || '';
  const voz = Buffer.alloc(6000, 7).toString('base64');
  // A manda una nota de voz con B dormida; el texto del aviso que puso el NATIVO (null = no hubo aviso)
  async function avisoDeVoz() {
    const n0 = nB.notifLog.length;
    await openChat(A, idB);
    A.win.NEXO_sendAttachment('audio', voz, { mime: 'audio/webm', duration: 2 });
    await waitFor(() => msgNotifs(nB, idA, n0).length > 0, 40000);
    await closeChat(A);
    const x = msgNotifs(nB, idA, n0)[0];
    return x ? String(x.text || '') : null;
  }
  async function congelada() {
    setVisible(B, false); nB.setFrozen(true);
    const t = await avisoDeVoz();
    nB.setFrozen(false); setVisible(B, true); await sleep(2500);
    return t;
  }
  async function menu(accion) { // tocar la foto del contacto en la lista → la opción
    B.win.bleInterface.renderContactsList(); await sleep(300);
    const row = Array.from(B.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === nameOfA);
    click(B.win, row && row.querySelector('.ble-contact-avatar')); await sleep(300);
    const b = $(B, '.ble-contact-menu [data-action="' + accion + '"]'); click(B.win, b); await sleep(500);
    return !!b;
  }
  const openProfile = async (p) => { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ui:profile')); await sleep(300); const g = $(p, '#nexo-open-settings'); if (g) click(p.win, g); await sleep(300); };
  async function bloqueo(on) { // Perfil → Seguridad → «Bloqueo» (pide la huella; el simulador la da)
    if (!$(B, '#nexo-sec-lock')) { await openProfile(B); await waitFor(() => !!$(B, '#nexo-sec-lock'), 5000); }
    const c = $(B, '#nexo-sec-lock'); if (!c) return false;
    c.checked = on; c.dispatchEvent(new B.win.Event('change')); await waitFor(() => !c.disabled, 5000); await sleep(300);
    return c.checked === on && !!JSON.parse(nB.files.get('nexo_security.json') || '{}').lock === on;
  }
  const VOZ = /Nota de voz/;
  r.O1 = await congelada();
  r.O2_menu = await menu('hidetext');
  r.O2 = await congelada();
  B.win.close(); nB.destroyActivity(); await sleep(1500);
  r.O3 = await avisoDeVoz();
  vis.B = 'visible'; nB.setAppActive(true); nB.load(); B = await boot('B', nB);
  await openChat(A, idB); typeSend(A, 'otra vez'); r.O4_enlace_s = await waitFor(() => has(B, idA, 'otra vez'), 30000); await closeChat(A); // el enlace ya volvió
  // y la nota de voz de O3 (a medias con la app cerrada) ya entró: van de una en una, y con B congelada otra vez taparía a la de O4
  const voces = async () => (await msgsOf(B, idA)).filter((m) => m.attachmentType === 'audio').length;
  r.O4_voz_de_O3_s = await waitFor(async () => (await voces()) >= 3, 60000);
  r.O4_menu = await menu('hidetext');
  r.O4_bloqueo = await bloqueo(true);
  r.O4 = await congelada();
  r.O4_quitado = await bloqueo(false);
  r.O4_despues = await congelada();
  r.O1_ok = VOZ.test(r.O1 || ''); r.O2_ok = r.O2_menu && r.O2 !== null && !VOZ.test(r.O2); r.O3_ok = r.O3 !== null && !VOZ.test(r.O3);
  r.O4_ok = r.O4_menu && r.O4_bloqueo && r.O4 !== null && !VOZ.test(r.O4) && r.O4_quitado && VOZ.test(r.O4_despues || '');
  const ok = r.O1_ok && r.O2_ok && r.O3_ok && r.O4_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('AVISOOCULTO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_avisooculto.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('AVISOOCULTO ' + JSON.stringify({ prueba: 'avisooculto', resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
