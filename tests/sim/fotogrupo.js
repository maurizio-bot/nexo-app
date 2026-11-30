// 30-11 (dueño 29-11: «foto de GRUPO en grande: SÍ, igual que la de perfil»): la foto del grupo viajaba solo chica (≤ 60 KB, en el estado
// firmado) y al tocarla se veía esa misma, estirada. Ahora quien la pone guarda también la GRANDE; quien la toca la pide a los miembros
// cercanos («gavg») y le llega como archivo oculto («gavbig»). A crea un grupo con B (contactos, Bluetooth) y le pone foto:
//  F1  B ve la foto chica del grupo y la grande NO viaja sola;
//  F2  B abre la foto del grupo: sale la chica al momento y cambia a la GRANDE (idéntica a la de A);
//  F3  nada aparece como mensaje ni «no leído» (ni en el grupo ni en el chat de A);
//  F4  B la vuelve a abrir: la grande guardada, sin pedirla otra vez;
//  F5  un archivo «gavbig» de alguien que NO es miembro, o de una foto que ya no es la vigente, se descarta.
// Contraprueba (build anterior): F2 falla (el visor se queda con la chica).
// Uso: node fotogrupo.js <dir_build>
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
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.NEXO_makeAvatar = () => PHOTO; },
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
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'fotogrupo', build: path.basename(buildDir) };
  A.win.bleInterface.togglePanel(); await addFound(A); A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola'); await sleep(2500); await closeChat(A);
  r.contactos = await wait(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola'), 30);
  const gid = A.win.bleInterface.groups.create('Familia', [idB]).id;
  await sleep(2000); // (el grupo llega a B con la foto: F1 lo comprueba)
  const pedidos = () => logs.filter((l) => /\[A\].*Mando a .* la foto del grupo .* en grande/.test(l)).length;
  const unread = (p) => (p.win.bleInterface.unreadSummary() || []).reduce((s, x) => s + x.count, 0);
  const u0 = unread(B);
  // F1: A pone la foto del grupo
  A.win.NEXO_makeAvatarBig = () => BIG(7);
  await A.win.bleInterface.groups.setPhoto(gid, SMALL(7));
  r.B_ve_la_chica = await wait(() => B.win.bleInterface.groups.photoOf(gid) === SMALL(7), 60);
  await sleep(2500);
  r.F1 = r.B_ve_la_chica && pedidos() === 0;
  // F2: B abre la foto del grupo (visor de la cabecera del chat del grupo)
  B.win.NEXO_openGroupChat(gid); await sleep(800);
  const abrir = async () => { const v = B.win.document.getElementById('nexo-photo-view'); if (v) v.remove(); click(B.win, B.win.document.getElementById('chat-contact-avatar')); await sleep(300); };
  const pv = () => B.win.document.querySelector('#nexo-photo-view .nx-photo-img');
  await abrir();
  r.abre_con_chica = !!pv() && pv().getAttribute('src') === SMALL(7);
  r.cambia_a_grande = await wait(() => !!pv() && pv().getAttribute('src') === BIG(7), 60);
  r.F2 = r.abre_con_chica && r.cambia_a_grande && pedidos() === 1;
  // F3
  await sleep(1500);
  const visible = async (p, id) => (await p.win.vaultLoadMessages(id)).filter((m) => /gavg|gavbig|gav:/.test(JSON.stringify(m))).length;
  r.sin_mensaje = [await visible(B, gid), await visible(B, idA), await visible(A, idB)];
  r.F3 = r.sin_mensaje.every((x) => x === 0) && unread(B) === u0;
  // F4
  await abrir(); await sleep(600);
  r.F4 = !!pv() && pv().getAttribute('src') === BIG(7) && pedidos() === 1;
  // F5: «gavbig» de un NO miembro, o de una foto vieja: descartado
  const ph = B.win.bleInterface.groups.state(gid).ph;
  if (typeof B.win.NEXO_groupPhotoBigIn !== 'function') B.win.NEXO_groupPhotoBigIn = () => null; // (build anterior)
  if (typeof B.win.NEXO_groupPhotoBig !== 'function') B.win.NEXO_groupPhotoBig = async () => null;
  const b64 = Buffer.alloc(150000, 3).toString('base64');
  const otro = B.win.NEXO_groupPhotoBigIn('nx0zzzzzzz', { name: 'gav:' + gid + ':' + ph, mime: 'image/jpeg' }, b64);
  const viejo = B.win.NEXO_groupPhotoBigIn(idA, { name: 'gav:' + gid + ':p' + '0'.repeat(32), mime: 'image/jpeg' }, b64);
  r.F5 = otro === false && viejo === false && (await B.win.NEXO_groupPhotoBig(gid)) === BIG(7);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.contactos && ['F1', 'F2', 'F3', 'F4', 'F5'].every((k) => r[k] === true) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FOTOGRUPO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_fotogrupo.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); console.log('FOTOGRUPO {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); fs.writeFileSync(path.join(__dirname, 'last_logs_fotogrupo.txt'), logs.join('\n')); process.exit(1); });
