// D-10 (dueño 17-11 y 22-12): «escribiendo…», «en línea» y «última vez» debajo del nombre, recíproco y con interruptor en Ajustes. Dos
// teléfonos emparejados por Bluetooth (jsdom), con el chat del otro abierto y su caja de texto de verdad.
//  1 los dos ven «en línea» · 2 A escribe: B lo ve en ≤ 3 s; al llegar el mensaje se quita · 3 A sale de la app: B ve «última vez»
//  4 B lo apaga en Ajustes: A deja de ver lo de B, B no ve lo de A, y A escribiendo no le manda nada · 5 al encenderlo, vuelve
//  2b recién enviado, sigue escribiendo: B lo vuelve a ver en ≤ 3 s · 4b con B apagado, B contesta una sola vez a quien pregunta y A no le
//  manda más (ni al salir ni al volver) · 8 si el reloj de A se atrasa 50 s, B lo vuelve a ver · 9 lo que llega desordenado no cuenta ·
//  10 el kx que va por un puente también dice que lo entiende · 11 al eliminar el contacto se olvida su última vez
//  6 va sellado y no como mensaje: nada de esto se guarda en el chat ni cuenta como no leído · 7 un aviso atrasado no dice «escribiendo» ni «en línea»
// Contraprueba (NEXOCHAT): FALLO (no hay nada debajo del nombre).
// Uso: node presenciaviva.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const DIA = 86400000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChat(p) { click(p.win, p.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(500); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); await sleep(250); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(150); } return false; }


(async () => {
  const radio = new Radio();
  const now = Date.now();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  nA.files.set('nexo_display_name.json', JSON.stringify({ name: 'Ana', locked: true }));
  nB.files.set('nexo_display_name.json', JSON.stringify({ name: 'Beto', locked: true }));
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const r = { build: path.basename(buildDir) };

  // Emparejar por Bluetooth (como en cobro.js)
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) { console.log('VIVA ' + JSON.stringify({ resultado: 'FAIL', error: 'no empareja' })); process.exit(0); }
  click(A.win, add); await sleep(2500);
  A.win.bleInterface.togglePanel();
  const idA = A.win.bleInterface.localNexoId.toLowerCase();
  


  const D = A.win.document, idB = B.win.bleInterface.localNexoId.toLowerCase();
  const enB = () => (B.win.vaultLoadContacts() || []).find((c) => String(c.nexoId).toLowerCase() === idA) || {};
  // el alta por cercanía pide aceptar en B
  await waitFor(() => { const b = B.win.document.querySelector('.nx-req-ok, [data-act="acc"], .req-ok'); if (b) click(B.win, b); return !!enB().name; }, 20000);

  // «escribiendo…» es el pulpito que teclea junto al nombre (dueño 24-12): su etiqueta lo dice; debajo del nombre sigue lo demás
  const pulpo = (p) => { const e = p.win.document.getElementById('nx-pulpito'); return e && e.classList.contains('on') && e.getAttribute('aria-hidden') !== 'true' ? e.getAttribute('aria-label') : ''; };
  const sub = (p) => pulpo(p) || (p.win.document.getElementById('chat-contact-subtitle') || {}).textContent || '';
  const abre = (p, id) => p.win.bleInterface.openChat(id);
  const escribe = (p, t) => { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); };
  const vista = (p, v) => { Object.defineProperty(p.win.document, 'visibilityState', { configurable: true, get: () => v }); p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); };
  // ---- 1
  await abre(A, idB); await abre(B, idA);
  r.los_dos_en_linea = await waitFor(() => sub(A) === 'en línea' && sub(B) === 'en línea', 20000);
  if (!r.los_dos_en_linea) { r.sub = [sub(A), sub(B)]; }
  // ---- 2
  const t0 = Date.now(); escribe(A, 'ho');
  r.B_ve_escribiendo = await waitFor(() => sub(B) === 'escribiendo…', 3000); r.ms = Date.now() - t0;
  r.A_no_lo_ve_de_si = sub(A) !== 'escribiendo…';
  await sendText(A, 'hola');
  r.se_quita_al_llegar = await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => /hola/.test(m.content || '')) && sub(B) === 'en línea', 10000);
  // ---- 2b
  escribe(A, 'y otra');
  r.sigue_escribiendo = await waitFor(() => sub(B) === 'escribiendo…', 3000);
  // ---- 2c (F-204, dueño 26-12: «si dejo de escribir sigue ahí tecleando»)
  r.para_y_se_quita = await waitFor(() => sub(B) === 'en línea', 7000);
  let zz = 'y otra', fijo = true; escribe(A, zz += 'a'); r.vuelve_a_teclear = await waitFor(() => sub(B) === 'escribiendo…', 3000);
  for (let i = 0; i < 6; i++) { await sleep(1500); escribe(A, zz += 'a'); if (sub(B) !== 'escribiendo…') fijo = false; } r.tecleando_no_parpadea = fijo;
  escribe(A, ''); r.borra_todo_y_se_quita = await waitFor(() => sub(B) === 'en línea', 4000);
  escribe(A, 'x'); await waitFor(() => sub(B) === 'escribiendo…', 3000); A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); r.sale_del_chat_y_se_quita = await waitFor(() => sub(B) === 'en línea', 3000);
  escribe(A, ''); B.win.NEXO_vivaLlega(idA, { v: 0 }, Date.now()); B.win.NEXO_vivaLlega(idA, { v: 1 }, Date.now());
  // ---- 9: A escribió y salió; el «salió» llega antes
  B.win.NEXO_vivaLlega(idA, { v: 0 }, Date.now()); B.win.NEXO_vivaLlega(idA, { e: 1 }, Date.now() - 2000);
  r.desordenado_no = /^última vez/.test(sub(B));
  B.win.NEXO_vivaLlega(idA, { v: 1 }, Date.now());
  // ---- 10
  { const b = A.win.bleInterface, sel = b._sealObj, rel = b.relay; let kx = null;
    b._sealObj = (nx, o) => { kx = o; return Promise.resolve(o); }; b.relay = { sendRouted() {} }; b._kxSentAt = {};
    b._sendKxRouted(idB, false); await waitFor(() => kx, 3000); b._sealObj = sel; b.relay = rel;
    r.kx_puente_lo_dice = !!kx && kx.pv === 1; }
  // ---- 6
  const deChat = async (p, id) => (await p.win.vaultLoadMessages(id)).filter((m) => /"pv"/.test(m.content || '')).length;
  r.no_se_guarda = (await deChat(A, idB)) === 0 && (await deChat(B, idA)) === 0;
  // sin el sello de A (alguien cerca que dice ser él) no cuenta
  await B.win.bleInterface._prePayload({ deviceId: 'AA:AA:AA:AA:AA:01', content: JSON.stringify({ v: 1, type: 'pv', from: idA, c: 'C1:x' }) }); await sleep(200);
  r.sin_sello_no = sub(B) === 'en línea';
  // ---- 3
  vista(A, 'hidden');
  r.B_ve_ultima_vez = await waitFor(() => /^última vez: .*\d/.test(sub(B)), 8000);
  // ---- 7
  B.win.NEXO_vivaLlega(idA, { e: 1 }, Date.now() - 120000);
  r.atrasado_no = /^última vez/.test(sub(B));
  vista(A, 'visible');
  r.A_vuelve = await waitFor(() => sub(B) === 'en línea', 8000);
  // ---- 4: por el interruptor de Ajustes
  B.win.dispatchEvent(new B.win.CustomEvent('nexo:ui:settings', {})); await sleep(300);
  let box = B.win.document.getElementById('nexo-presencia');
  r.hay_interruptor = !!box && box.checked === true;
  if (box) { box.checked = false; box.dispatchEvent(new B.win.Event('change', { bubbles: true })); }
  r.apagado_A_no_ve = await waitFor(() => sub(A) === '', 8000);
  r.apagado_B_no_ve = sub(B) === '';
  const antes = A.win.NEXO_vivaMandados(); escribe(A, 'otra cosa'); await sleep(2500);
  r.apagado_no_sale = sub(B) === '' && A.win.NEXO_vivaMandados() === antes;
  // ---- 4b
  const mB = B.win.NEXO_vivaMandados(), mA = A.win.NEXO_vivaMandados();
  B.win.NEXO_vivaLlega(idA, { q: 1 }, Date.now()); B.win.NEXO_vivaLlega(idA, { q: 1 }, Date.now()); B.win.NEXO_vivaLlega(idA, { q: 1 }, Date.now());
  r.no_solo_una_vez = B.win.NEXO_vivaMandados() - mB <= 1;
  await sleep(500); vista(A, 'hidden'); await sleep(300);
  r.a_quien_apago_nada = A.win.NEXO_vivaMandados() === mA;
  vista(A, 'visible'); await sleep(300);
  // ---- 5
  if (box) { box.checked = true; box.dispatchEvent(new B.win.Event('change', { bubbles: true })); }
  r.vuelve_al_encender = await waitFor(() => sub(A) === 'en línea' && sub(B) === 'en línea', 15000);
  // ---- 8
  { const d0 = A.win.Date.now; A.win.Date.now = () => d0.call(A.win.Date) - 50000; vista(A, 'hidden'); await sleep(300); vista(A, 'visible'); vista(B, 'hidden'); vista(B, 'visible');
    r.reloj_atrasado = await waitFor(() => sub(B) === 'en línea', 5000); await abre(B, idA);
    let z = 'z'; r.reloj_escribe = await waitFor(() => { escribe(A, z += 'z'); return sub(B) === 'escribiendo…'; }, 20000); A.win.Date.now = d0; }
  // ---- 11
  B.win.bleInterface.removeContact(idA);
  r.eliminado_se_olvida = await waitFor(() => nB.files.has('nexo_presencia.json') && !nB.files.get('nexo_presencia.json').includes(idA), 5000);
  const malos = Object.keys(r).filter((k) => r[k] === false);
  r.resultado = malos.length ? 'FALLO' : 'OK'; if (malos.length) r.malos = malos;
  console.log('VIVA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_presenciaviva.txt'), logs.join('\n'));
  process.exit(malos.length ? 1 : 0);
})().catch((e) => { console.log('VIVA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
