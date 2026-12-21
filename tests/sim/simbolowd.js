// F9 (dueño 21-12): «el símbolo de conexión del chat pasa de Bluetooth a Wi-Fi Direct cuando el camino cambia (y al revés);
// sin fases ni progreso visibles». A y B emparejados por Bluetooth, los dos con el chat del otro abierto:
//  W0  antes de nada, la cabecera de A dice Bluetooth (#chat-via-ico[data-via=bluetooth])
//  W1  mientras el archivo grande de A va por Wi-Fi Direct (B montó el grupo y aún no lo tiene), la cabecera de A dice 'wd'
//  W2  lo mismo en la cabecera de B (tiene abierto el chat de A)
//  W3  al terminar (B tiene el archivo), los dos vuelven a Bluetooth en pocos segundos
//  W4  la cabecera no enseña fases ni progreso (ni «%» ni «fase» en el subtítulo ni en el símbolo)
//  W5  (dueño 21-12 ~17:45 UTC) el símbolo de Wi-Fi Direct = el MISMO símbolo del Wi-Fi + la palabra «Direct» (se distingue del Wi-Fi normal y del Aware)
// Se comprueba además que el archivo fue de verdad por Wi-Fi Direct (bytes en el simulador, casi nada por Bluetooth).
// Momento «Wi-Fi Direct en curso» = desde que el nativo de B recibe wifiDirectHost (stats.wdHostCalls) hasta que B tiene el archivo.
// Uso: node simbolowd.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const LOGF = path.join(__dirname, 'last_logs_simbolowd.txt');
// como wifidirect.js (sin L2CAP: el archivo grande va por Wi-Fi Direct, no por L2CAP)
const opts = { wifiDirect: true, readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const air = [];
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { air.push(String(chunk)); return orig.call(this, from, chunk, source); };
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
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
async function openChat(p) { click(p.win, p.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(700); }
async function pickFile(p, file) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(300);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { value: [file], configurable: true });
  fin.dispatchEvent(new p.win.Event('change'));
}
const bytes = (n, k) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * k + 7) & 255; return b; };
async function waitFor(fn, ms, paso) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(paso || 250); } return null; }
const via = (p) => { const el = p.win.document.getElementById('chat-via-ico'); return el ? (el.getAttribute('data-via') || '') : null; };
const cabecera = (p) => { const d = p.win.document; const s = d.getElementById('chat-contact-subtitle'), el = d.getElementById('chat-via-ico');
  return ((s && s.textContent) || '') + ' | ' + ((el && (el.textContent + ' ' + (el.title || ''))) || ''); };
const sinFases = (t) => !/%|fase/i.test(t);

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts));
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const r = { build: path.basename(buildDir) };
  const fallos = [];
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) { console.log('SIMBOLOWD ' + JSON.stringify({ resultado: 'FALLO', fallos: ['preparación: no empareja'] })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(0); }
  click(A.win, add); await sleep(2500);
  A.win.bleInterface.togglePanel();
  await openChat(A);
  await openChat(B);
  const idA = A.win.bleInterface.localNexoId, idB = B.win.bleInterface.localNexoId;
  r.A_sabe_que_B_tiene_wd = A.win.bleInterface.wifiDirect.canReach(idB);

  // W0: los dos en Bluetooth antes del archivo
  r.W0_espera_s = await waitFor(() => via(A) === 'bluetooth' && via(B) === 'bluetooth', 15000);
  r.W0_via_A = via(A); r.W0_via_B = via(B);
  r.W0_ok = r.W0_via_A === 'bluetooth' && r.W0_via_B === 'bluetooth';
  if (!r.W0_ok) fallos.push('preparación W0: la cabecera no dice bluetooth antes del archivo (A=' + r.W0_via_A + ', B=' + r.W0_via_B + ')');

  // El archivo grande (600 KB, como wifidirect.js: va por Wi-Fi Direct) por la interfaz de verdad
  const f1 = bytes(600000, 13), b64 = f1.toString('base64');
  const has = async () => (await B.win.vaultLoadMessages(idA)).some((m) => m.attachmentPayload === b64 || (m.attachmentRef && nB.files.get(m.attachmentRef) === b64));
  const host0 = nB.stats.wdHostCalls || 0, wdB0 = nA.stats.wdBytes || 0;
  const muestras = [], textos = [];
  let enCurso = false, llego = false;
  await pickFile(A, new A.win.File([f1], 'grande.bin', { type: 'application/octet-stream' }));
  const t0 = Date.now();
  // Se muestrea cada 100 ms hasta que B tiene el archivo (tope 240 s)
  while (Date.now() - t0 < 240000) {
    if (!enCurso && (nB.stats.wdHostCalls || 0) > host0) enCurso = true;
    textos.push(cabecera(A), cabecera(B));
    if (enCurso) { const ea = A.win.document.getElementById('chat-via-ico'); muestras.push({ ms: Date.now() - t0, a: via(A), b: via(B), turnoA: !!A.win.bleInterface.wifiDirect.turno, htmlA: ea ? ea.innerHTML : '', txtA: ea ? ea.textContent : '' }); }
    if (await has()) { llego = true; break; }
    await sleep(100);
  }
  const airId = ((await A.win.vaultLoadMessages(idB)).filter((m) => m.attachmentType).pop() || {}).msgId;
  r.archivo_llega = llego;
  r.bytes_por_wifi_direct = (nA.stats.wdBytes || 0) - wdB0;
  r.grupos_montados_B = (nB.stats.wdHostCalls || 0) - host0;
  r.trozos_por_bluetooth = airId ? air.filter((x) => x.indexOf('"m":"' + airId) >= 0).length : -1;
  r.por_wifi_direct = llego && r.grupos_montados_B > 0 && r.bytes_por_wifi_direct >= b64.length && r.trozos_por_bluetooth < 10;
  if (!r.por_wifi_direct) fallos.push('preparación: el archivo no fue por Wi-Fi Direct (llega=' + llego + ', grupos=' + r.grupos_montados_B + ', bytes=' + r.bytes_por_wifi_direct + ', trozos BT=' + r.trozos_por_bluetooth + ')');
  r.muestras_en_curso = muestras.length;
  r.vias_A_en_curso = [...new Set(muestras.map((m) => m.a))];
  r.vias_B_en_curso = [...new Set(muestras.map((m) => m.b))];
  r.W1_ok = muestras.length >= 5 && muestras.some((m) => m.a === 'wd');
  r.W2_ok = muestras.length >= 5 && muestras.some((m) => m.b === 'wd');
  if (!r.W1_ok) fallos.push('W1: con Wi-Fi Direct en curso la cabecera de A no dice wd (vio ' + JSON.stringify(r.vias_A_en_curso) + ' en ' + muestras.length + ' muestras)');
  if (!r.W2_ok) fallos.push('W2: con Wi-Fi Direct en curso la cabecera de B no dice wd (vio ' + JSON.stringify(r.vias_B_en_curso) + ' en ' + muestras.length + ' muestras)');

  // W3: al terminar, vuelven a Bluetooth en pocos segundos
  r.W3_vuelta_s = llego ? await waitFor(() => { textos.push(cabecera(A), cabecera(B)); return via(A) === 'bluetooth' && via(B) === 'bluetooth'; }, 8000, 100) : null;
  r.W3_via_A = via(A); r.W3_via_B = via(B);
  r.W3_ok = r.W3_vuelta_s !== null;
  if (!r.W3_ok) fallos.push('W3: tras el archivo no vuelven a bluetooth en 8 s (A=' + r.W3_via_A + ', B=' + r.W3_via_B + ')');

  // W5: el símbolo de Wi-Fi Direct lleva el dibujo del Wi-Fi (el de via «wifi») y la palabra «Direct» a la vista
  const wifiIco = (A.win.__nexoViaSubtitle && A.win.__nexoViaSubtitle('wifi', 0).ico) || '';
  const arco = (wifiIco.match(/<path d="[^"]+"/) || [''])[0];
  const enWd = muestras.filter((m) => m.a === 'wd');
  r.W5_ok = !!arco && enWd.length > 0 && enWd.every((m) => m.htmlA.indexOf(arco) >= 0 && /\bDirect\b/.test(m.txtA));
  if (!r.W5_ok) fallos.push('W5: el símbolo de Wi-Fi Direct no es el del Wi-Fi + «Direct» (arco=' + !!arco + ', muestras wd=' + enWd.length + ', texto=' + JSON.stringify(enWd[0] && enWd[0].txtA) + ')');
  // W4: sin fases ni progreso en la cabecera
  const malos = [...new Set(textos.filter((t) => !sinFases(t)))];
  r.W4_ok = malos.length === 0;
  if (!r.W4_ok) fallos.push('W4: la cabecera enseña fases o progreso: ' + JSON.stringify(malos.slice(0, 3)));

  r.errores = logs.filter((l) => / error: /.test(l)).slice(0, 5);
  r.diag = logs.filter((l) => /WIFI-DIRECT/.test(l)).map((l) => l.substring(0, 140)).slice(0, 10);
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SIMBOLOWD ' + JSON.stringify(r));
  fs.writeFileSync(LOGF, logs.join('\n'));
  process.exit(0);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
