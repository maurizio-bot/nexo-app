// Medir la firma (src/ui/firma_medir.js, Ajustes → Diagnóstico y ayuda). Dos teléfonos con la app entera por Bluetooth, tocando los botones y firmando con el dedo:
//  M1 la tarjeta está en Ajustes y abre la pantalla; M2 una raya no vale, y con 3 muestras sale el menú; M3 10 propias y 10 imitadas, sin decir si la reconoció;
//  M4 si el otro no espera la muestra, no la toma; M5 en «Recibir» llega cifrada y mide allí como «otro teléfono»; M6 al diagnóstico van solo números: ni un punto del
//  trazo ni la muestra, en ningún sitio (diagnóstico, registro, historial, almacén del navegador); M7 al terminar no queda nada en la página ni en las colas;
//  M8 el gesto atrás vuelve de la medida al menú y de ahí a Ajustes, no a los chats; M9 una muestra sin cifrar o de un desconocido no entra.
// Uso: node firmamedir.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native, knobs) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; Object.assign(win, knobs || {}); },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(400); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }
const persona = (s) => { const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, c = []; let x = 20; for (let i = 0; i < 12; i++) { x += 14 + R() * 12; c.push([x, 60 + R() * 110, 70 + R() * 110]); } return c; };
let sem = 11; const RR = () => { sem = (sem * 16807) % 2147483647; return sem / 2147483647; };
let reloj = 5000; const puntos = [];
function traza(p, pts) {
  const cv = p.win.document.getElementById('nexo-firma-lienzo'); if (!cv) return false;
  pts.forEach((q, i) => { const e = new p.win.MouseEvent(i ? 'pointermove' : 'pointerdown', { bubbles: true, cancelable: true, clientX: q[0], clientY: q[1] }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'timeStamp', { value: q[2] }); cv.dispatchEvent(e); });
  const u = new p.win.MouseEvent('pointerup', { bubbles: true }); Object.defineProperty(u, 'pointerId', { value: 1 }); cv.dispatchEvent(u); return true;
}
function firma(p, c, j) {
  const pts = []; let t = (reloj += 60000); const k = c.map((q) => [q[0] + (RR() - 0.5) * j, q[1] + (RR() - 0.5) * j, q[2] * (1 + (RR() - 0.5) * j / 60)]);
  for (let i = 0; i < k.length - 1; i++) { const n = 8; for (let a = 0; a < n; a++) { const u = a / n, v = u * u * (3 - 2 * u); pts.push([k[i][0] + (k[i + 1][0] - k[i][0]) * u, k[i][1] + (k[i + 1][1] - k[i][1]) * v, t]); t += k[i + 1][2] / n; } }
  puntos.push(String(pts[21][0]).slice(0, 10), String(pts[33][1]).slice(0, 10)); const ok = traza(p, pts); toca(p, 'listo'); return ok;
}
const $ = (p, id) => p.win.document.getElementById('nexo-firma-' + id), toca = (p, id) => { const b = $(p, id); if (b) click(p.win, b); return !!b; };
const abre = async (p) => { p.win.__nexoOpenSettings(); await sleep(300); const s = p.win.document.querySelector('.nx-set-row[data-sec="diag"]'); click(p.win, s); await sleep(100); toca(p, 'medir'); await sleep(200); return !!$(p, 'caja'); };
const nota = (p) => ($(p, 'nota') || {}).textContent || '';

(async () => {
  const ok = {}, info = {}, radio = new Radio();
  const fin = (error) => { const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error'); console.log('FIRMAMEDIR ' + JSON.stringify({ prueba: 'firmamedir', mal, info, ok, error, resultado: mal.length ? 'FALLO' : 'OK' })); try { fs.writeFileSync(path.join(__dirname, 'last_logs_firmamedir.txt'), logs.join('\n')); } catch (e) {} process.exit(mal.length ? 1 : 0); };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts); [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A, B] = await Promise.all([boot('A', nA, { NEXO_AUTODIAG_SCAN_MS: 3600000 }), boot('B', nB, { NEXO_AUTODIAG_SCAN_MS: 3600000 })]);
  const biA = A.win.bleInterface, idA = biA.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase(); A.win.NEXO_DIAG_DEV = idA; B.win.NEXO_DIAG_DEV = idB; // cada uno guarda lo suyo en su bandeja: se lee entero
  biA.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !biA.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) return fin('no empareja'); click(A.win, add); await sleep(1500); if (A.win.document.getElementById('ble-panel').classList.contains('active')) biA.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola B'); if (await waitFor(async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.content === 'hola B'), 30000) === null) return fin('no llega el primer texto');
  await openChatWith(B, 'A'); sendText(B, 'hola A'); await waitFor(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola A'), 30000);

  ok.M1_abre = await abre(A); if (!ok.M1_abre) return fin();
  const yo = persona(21), otro = persona(903);
  toca(A, 'muestras'); traza(A, Array.from({ length: 60 }, (_, i) => [10 + i * 4, 50, 100 + i * 12])); toca(A, 'listo'); ok.M2_raya_no = !!nota(A) && /1/.test(($(A, 'paso') || {}).textContent || '');
  for (let i = 0; i < 3; i++) firma(A, yo, 6); ok.M2_menu = !!$(A, 'propia') && !!$(A, 'imitada') && !!$(A, 'pasar');

  // pasar la muestra: primero con el otro sin esperarla
  const elige = () => { toca(A, 'pasar'); const b = Array.from(A.win.document.querySelectorAll('.nexo-firma-a')).find((x) => x.textContent === 'B'); if (b) click(A.win, b); return !!b; };
  const bAbre = await abre(B); info.elige = elige(); await waitFor(() => !!nota(A), 25000); await sleep(1500);
  ok.M4_sin_esperar_no = bAbre && info.elige && !$(B, 'propia') && !!$(B, 'muestras');
  toca(B, 'recibir'); const evs = []; B.win.addEventListener('nexo:firma:muestra', (e) => evs.push(e.detail));
  elige(); const llego = await waitFor(() => !!$(B, 'propia'), 25000); await waitFor(() => !!nota(A), 25000); info.notaA = nota(A);
  ok.M5_llega = llego !== null && evs.length === 1 && evs[0].e2e === true && evs[0].from === idA && !$(B, 'pasar');
  const muestra = evs.length ? evs[0].k.fm : 'x'; info.bytes = muestra.length;

  toca(A, 'propia'); const vio = []; for (let i = 0; i < 10; i++) { firma(A, yo, 6); vio.push(nota(A)); }
  toca(A, 'imitada'); for (let i = 0; i < 10; i++) { firma(A, otro, 6); vio.push(nota(A)); } ok.M3_no_dice = vio.every((x) => !x) && !!$(A, 'fin');
  toca(B, 'propia'); for (let i = 0; i < 10; i++) firma(B, yo, 8);
  toca(B, 'imitada'); firma(B, otro, 6);
  // el gesto atrás del teléfono (el mismo camino que el botón físico)
  const hoja = B.win.document.getElementById('nexo-settings-sheet'); hoja.__nexoBack(); const menu = !!$(B, 'fin'); hoja.__nexoBack(); ok.M8_atras = menu && !$(B, 'caja') && !!B.win.document.getElementById('nexo-settings-sheet') && hoja.__sec === 'diag';
  toca(A, 'fin'); await sleep(500);
  const de = (p) => (p.win.__nexoAutoDiag.inbox().find((e) => e.info === 'firma') || {}).text || '', tA = de(A), tB = de(B); info.tA = tA.slice(0, 700); info.tB = tB.slice(0, 700);
  const cuenta = (x, q) => ((new RegExp('^' + q + ' teléfono: (.*)$', 'm').exec(x) || [])[1] || '').split(', ').filter((z) => /^\d+\.\d{3}[+-] r\d+\.\d\d$/.test(z));
  const pA = cuenta(tA, 'propia, mismo'), iA = cuenta(tA, 'imitada, mismo'), pB = cuenta(tB, 'propia, otro'), iB = cuenta(tB, 'imitada, otro');
  ok.M3_numeros = pA.length === 10 && iA.length === 10 && pA.filter((x) => /\+/.test(x)).length >= 8 && iA.every((x) => /- r/.test(x)); ok.M5_numeros = pB.length === 10 && iB.length === 1 && /muestra de otro/.test(tB) && /umbral 0\.[3-6]/.test(tB);
  const todo = async (p, otroNx) => { const w = p.win, ls = []; for (let i = 0; i < w.localStorage.length; i++) ls.push(w.localStorage.getItem(w.localStorage.key(i))); return [w.NEXO_diagText(), de(p), ls.join('\n'), JSON.stringify(await w.vaultLoadMessages(otroNx)), w.document.documentElement.outerHTML, JSON.stringify([...(w.bleInterface._pendingMessageQueue || new Map())].map((x) => [x[0], (x[1] || []).map((m) => m.content)])), JSON.stringify([...(w.bleInterface._respTxt || new Map())])].join('\n'); };
  const X = [await todo(A, idB), await todo(B, idA), logs.join('\n')], pista = [muestra.slice(0, 40), muestra.slice(400, 440)].concat(puntos);
  info.fuga = pista.filter((q) => X.some((x) => x.indexOf(q) >= 0)).slice(0, 5); ok.M6_solo_numeros = muestra.length > 900 && puntos.length > 60 && info.fuga.length === 0 && X[0].indexOf('[FIRMA]') > 0;
  ok.M7_nada_queda = !$(A, 'caja') && !$(A, 'lienzo') && (await A.win.vaultLoadMessages(idB)).every((m) => String(m.content).indexOf('"fm"') < 0) && (await B.win.vaultLoadMessages(idA)).every((m) => String(m.content).indexOf('"fm"') < 0);
  // M9: el mismo aviso con el que entra (autodiag.js), pero sin cifrar, de un desconocido o rota
  await sleep(200); click(B.win, $(B, 'medir')); await sleep(100); toca(B, 'recibir'); const mete = (d) => B.win.dispatchEvent(new B.win.CustomEvent('nexo:firma:muestra', { detail: d }));
  mete({ from: idA, k: { v: 1, fm: muestra }, e2e: false }); mete({ from: 'nxdesconoc', k: { v: 1, fm: muestra }, e2e: true }); mete({ from: idA, k: { v: 1, fm: 'AAAA' }, e2e: true }); mete({ from: idA, k: { v: 1, fm: '¿?' }, e2e: true }); const no = !$(B, 'propia');
  mete({ from: idA, k: { v: 1, fm: muestra, tel: '<b>x' }, e2e: true }); ok.M9_solo_cifrada = no && !!$(B, 'propia');
  info.errores = logs.filter((l) => / error: /.test(l) && /firma|FIRMA/.test(l)).slice(0, 3); ok.sin_errores = info.errores.length === 0;
  fin();
})().catch((e) => { console.log('FIRMAMEDIR ' + JSON.stringify({ prueba: 'firmamedir', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
