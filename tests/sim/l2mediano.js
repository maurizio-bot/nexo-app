// 3288 (23-11, COLA 14 «Bluetooth ≈ 17 KB/s para archivos medianos sin Wi-Fi»): lo MEDIANO por el canal rápido del Bluetooth
// (L2CAP, l2_fast.js), solo con Bluetooth (sin Wi-Fi ni Wi-Fi Direct: un vagón, un festival). Tres casos, dos teléfonos cada uno:
//  rapido      los dos lo tienen: un archivo de 400 KB va por el canal (no en trozos) y llega en pocos segundos; uno chico
//              (15 KB) sigue en trozos (abrir el canal tardaría más).
//  canal_falla el canal no se abre en ese par de teléfonos: el archivo llega IGUAL, en trozos como siempre; quien recibe no
//              se queda esperando (cancelar) y con ese contacto no se vuelve a probar en un rato (el segundo va directo en trozos).
//  mtu23       COLA 13: enlace a MTU 23 (Vivo Y03, Katy): también el chico (15 KB) va por el canal (en trozos de 20 B tardaría mucho).
//  cortado     M10d: el canal se corta al 60 % ya mandando: se reintenta al momento y sale SOLO lo que faltaba (quien recibe guardó lo que llegó).
// F-6 (22-12), por qué una foto acababa yendo por el camino lento (GATT) teniendo los dos el canal rápido:
//  dos_seguidas  dos archivos a la vez: el segundo espera su turno en el canal (antes iba en trozos).
//  cruzadas      los dos se mandan uno a la vez: los dos van por el canal (antes «ocupado» = trozos y 10 min sin canal con ese contacto).
//  bt_apagado    la app se abrió con el Bluetooth apagado (o sin permiso) y luego se encendió: el canal vale (antes, no en toda la sesión).
//  otro_no     el otro no lo tiene (no lo anuncia): ni se ofrece; en trozos como siempre.
// 3289 (dueño 23-11: «ok solo si me aseguras que es más rápido»), los dos con Wi-Fi Direct Y canal rápido:
//  sin_medidas   sin medidas de hoy → Wi-Fi Direct primero (decisión del 12-11).
//  mide_mas      hoy el canal rápido mide 800 KB/s y Wi-Fi Direct 100 KB/s → va por el canal rápido (ni se monta el grupo).
//  mide_menos    hoy el canal rápido mide 100 KB/s y Wi-Fi Direct 800 KB/s → Wi-Fi Direct.
//  mide_mas_falla  mide más pero el canal no se abre → Wi-Fi Direct (el embudo entero sigue detrás).
// Uso: node l2mediano.js [dir_build] [--solo=caso]
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const solo = ((process.argv.find((x) => x.startsWith('--solo=')) || '').split('=')[1]) || '';
const base = { wifiDirect: false, readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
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

async function caso(nombre, pA, pB) {
  air = []; logs.length = 0;
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, pA)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, pB));
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  nA.opts.l2Apagado = nB.opts.l2Apagado = false; // (bt_apagado: aquí la persona enciende el Bluetooth)
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) throw new Error('no empareja');
  click(A.win, add); await sleep(2500);
  if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  click(A.win, A.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(500);
  const idA = A.win.bleInterface.localNexoId, idB = B.win.bleInterface.localNexoId, nxB = idB.toLowerCase();
  const l2A = A.win.bleInterface.l2Fast, l2B = B.win.bleInterface.l2Fast;
  await sleep(3000);   // el intercambio de claves (kx) lleva quién tiene el canal rápido
  if (pA.mtu23After) {   // el enlace queda a MTU 23 (en el sim, emparejar a 23 desde el principio tarda demasiado)
    for (const n of [nA, nB]) for (const k of Array.from(n.mtu.keys())) n.mtu.set(k, 23);
    const mb = A.win.bleInterface._mtuByDevice; for (const k of Array.from(mb.keys())) mb.set(k, 23);
  }
  const conWd = pA.wifiDirect === true;
  if (conWd) { await waitFor(() => A.win.bleInterface.wifiDirect.peers.has(nxB), 20000); await sleep(3500); }   // el permiso se pide solo ~2,5 s después
  if (pA.medidas) { A.win.NEXO_noteSpeed('l2', 'out', 400000, Math.round(400000 / 1024 / pA.medidas[0] * 1000)); A.win.NEXO_noteSpeed('wifi-direct', 'out', 400000, Math.round(400000 / 1024 / pA.medidas[1] * 1000)); }
  const has = async (b64) => (await B.win.vaultLoadMessages(idA)).some((m) => m.attachmentPayload === b64 || (m.attachmentRef && nB.files.get(m.attachmentRef) === b64));
  const chunksOf = (id) => air.filter((x) => x.indexOf('"m":"' + id) >= 0).length;
  const offers = () => air.filter((x) => x.indexOf('"type":"lq"') >= 0).length;
  const lastAttId = async () => ((await A.win.vaultLoadMessages(idB)).filter((m) => m.attachmentType).pop() || {}).msgId;
  const send = async (n, k, name) => { const f = bytes(n, k); await pickFile(A, new A.win.File([f], name, { type: 'application/octet-stream' })); const s = await waitFor(() => has(f.toString('base64')), 300000); return { s, id: await lastAttId() }; }
  const statusA = (mid) => { const s = A.win.document.querySelector('.message[data-msg-id="' + mid + '"] .msg-status'); return s ? s.className.replace('msg-status status-', '') : null; };
  const r = { caso: nombre, A_lo_tiene: l2A.supported(), B_lo_anuncia: l2A.peers.has(nxB) };
  const mal = [], chk = (k, v) => { if (!v) mal.push(k); };
  if (nombre === 'dos_seguidas' || nombre === 'cruzadas') {
    const cruz = nombre === 'cruzadas';
    if (cruz) { click(B.win, B.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(500); }
    const f1 = bytes(400000, 13), f2 = bytes(400000, 29), hasEn = async (p, n, id, b64) => (await p.win.vaultLoadMessages(id)).some((m) => m.attachmentPayload === b64 || (m.attachmentRef && n.files.get(m.attachmentRef) === b64));
    const t1 = f1.toString('base64'), t2 = f2.toString('base64'), O = cruz ? B : A;
    await Promise.all([pickFile(A, new A.win.File([f1], 'uno.bin', { type: 'application/octet-stream' })), cruz ? pickFile(B, new B.win.File([f2], 'dos.bin', { type: 'application/octet-stream' })) : sleep(400).then(() => pickFile(O, new O.win.File([f2], 'dos.bin', { type: 'application/octet-stream' })))]);
    r.uno_s = await waitFor(() => has(t1), 120000); r.dos_s = await waitFor(() => (cruz ? hasEn(A, nA, idB, t2) : has(t2)), 120000);
    r.por_canal = [nA.stats.l2pSends || 0, nB.stats.l2pSends || 0];
    const ids = [].concat(await A.win.vaultLoadMessages(idB), await B.win.vaultLoadMessages(idA)).filter((m) => m.attachmentType).map((m) => m.msgId);
    r.trozos = Array.from(new Set(ids)).reduce((n, id) => n + chunksOf(id), 0);
    chk('llegan_los_dos', r.uno_s !== null && r.dos_s !== null);
    chk('los_dos_por_el_canal', r.trozos === 0 && (cruz ? r.por_canal[0] === 1 && r.por_canal[1] === 1 : r.por_canal[0] === 2));
    chk('nadie_castigado', !Object.keys(l2A.failUntil).length && !Object.keys(l2B.failUntil).length);
    r.diag = logs.filter((l) => /\[L2\]/.test(l)).map((l) => l.replace(/ (log|warn): /, ' ').substring(0, 150)).slice(0, 10);
    r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
    try { A.win.close(); B.win.close(); } catch (e) {}
    return r;
  }
  const x1 = await send(nombre === 'mtu23' ? 15000 : 400000, 13, 'mediano.bin');
  r.mediano_llega_s = x1.s; r.mediano_trozos = chunksOf(x1.id); r.ofertas = offers();
  r.por_canal_A = nA.stats.l2pSends || 0; r.canales_abiertos_B = nB.stats.l2pHosts || 0;
  chk('mediano_llega', x1.s !== null);
  await waitFor(() => /delivered|read/.test(statusA(x1.id) || ''), 20000);
  r.mediano_estado_A = statusA(x1.id);
  chk('mediano_entregado_en_A', /delivered|read/.test(r.mediano_estado_A || ''));
  if (conWd) {
    r.grupos_wd_B = nB.stats.wdGroups || 0; r.bytes_wd = nA.stats.wdBytes || 0;
    const porL2 = r.por_canal_A === 1 && r.grupos_wd_B === 0, porWd = r.por_canal_A === 0 && r.grupos_wd_B === 1 && r.bytes_wd > 0;
    if (nombre === 'mide_mas') chk('va_por_el_canal_rapido', porL2 && r.mediano_trozos === 0);
    else if (nombre === 'mide_mas_falla') chk('falla_el_canal_y_va_por_wifi_direct', r.ofertas === 1 && porWd && r.mediano_trozos === 0);
    else chk('va_por_wifi_direct', porWd && r.ofertas === 0);
  } else if (nombre === 'bt_apagado') {
    chk('los_dos_lo_tienen', l2A.supported() && l2B.supported() && l2A.peers.has(nxB));
    chk('fue_por_el_canal', r.por_canal_A === 1 && r.mediano_trozos === 0);
  } else if (nombre === 'rapido') {
    chk('los_dos_lo_tienen', r.A_lo_tiene && r.B_lo_anuncia);
    chk('fue_por_el_canal', r.por_canal_A === 1 && r.mediano_trozos === 0);
    chk('rapido', x1.s !== null && x1.s < 10);
    const x2 = await send(15000, 17, 'chico.bin');
    r.chico_llega_s = x2.s; r.chico_trozos = chunksOf(x2.id);
    chk('chico_en_trozos', x2.s !== null && (nA.stats.l2pSends || 0) === 1 && r.chico_trozos > 0);
  } else if (nombre === 'cortado') {
    // M10d (03-12): el canal se corta al 60 % ya mandando → reintento al momento desde lo que ya llegó (no vuelve a empezar ni va en trozos)
    r.desde = nA.stats.l2pFrom || []; r.bytes_mandados = nA.stats.l2pSentBytes || 0; r.from_malo = nA.stats.l2pBadFrom || 0;
    chk('reanudo_desde_lo_que_llego', r.desde.length === 2 && r.desde[0] === 0 && r.desde[1] > 0 && r.from_malo === 0);
    r.tamano = r.desde.length === 2 ? r.desde[1] / 0.6 : 0;
    chk('no_mando_todo_dos_veces', r.desde.length === 2 && r.bytes_mandados <= r.tamano * 1.02);
    chk('fue_por_el_canal_sin_trozos', r.por_canal_A === 1 && r.mediano_trozos === 0);
  } else if (nombre === 'mtu23') {
    r.mtu_A = A.win.bleInterface._mtuByDevice && Array.from(A.win.bleInterface._mtuByDevice.values()).join(',');
    chk('chico_por_el_canal', r.por_canal_A === 1 && r.mediano_trozos === 0);
  } else if (nombre === 'canal_falla') {
    chk('se_intento', r.ofertas === 1 && r.canales_abiertos_B === 1);
    chk('llego_en_trozos', r.por_canal_A === 0 && r.mediano_trozos > 10);
    r.B_libre = !l2B.busy && !l2B.incoming.size; r.cancelaciones_B = nB.stats.l2pCancels || 0;
    chk('B_no_se_queda_esperando', r.B_libre && r.cancelaciones_B >= 1);
    const x2 = await send(300000, 17, 'otro.bin');
    r.segundo_llega_s = x2.s; r.ofertas_despues = offers();
    chk('segundo_directo_en_trozos', x2.s !== null && r.ofertas_despues === 1 && chunksOf(x2.id) > 10);
  } else {
    chk('ni_se_ofrece', !r.B_lo_anuncia && r.ofertas === 0 && r.canales_abiertos_B === 0);
    chk('llego_en_trozos', r.mediano_trozos > 10);
  }
  const errs = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 3);
  chk('sin_errores', !errs.length); if (errs.length) r.errores = errs;
  r.diag = logs.filter((l) => /\[L2\]/.test(l)).map((l) => l.replace(/ (log|warn): /, ' ').substring(0, 150)).slice(0, 6);
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  try { A.win.close(); B.win.close(); } catch (e) {}
  return r;
}

(async () => {
  const WD = { wifiDirect: true };
  const casos = [['rapido', {}, {}], ['cortado', { l2CutAt: 0.6 }, {}], ['mtu23', { mtu23After: true }, {}], ['canal_falla', { l2pFail: true }, {}], ['otro_no', {}, { noL2Payload: true }],
    ['dos_seguidas', {}, {}], ['cruzadas', {}, {}], ['bt_apagado', { l2Apagado: true }, { l2Apagado: true }],
    ['sin_medidas', WD, WD], ['mide_mas', Object.assign({ medidas: [800, 100] }, WD), WD], ['mide_menos', Object.assign({ medidas: [100, 800] }, WD), WD],
    ['mide_mas_falla', Object.assign({ medidas: [800, 100], l2pFail: true }, WD), WD]].filter((c) => !solo || c[0] === solo);
  const res = [];
  for (const c of casos) {
    let r;
    try { r = await caso(c[0], c[1], c[2]); } catch (e) { r = { caso: c[0], resultado: 'FALLO', error: String(e && e.message) }; }
    console.log('L2MEDIANO_CASO ' + JSON.stringify(r));
    res.push(r);
  }
  const ok = res.every((r) => r.resultado === 'OK');
  console.log('L2MEDIANO ' + JSON.stringify({ prueba: 'l2mediano', build: path.basename(buildDir), resultado: ok ? 'OK' : 'FALLO', casos: res.map((r) => r.caso + ':' + r.resultado).join(' ') }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
