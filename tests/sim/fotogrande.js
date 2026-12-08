// 29-11 (dueño 28-11 23:35: «quiero que la suba y la pueda subir de buena calidad… y al pulsarla verla a pantalla completa, sin distorsionar
// y de buena calidad, cosa que en este momento no está pasando»). La foto de perfil viajaba solo a 384 px (≤ 45 KB) y al tocarla se veía
// esa misma, estirada. Ahora el recorte sale también en GRANDE (hasta 1080 px), que el contacto pide al tocar la foto y llega como
// archivo oculto por el camino que haya. A y B por Bluetooth, contactos.
//  G1  A pone su foto: B ve la chica en la lista (como siempre) y la grande NO viaja sola (nada pesado sin pedirlo);
//  G2  B toca la foto de A en la lista: el visor abre con la chica al momento y cambia a la GRANDE (idéntica a la de A) al llegar;
//  G3  no aparece como mensaje ni adjunto del chat, ni como «no leído», en ninguno de los dos;
//  G4  B vuelve a tocar: sale la grande guardada sin volver a pedirla (ni un archivo más);
//  G5  el visor del chat (cabecera) también enseña la grande;
//  G6  A cambia su foto: la grande vieja ya no se usa (B pide la nueva y la recibe);
//  G7  cuentas del recorte: una foto más chica que 1080 px no se agranda; una grande sale a 1080.
// Contraprueba (build anterior): G2 falla (el visor se queda con la chica).
// El simulador no tiene canvas: la chica la da window.NEXO_makeAvatar y la grande window.NEXO_makeAvatarBig.
// Uso: node fotogrande.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.NEXO_makeAvatar = () => PHOTO; try { win.localStorage.setItem('nexo_welcome_done', '1'); } catch (e) {} }, // 05-12: sin pantalla del nombre al arrancar, la guía larga ya no queda detrás de ella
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

const BIG = (n) => 'data:image/jpeg;base64,' + Buffer.alloc(150000, n).toString('base64');
const SMALL = (n) => 'data:image/jpeg;base64,' + Buffer.alloc(9000, n).toString('base64');
const rowOf = (p, name) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name);
const fsImg = (p) => p.win.document.querySelector('#fullscreen-media-overlay img');
const closeFs = (p) => { if (typeof p.win.__nexoCloseMedia === 'function') p.win.__nexoCloseMedia(); };
const filesTo = (n, re) => n.calls.filter((c) => re.test(JSON.stringify(c.args || {}))).length;
async function setPhoto(A, n) {
  A.win.NEXO_makeAvatar = () => SMALL(n); A.win.NEXO_makeAvatarBig = () => BIG(n);
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ui:profile')); await sleep(400);
  click(A.win, A.win.document.getElementById('nexo-av-pick')); await sleep(200);
  const inp = Array.from(A.win.document.querySelectorAll('input[type=file]')).find((i) => i.accept === 'image/*');
  if (inp) { Object.defineProperty(inp, 'files', { configurable: true, value: [new A.win.File([Buffer.alloc(100)], 'yo.jpg', { type: 'image/jpeg' })] }); inp.dispatchEvent(new A.win.Event('change')); }
  await sleep(500);
  { const c = A.win.document.getElementById('nexo-profile-close'); if (c) click(A.win, c); }
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); await addFound(A); A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(2500); await closeChat(A);
  r.contactos = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 30);
  const grandeEnB = () => logs.filter((l) => /\[B\].*Foto en grande de .* recibida/.test(l)).length;
  const mandadas = () => logs.filter((l) => /\[A\].*Mando mi foto en grande/.test(l)).length;
  const unread = (p) => (p.win.bleInterface.unreadSummary() || []).reduce((s, x) => s + x.count, 0);
  const u0 = unread(B), ua0 = unread(A);

  // G1
  await setPhoto(A, 7);
  r.B_ve_la_chica = await wait(() => rowPhoto(B, 'A'), 60);
  await sleep(2500);
  r.G1 = r.B_ve_la_chica && mandadas() === 0 && grandeEnB() === 0;

  // G2
  click(B.win, rowOf(B, 'A').querySelector('.ble-contact-avatar')); await sleep(200); click(B.win, B.win.document.querySelector('.ble-contact-menu [data-action="photo"]')); await sleep(300); // dueño 08-12: la foto abre el menú → «Ver foto»
  r.visor_abre_con_chica = !!fsImg(B) && fsImg(B).getAttribute('src') === SMALL(7);
  r.visor_cambia_a_grande = await wait(() => !!fsImg(B) && fsImg(B).getAttribute('src') === BIG(7), 60);
  r.G2 = r.visor_abre_con_chica && r.visor_cambia_a_grande && mandadas() === 1;
  if (process.env.CONTRA) { console.log('FOTOGRANDE_CONTRA ' + JSON.stringify({ visor_cambia_a_grande: r.visor_cambia_a_grande, G2: r.G2 })); process.exit(r.G2 ? 1 : 0); }
  closeFs(B);

  // G3
  await sleep(1500);
  const visible = async (p, id) => (await p.win.vaultLoadMessages(id)).filter((m) => /nexo_act|data:image|avbig|av:/.test(JSON.stringify(m))).length;
  r.sin_mensaje = [await visible(B, idA), await visible(A, idB)];
  r.burbujas_B = (await B.win.vaultLoadMessages(idA)).length;
  r.G3 = r.sin_mensaje[0] === 0 && unread(B) === u0 && unread(A) === ua0 && r.burbujas_B === 1 && !nB.notifLog.some((n) => /data:image|nexo_act|av:/.test(n.text || ''));

  // G4
  click(B.win, rowOf(B, 'A').querySelector('.ble-contact-avatar')); await sleep(200); click(B.win, B.win.document.querySelector('.ble-contact-menu [data-action="photo"]')); await sleep(600); // dueño 08-12: la foto abre el menú → «Ver foto»
  r.G4 = !!fsImg(B) && fsImg(B).getAttribute('src') === BIG(7) && mandadas() === 1;
  closeFs(B);

  // G5
  await openChatWith(B, 'A');
  click(B.win, B.win.document.getElementById('chat-contact-avatar')); await sleep(600);
  const pv = B.win.document.querySelector('#nexo-photo-view .nx-photo-img');
  r.G5 = !!pv && pv.getAttribute('src') === BIG(7);
  { const v = B.win.document.getElementById('nexo-photo-view'); if (v) v.remove(); }
  await closeChat(B);

  // G6
  await setPhoto(A, 9);
  r.B_ve_la_nueva = await wait(() => (B.win.NEXO_avatarOf(idA) || '') === SMALL(9), 60);
  await sleep(21000); // el freno de A entre dos envíos de la grande al mismo contacto (20 s)
  click(B.win, rowOf(B, 'A').querySelector('.ble-contact-avatar')); await sleep(200); click(B.win, B.win.document.querySelector('.ble-contact-menu [data-action="photo"]')); await sleep(300); // dueño 08-12: la foto abre el menú → «Ver foto»
  r.abre_con_la_nueva_chica = !!fsImg(B) && fsImg(B).getAttribute('src') === SMALL(9);
  r.llega_la_nueva_grande = await wait(() => !!fsImg(B) && fsImg(B).getAttribute('src') === BIG(9), 60);
  r.G6 = r.B_ve_la_nueva && r.abre_con_la_nueva_chica && r.llega_la_nueva_grande && mandadas() === 2;
  closeFs(B);

  // G7
  const { importSrc } = require('./srcmod');
  const C = await importSrc('ui/avatar_crop.js');
  const m1 = C.cropMath(4000, 3000, 300, 0, 0, 0), m2 = C.cropMath(800, 600, 300, 0, 0, 0);
  r.tamanos = [C.bigSizeFor(m1, 300), C.bigSizeFor(m2, 300), C.BIG_SIZE, C.OUT_SIZE];
  r.G7 = r.tamanos[0] === 1080 && r.tamanos[1] === 600;

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.contactos && ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'].every((k) => r[k] === true) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FOTOGRANDE ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fotogrande.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); console.log('FOTOGRANDE {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); fs.writeFileSync(path.join(__dirname, 'last_logs_fotogrande.txt'), logs.join('\n')); process.exit(1); });
