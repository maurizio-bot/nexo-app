// FONDO COMPARTIDO CONFIRMADO DE VERDAD (dueño 08-12 ~20:10): «cuando el otro YA lo tiene aplicado en su teléfono, a mí me tiene que avisar
// que ya está compartido/aplicado, y que sea REAL: lo confirma el teléfono del otro al aplicarlo o al ver que ya lo tiene; nada de suponerlo
// por haberlo mandado». B, al aplicar el fondo que le comparte A (o al ver que ya tenía ese mismo), le contesta con una acción oculta
// («wpok», con la huella del fondo); solo eso hace que A lo diga.
//   F1 A comparte el fondo del chat con B → B lo aplica → a A le sale «B aplicó el fondo que compartiste» y en la hoja del fondo «Compartido ✓».
//   F2 A lo comparte OTRA vez (B ya lo tiene) → «B ya tenía este fondo aplicado» (lo dice B, no se supone).
//   F3 A cambia el fondo: la hoja ya NO dice «Compartido ✓» (el nuevo no está confirmado).
//   F4 con B fuera de alcance, A comparte: ni aviso ni «Compartido ✓» por haberlo mandado; al volver B y aplicarlo, sí.
//   F5 una confirmación con OTRA huella (de un fondo viejo) no cuenta.
// Contraprueba con la build anterior: F1, F2 y F4 fallan (A nunca sabe si B lo aplicó).
// Uso: node fondo3.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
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
  click(p.win, add); await sleep(2000); return !!add;
}
async function openChatWith(p, name) { let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); } click(p.win, row); await sleep(600); return !!row; }
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };

(async () => {
  const PER = 'data:image/jpeg;base64,PERCHATyy==', PER2 = 'data:image/jpeg;base64,PERCHAT2zz==';
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'fondo3', build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); if (!(await addFound(A))) { console.log('FONDO3 ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); } A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(2500);
  r.emparejados = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 30);
  // los avisos de A (toast) desde ahora
  const toastsA = [];
  const mo = new A.win.MutationObserver(() => { const t = A.win.document.getElementById('perm-error-toast'); if (t && t.textContent && toastsA[toastsA.length - 1] !== t.textContent) toastsA.push(t.textContent); });
  mo.observe(A.win.document.body, { childList: true, subtree: true, characterData: true });
  const seFue = () => wait(() => !A.win.document.getElementById('perm-error-toast'), 20); // que se vaya el aviso anterior
  const sheetTxt = async () => {
    A.win.NEXO_WP_LONGPRESS_MS = 40;
    A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:openChat', { detail: { contactId: idB } })); await sleep(80);
    const mc = A.win.document.getElementById('messages-container');
    const old = A.win.document.getElementById('nexo-wp-sheet'); if (old) old.remove();
    mc.dispatchEvent(new A.win.MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 100, clientY: 300 })); await sleep(90);
    mc.dispatchEvent(new A.win.MouseEvent('mouseup', { bubbles: true })); await sleep(60);
    const s = A.win.document.getElementById('nexo-wp-sheet'); const txt = s ? s.textContent : '';
    if (s) s.remove();
    return txt;
  };
  // F1
  A.win.setChatWallpaperFor(idB, PER);
  r.F1_antes_sin_compartido = !/Compartido ✓/.test(await sheetTxt());
  toastsA.length = 0;
  r.F1_comparte = A.win.shareChatWallpaper(idB) === true;
  r.F1_B_lo_aplica = await wait(() => B.win.chatWallpaperFor(idA) === PER, 30);
  r.F1_aviso = await wait(() => toastsA.some((t) => /aplicó el fondo que compartiste/.test(t)), 20);
  r.F1_hoja = /Compartido ✓/.test(await sheetTxt());
  // F2
  toastsA.length = 0;
  A.win.shareChatWallpaper(idB);
  r.F2_ya_tenia = await wait(() => toastsA.some((t) => /ya tenía este fondo aplicado/.test(t)), 20);
  // F3
  A.win.setChatWallpaperFor(idB, PER2);
  r.F3_cambio_sin_compartido = !/Compartido ✓/.test(await sheetTxt());
  // F4: B fuera de alcance
  radio.block(nA, nB); await sleep(4000); await seFue();
  toastsA.length = 0;
  A.win.shareChatWallpaper(idB);
  await sleep(5000);
  r.F4_sin_aviso_supuesto = !toastsA.some((t) => /aplicó el fondo|ya tenía este fondo/.test(t)) && !/Compartido ✓/.test(await sheetTxt());
  radio.unblock(nA, nB);
  r.F4_al_volver = await wait(() => B.win.chatWallpaperFor(idA) === PER2, 90) && await wait(() => toastsA.some((t) => /aplicó el fondo que compartiste/.test(t)), 30);
  r.F4_hoja = /Compartido ✓/.test(await sheetTxt());
  // F5: confirmación con otra huella (de un fondo viejo)
  A.win.setChatWallpaperFor(idB, PER);   // PER ya fue confirmado antes, pero ahora vuelve a ser «nuevo» hasta que B lo diga
  await seFue();
  toastsA.length = 0; const nLog5 = logs.length;
  B.win.bleInterface.sendChatMessage(idA, JSON.stringify({ type: 'nexo_act', act: 'wpok', h: 'zzzzzz' }), 'msg' + Date.now() + 'wpokfalso').catch(() => {});
  await sleep(4000);
  r.F5_otra_huella_no_cuenta = !toastsA.some((t) => /aplicó el fondo|ya tenía este fondo/.test(t)) && logs.slice(nLog5).some((l) => /\[A\].*confirmó un fondo que ya no es el de este chat/.test(l));
  r.errores = logs.filter((l) => /TypeError|undefined is not|No se pudo descifrar/.test(l)).slice(0, 4);
  const ok = r.emparejados && r.F1_antes_sin_compartido && r.F1_comparte && r.F1_B_lo_aplica && r.F1_aviso && r.F1_hoja && r.F2_ya_tenia && r.F3_cambio_sin_compartido &&
    r.F4_sin_aviso_supuesto && r.F4_al_volver && r.F4_hoja && r.F5_otra_huella_no_cuenta && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FONDO3 ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fondo3.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FONDO3 ' + JSON.stringify({ prueba: 'fondo3', resultado: 'FALLO', error: String(e && e.message) })); fs.writeFileSync(path.join(__dirname, 'last_logs_fondo3.txt'), logs.join('\n')); process.exit(1); });
