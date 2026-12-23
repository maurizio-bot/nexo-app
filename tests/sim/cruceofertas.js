// F-89 (dueño 23-12, «se tiene que implementar parejo»): dos teléfonos que se mandan un archivo A LA VEZ por Wi-Fi Direct o Wi-Fi Aware.
// Antes: las dos ofertas se cruzaban, cada uno estaba «ocupado» con la suya, los dos se decían que no, 30 s sin ese camino y los archivos por
// otro más lento. Ahora gana la del NEXO ID menor; el otro retira la suya sin contarla como fallo, recibe y manda la suya por el mismo camino.
//   wd / aware           los dos llegan por el camino, uno tras otro, sin trozos, sin pausa y sin fallos anotados
//   wd_grande            lo mismo con archivos grandes (de disco a disco, sendBig)
//   wd_vieja / aware_vieja  B es una build sin la regla (contesta «ocupado» a la oferta cruzada, como hasta la 3730): los dos archivos llegan
//   U                    la regla (pura): los dos lados calculan lo mismo, y quien ya cedió va antes que una oferta nueva
// El cruce se fuerza en el aire: la primera oferta de cada uno sale cuando las dos están hechas. Lo demás es la app de verdad.
// Uso: node cruceofertas.js [dir_build] [--solo=caso]
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const solo = ((process.argv.find((x) => x.startsWith('--solo=')) || '').split('=')[1]) || '';
const base = { wifiDirect: false, readsContentFallback: true, retain: ['onPayloadReceived', 'onCaminoReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
let air = [];
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { air.push(String(chunk)); return orig.call(this, from, chunk, source); };
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.NEXO_FILE_REVIEW = false; win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function pickFile(p, file) {
  click(p.win, p.win.document.querySelector('.attach-menu-item[data-type="file"]')); await sleep(300);
  const fin = Array.from(p.win.document.querySelectorAll('input[type=file]')).pop();
  Object.defineProperty(fin, 'files', { value: [file], configurable: true });
  fin.dispatchEvent(new p.win.Event('change'));
}
const bytes = (n, k) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (i * k + 7) & 255; return b; };
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; }

async function caso(nombre, pA, pB, bVieja, n) {
  air = []; logs.length = 0;
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, pA)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, pB));
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) throw new Error('no empareja');
  click(A.win, add); await sleep(2500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  click(A.win, A.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(500);
  const idA = A.win.bleInterface.localNexoId, idB = B.win.bleInterface.localNexoId, nxB = idB.toLowerCase();
  const p = [{ X: A, Y: B, nX: nA, nY: nB, idY: idB, k: 13 }, { X: B, Y: A, nX: nB, nY: nA, idY: idA, k: 17 }];
  const aw = /^aware/.test(nombre), tq = aw ? 'yq' : 'wq', cam = (w) => aw ? w.bleInterface.caminos.aw : w.bleInterface.wifiDirect;
  await sleep(3000);
  for (const q of p) await waitFor(() => cam(q.X.win).peers.has(q.idY.toLowerCase()), 20000);
  await sleep(3500);
  if (!B.win.document.querySelector('.attach-menu-item[data-type="file"]') || !B.win.currentChat) { click(B.win, B.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(500); }
  if (bVieja) cam(B.win)._cruce = () => null;
  // el cruce: la 1.ª oferta de cada uno espera a que la del otro también esté hecha
  let hechas = 0, abre; const barrera = new Promise((r) => { abre = r; });
  let cruzadas = false; const ofertas = [];
  for (const q of p) {
    const bi = q.X.win.bleInterface, o = bi._sendMessageNative; let primera = true;
    bi._sendMessageNative = async function (dev, s, ...r) {
      if (String(s).indexOf('"type":"' + tq + '"') >= 0) {
        ofertas.push(q.X.name);
        if (primera) { primera = false; if (++hechas === 2) { cruzadas = true; abre(); } await Promise.race([barrera, sleep(20000)]); }
      }
      return o.call(this, dev, s, ...r);
    };
  }
  const r = { caso: nombre, menor: idA.toLowerCase() < idB.toLowerCase() ? 'A' : 'B' }, mal = [], chk = (k, v, i) => { if (!v) mal.push(k + (i !== undefined ? ' ' + JSON.stringify(i) : '')); };
  const has = async (q) => (q.grande && Object.values((q.Y.win.bleInterface.bigFiles || {}).saved || {}).includes('got')) || (!q.grande && (await q.Y.win.vaultLoadMessages(q.X === A ? idA : idB)).some((m) => m.attachmentPayload === q.b64 || (m.attachmentRef && q.nY.files.get(m.attachmentRef) === q.b64)));
  const t0 = Date.now();
  for (const q of p) { const f = bytes(n, q.k); q.grande = n > 22e6; q.b64 = q.grande ? '' : f.toString('base64'); await pickFile(q.X, new q.X.win.File([f], q.X.name + '.bin', { type: 'application/octet-stream' })); }
  await Promise.all(p.map(async (q) => { q.s = await waitFor(() => has(q), 75000); }));
  await sleep(3000);
  r.llegan_s = p.map((q) => q.s); r.cruzadas = cruzadas; r.ofertas = ofertas.join('');
  r.montados = p.map((q) => aw ? q.nX.stats.cnHosts_aw || 0 : q.nX.stats.wdGroups || 0);
  r.trozos = air.filter((x) => /^\{?"?.*"m":"/.test(x)).length;
  r.pausa = p.map((q) => cam(q.X.win)._cooling(q.idY.toLowerCase()));
  r.libres = p.map((q) => !cam(q.X.win).turno && !cam(q.X.win).incoming.size && !cam(q.X.win).out.size);
  chk('se_cruzaron', cruzadas); chk('llegan_los_dos', p.every((q) => q.s !== null), r.llegan_s); chk('quedan_libres', r.libres.every(Boolean), r.libres);
  if (!bVieja) {
    chk('los_dos_por_el_camino_una_vez', r.montados.join() === '1,1', r.montados); chk('sin_pausa', !r.pausa.some(Boolean), r.pausa);
    chk('sin_fallos', !logs.some((l) => /→ por Bluetooth|→ siguiente camino|falló \(/.test(l)));
    chk('va_primero_el_menor', ofertas.length === 3 && ofertas[2] !== r.menor, r.ofertas);
  }
  r.diag = logs.filter((l) => /\[(AWARE|WIFI-DIRECT|BIG)\]/.test(l)).map((l) => l.replace(/ (log|warn): /, ' ').substring(0, 170)).slice(mal.length ? -14 : -4);
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  if (process.env.CO_LOGS) fs.writeFileSync(process.env.CO_LOGS + '_' + nombre + '_' + r.resultado + '_' + process.pid + '.log', JSON.stringify(r) + '\n' + logs.join('\n'));
  try { A.win.close(); B.win.close(); } catch (e) {}
  return r;
}

async function regla() {
  const r = { caso: 'U' }, mal = [];
  const f = path.join(buildDir, 'src', 'ui', 'turno_cruce.js');
  if (!fs.existsSync(f)) mal.push('sin_regla');
  else {
    const { vaPrimero } = await import(pathToFileURL(f).href);
    for (const [a, b] of [['nxaaaaaaa1', 'nxzzzzzzz9'], ['NXB0000000', 'nxa0000000']]) for (const ta of [0, 1]) for (const tb of [0, 1])
      if (vaPrimero(a, b, ta, tb) === vaPrimero(b, a, tb, ta)) mal.push('no_calculan_lo_mismo ' + [a, b, ta, tb]);
    if (!vaPrimero('nxaaaaaaa1', 'nxzzzzzzz9', 0, 0) || vaPrimero('nxaaaaaaa1', 'nxzzzzzzz9', 0, 1)) mal.push('orden');
  }
  // Lectura en frío (23-12): conTurno con un camino de mentira y el reloj a mano
  if (fs.existsSync(f)) {
    const { conTurno } = await import(pathToFileURL(f).href);
    const o = { cedido: 'CEDIDO', ocupado: 'OCUPADO', parOcupado: 'PAR', bpms: 2000 }, err = (c) => Object.assign(new Error(c), { code: c });
    const reloj = Date.now; let ahora = 1e6, esperado = 0; Date.now = () => ahora;
    const nuevo = (bytes) => ({ out: new Map(), incoming: new Map(), turno: { dir: 'in', bytes }, _onLibre(ms) { this.esperas = (this.esperas || 0) + 1; esperado += ms; ahora += ms; return Promise.resolve(true); } });
    try {
      const c1 = nuevo(5e6); let vistos = [];
      const e1 = await conTurno(c1, 'X', o, async () => { vistos.push(c1.out.has('X')); await null; c1.out.set('X', {}); throw err('CEDIDO'); }).catch((e) => e.code);
      if (e1 !== 'OCUPADO') mal.push('L1_acaba ' + e1);
      if (c1.out.has('X')) mal.push('L1_en_vuelo_para_siempre');
      if (vistos.includes(false)) mal.push('L2_hueco_sin_marca ' + vistos);
      if (esperado > 120000) mal.push('L3_tope_por_archivo ' + esperado);
      const c4 = nuevo(5e8), e4 = await conTurno(c4, 'G', Object.assign({ grande: true, grupo: true }, o), async () => { throw err('CEDIDO'); }).catch((e) => e.code);
      if (e4 !== 'OCUPADO' || c4.esperas) mal.push('L4_grupo_no_espera_a_uno_enorme ' + e4 + ' ' + c4.esperas);
    } finally { Date.now = reloj; }
  }
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  if (process.env.CO_LOGS) fs.writeFileSync(process.env.CO_LOGS + '_U_' + r.resultado + '.log', JSON.stringify(r));
  return r;
}

(async () => {
  const W = { wifiDirect: true, noL2: true }, AW = { aware: true, wifiDirect: true, noL2: true };
  const casos = [['wd', W, W, 0, 5e6], ['aware', AW, AW, 0, 5e6], ['wd_grande', W, W, 0, 24 * 1024 * 1024], ['wd_vieja', W, W, 1, 4e5], ['aware_vieja', AW, AW, 1, 4e5]].filter((c) => !solo || c[0] === solo);
  const res = [];
  if (!solo || solo === 'U') { const r = await regla(); console.log('CRUCEOFERTAS_CASO ' + JSON.stringify(r)); res.push(r); }
  if (solo) for (const c of casos) {
    let r; try { r = await caso(...c); } catch (e) { r = { caso: c[0], resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) }; }
    console.log('CRUCEOFERTAS_CASO ' + JSON.stringify(r)); res.push(r);
  }
  else {   // cada caso en su proceso, tres a la vez: son independientes y casi todo es espera
    const cola = casos.map((c) => c[0]);
    const uno = (n) => new Promise((fin) => execFile(process.execPath, [__filename, buildDir, '--solo=' + n], { maxBuffer: 1 << 26, timeout: 200000 }, (e, out) => {
      const l = String(out).split('\n').find((x) => x.startsWith('CRUCEOFERTAS_CASO '));
      const r = l ? JSON.parse(l.slice(18)) : { caso: n, resultado: 'FALLO', error: 'sin resultado: ' + String(e && e.message).slice(0, 200) };
      console.log('CRUCEOFERTAS_CASO ' + JSON.stringify(r)); res.push(r); fin();
    }));
    await Promise.all([0, 1, 2].map(async () => { while (cola.length) await uno(cola.shift()); }));
  }
  const ok = res.every((r) => r.resultado === 'OK');
  console.log('CRUCEOFERTAS ' + JSON.stringify({ prueba: 'cruceofertas', build: path.basename(buildDir), resultado: ok ? 'OK' : 'FALLO', casos: res.map((r) => r.caso + ':' + r.resultado).join(' ') }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
