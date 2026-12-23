// D-22 (dueño 22-12): ADORNOS DE NAVIDAD en la foto de perfil. A, B y C por Bluetooth (jsdom, la app entera).
//  1. Perfil → «+» sobre mi foto → 5 adornos y «Ninguno»; una prueba por adorno: B lo ve sobre la foto de A en su lista.
//  2. La foto no cambia ni se manda otra (ni un «av» más); un solo aviso corto y oculto por cambio: sin mensaje, sin no leído, sin aviso.
//  3. Cerrar sin «Listo» no manda nada. B se reinicia: sigue. «Ninguno»: B deja de verlo.
//  4. Un contacto agregado después también lo ve.
//  5. El 6-1 sigue; el 7-1 se quita solo en los dos teléfonos, sin mandar nada, y el «+» desaparece.
//  6. Lo que llega y no es un adorno conocido no se pinta; uno más viejo que el último no gana.
// Uso: node adornos.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PHOTO = 'data:image/jpeg;base64,' + Buffer.alloc(9000, 7).toString('base64');
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
let hoy = '2026-12-25T12:00:00'; // el día que creen los teléfonos (solo para los adornos): la prueba vale todo el año
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.NEXO_makeAvatar = () => PHOTO; win.NEXO_adornoHoy = hoy; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function addFound(p) {
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = p.win.document.querySelector('#ble-new-device > div button'); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
}
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
const rowPhoto = (p, name) => { const row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); const av = row && row.querySelector('.ble-contact-avatar'); return !!(av && /url\(["']?data:image\/jpeg/.test(av.getAttribute('style') || '')); };

const row = (p, name) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
const adornoDe = (el) => { const l = el ? Array.from(el.querySelectorAll('.nx-adorno')) : []; return l.length === 1 ? l[0].getAttribute('data-ad') : l.length ? 'repetido' : ''; };
const ve = (p, name) => { const w = row(p, name); return w ? adornoDe(w.querySelector('.ble-contact-avatar')) : 'sin fila'; };
const ID = (p, id) => p.win.document.getElementById(id);
const dia = (ps, d) => { hoy = d; ps.forEach((p) => { p.win.NEXO_adornoHoy = d; p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); }); };
async function perfil(p) { if (!ID(p, 'nexo-profile-sheet')) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ui:profile')); await wait(() => ID(p, 'nexo-profile-sheet'), 5); } }
async function poner(p, ad, listo) {
  await perfil(p); click(p.win, ID(p, 'nexo-ad-mas'));
  await wait(() => ID(p, 'nexo-adornos'), 5);
  click(p.win, p.win.document.querySelector('#nexo-adornos [data-adorno="' + ad + '"]'));
  if (listo === false) { const o = ID(p, 'nexo-adornos'); if (o) o.__nexoClose(); } else click(p.win, ID(p, 'nexo-ad-listo'));
  return wait(() => !ID(p, 'nexo-adornos'), 5);
}
const cuenta = (p) => { const n = { av: 0, ad: 0 }, bi = p.win.bleInterface, f = bi.sendChatMessage; bi.sendChatMessage = function(c, w) { const m = /"act":"(av|ad)"/.exec(String(w)); if (m) n[m[1]]++; return f.apply(this, arguments); }; return n; };

(async () => {
  const radio = new Radio(), TODOS = ['gorro', 'reno', 'copos', 'barba_verde', 'barba_blanca'];
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts), nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', opts);
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  let [A, B, C] = await Promise.all([boot('A', nA), boot('B', nB), boot('C', nC)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true ? true : (info === undefined ? v : info); if (v !== true) fallos.push(k); };
  const fin = () => {
    r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5); if (r.errores.length) fallos.push('errores');
    r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; console.log('ADORNOS ' + JSON.stringify(r));
    fs.writeFileSync(path.join(__dirname, 'last_logs_adornos.txt'), logs.join('\n')); process.exit(fallos.length ? 1 : 0);
  };
  A.win.bleInterface.togglePanel(); await addFound(A); A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(2500); await closeChat(A);
  ok('contactos', await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 30));
  await perfil(A); click(A.win, ID(A, 'nexo-av-pick'));
  const inp = Array.from(A.win.document.querySelectorAll('input[type=file]')).find((i) => i.accept === 'image/*');
  Object.defineProperty(inp, 'files', { configurable: true, value: [new A.win.File([Buffer.alloc(100)], 'yo.jpg', { type: 'image/jpeg' })] }); inp.dispatchEvent(new A.win.Event('change'));
  ok('B_ve_la_foto', await wait(() => rowPhoto(B, 'A'), 60));
  ok('hay_mas', !!ID(A, 'nexo-ad-mas'));
  if (!ID(A, 'nexo-ad-mas')) return fin();
  const n = cuenta(A), sinLeer = () => (B.win.bleInterface.unreadSummary() || []).reduce((s, x) => s + x.count, 0), u0 = sinLeer(), av0 = nB.notifLog.length;
  // 1 y 2: uno por uno
  for (const ad of TODOS) {
    await poner(A, ad);
    ok('A_' + ad, adornoDe(ID(A, 'nexo-profile-av')) === ad && adornoDe(ID(A, 'nexo-hdr-av')) === ad);
    ok('B_' + ad, await wait(() => ve(B, 'A') === ad, 40), ve(B, 'A'));
  }
  ok('sigue_la_foto', rowPhoto(B, 'A') && rowPhoto(A, 'B') === false);
  ok('sin_trafico_de_mas', n.av === 0 && n.ad === TODOS.length, JSON.stringify(n));
  await poner(A, 'gorro', false);
  ok('cancelar_no_cambia', adornoDe(ID(A, 'nexo-profile-av')) === 'barba_blanca');
  await poner(A, 'barba_blanca'); // el mismo: nada que mandar
  ok('igual_no_manda', n.ad === TODOS.length, n.ad);
  ok('sin_mensaje', !(await B.win.vaultLoadMessages(idA)).some((m) => /nexo_act/.test(m.content || '') && !m.hidden));
  ok('sin_no_leido', sinLeer() === u0); ok('sin_aviso', nB.notifLog.length === av0, JSON.stringify(nB.notifLog.slice(av0)).slice(0, 200));
  ok('A_borra_copia', await wait(async () => !(await A.win.vaultLoadMessages(idB)).some((m) => /"act":"ad"/.test(m.content || '')), 30));
  // 6: por la entrada de siempre de las acciones del chat, desde A
  const manda = (o) => A.win.bleInterface.sendChatMessage(idB, JSON.stringify(Object.assign({ type: 'nexo_act', act: 'ad' }, o)), 'msgprueba' + Math.random().toString(36).slice(2), A.win.bleInterface.getNextSeq());
  await manda({ a: 'gorro', t: 1766600000000 }); await manda({ a: '<img src=x>', t: Date.now() });
  await openChatWith(A, 'B'); sendText(A, 'marca'); await closeChat(A);
  await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'marca'), 30);
  ok('viejo_y_raro_no', ve(B, 'A') === 'barba_blanca', ve(B, 'A'));
  // 3: B se reinicia
  B.win.close(); nB.destroyActivity(); await sleep(1500); nB.load(); B = await boot('B', nB);
  ok('tras_reiniciar', await wait(() => ve(B, 'A') === 'barba_blanca', 30), ve(B, 'A'));
  // 4: C, contacto nuevo
  { const c = ID(A, 'nexo-profile-close'); if (c) click(A.win, c); }
  A.win.bleInterface.togglePanel(); await addFound(A); A.win.bleInterface.togglePanel();
  await openChatWith(A, 'C'); sendText(A, 'hola C'); await sleep(1000); await closeChat(A);
  ok('C_lo_ve', await wait(() => ve(C, 'A') === 'barba_blanca', 60), ve(C, 'A'));
  // 3: «Ninguno» y otra vez uno
  await poner(A, ''); ok('B_ninguno', await wait(() => ve(B, 'A') === '' && rowPhoto(B, 'A'), 40), ve(B, 'A'));
  await poner(A, 'reno'); ok('B_reno_otra_vez', await wait(() => ve(B, 'A') === 'reno', 40), ve(B, 'A'));
  // 5: se quita solo
  const n5 = n.ad; dia([A, B, C], '2027-01-06T23:59:00');
  await sleep(500); ok('seis_enero_sigue', ve(B, 'A') === 'reno' && adornoDe(ID(A, 'nexo-hdr-av')) === 'reno');
  dia([A, B, C], '2027-01-07T00:00:00');
  ok('siete_enero_fuera', await wait(() => ve(B, 'A') === '' && adornoDe(ID(A, 'nexo-hdr-av')) === '' && rowPhoto(B, 'A'), 10), ve(B, 'A'));
  click(A.win, ID(A, 'nexo-profile-close')); await perfil(A);
  ok('sin_mas_fuera_de_fecha', !ID(A, 'nexo-ad-mas') && adornoDe(ID(A, 'nexo-profile-av')) === '');
  dia([A, B], '2027-12-24T10:00:00'); await sleep(500);
  ok('otro_anio_no_vuelve_solo', ve(B, 'A') === '' && adornoDe(ID(A, 'nexo-hdr-av')) === '' && n.ad === n5, n.ad + '/' + n5);
  fin();
})().catch((e) => { console.log('ADORNOS ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); fs.writeFileSync(path.join(__dirname, 'last_logs_adornos.txt'), logs.join('\n')); process.exit(1); });
