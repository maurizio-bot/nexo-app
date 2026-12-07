// B.2.10 del contrato de los caminos (dueño 03-12: «todos los caminos, no algunos»; 07-12): Wi-Fi Aware, punto de acceso local
// (LocalOnlyHotspot) y Bluetooth clásico (RFCOMM) como caminos de ARCHIVO de elegir() (src/core/ruta/elegir.js, reglas 1f) y de punta a
// punta (src/ui/caminos_nuevos.js + el embudo ble_ack_files + el nativo simulado en native_mock: caminoHost / caminoSend / caminoCancel).
// «Roja antes»: node caminosnuevos.js builds/antes (sin los caminos nuevos: ni el orden ni los envíos).
//  E (puro) el orden de elegir(): Aware delante de Wi-Fi Direct y del Bluetooth; delante de internet solo si llega claro antes; el canal
//    rápido delante de Aware solo si hoy mide más rápido; RFCOMM delante de los trozos pero detrás del canal rápido; el punto de acceso
//    delante del Bluetooth solo si llega claro antes; con la radio Bluetooth apagada, RFCOMM al final con el Bluetooth.
//  Dos teléfonos, solo Bluetooth entre ellos (un vagón, un festival), un archivo mediano:
//   aware            los dos con Aware y Wi-Fi Direct: va por Aware (ni se monta el grupo de Wi-Fi Direct), llega con ✓✓
//   aware_falla      Aware no se abre: quien recibe no se queda esperando y el archivo va por Wi-Fi Direct (el siguiente de elegir())
//   aware_sin_par    solo uno lo tiene: ni se ofrece; Wi-Fi Direct como siempre
//   rfcomm           sin canal rápido (Android < 10) y los dos con Bluetooth clásico: va por RFCOMM, no en trozos
//   rfcomm_privada   el enlace BLE va con dirección privada (RFCOMM no la encuentra): llega en trozos y el 2.º ya ni lo ofrece (castigo)
//   rfcomm_con_l2    con el canal rápido posible: él primero (más rápido); RFCOMM ni se ofrece
//   hotspot          sin Wi-Fi Direct ni canal rápido, los dos con punto de acceso: 600 KB van por el punto de acceso (claro antes que trozos)
//   hotspot_no_acepta  quien envía no acepta el aviso de Android: llega en trozos y el 2.º ya no lo vuelve a pedir
// Uso: node caminosnuevos.js [dir_build] [--solo=caso]
'use strict';
const fs = require('fs');
const path = require('path');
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

// ---- E: el orden de elegir() (puro) ----
async function puro() {
  const E = await import(pathToFileURL(path.join(buildDir, 'src', 'core', 'ruta', 'elegir.js')).href);
  const o = (h) => E.elegir(h, 'file').orden.join(',');
  const r = { caso: 'E_elegir' }, mal = [], chk = (k, v, info) => { r[k] = v === true; if (v !== true) mal.push(k + (info ? ' ' + info : '')); };
  chk('E1_orden_archivo', E.ordenCaminos('file').join() === 'lan,net,p2p,aware,wd,rf,ble,hs,gw', E.ordenCaminos('file').join());
  chk('E2_aware_antes_que_wd_y_ble', o({ aware: true, wd: true, ble: true }) === 'aware,wd,ble', o({ aware: true, wd: true, ble: true }));
  chk('E3_aware_contra_internet', o({ net: true, aware: true, tiempo: { bytes: 400000, netKbps: 30 } }) === 'aware,net' && o({ net: true, aware: true, tiempo: { bytes: 400000, netKbps: 3000 } }) === 'net,aware');
  chk('E3b_aware_bateria_baja_por_internet', o({ net: true, aware: true, tiempo: { bytes: 4e6, netKbps: 30 }, est: { mio: { b: 1 } } }) === 'net,aware');
  chk('E4_canal_rapido_antes_solo_si_mide_mas', o({ aware: true, ble: true, l2: true }) === 'aware,ble' && o({ aware: true, ble: true, l2: true, vel: { l2: 900, aware: 100 } }) === 'ble,aware');
  chk('E5_rfcomm_antes_que_trozos_y_detras_del_canal_rapido', o({ rf: true, ble: true }) === 'rf,ble' && o({ rf: true, ble: true, l2: true }) === 'ble,rf' && o({ rf: true, ble: true, l2: true, vel: { rf: 900, l2: 300 } }) === 'rf,ble');
  chk('E6_punto_de_acceso_si_llega_claro_antes', o({ hs: true, ble: true, tiempo: { bytes: 600000 } }) === 'hs,ble' && o({ hs: true, ble: true, l2: true, tiempo: { bytes: 600000 } }) === 'ble,hs' && o({ hs: true, rf: true, ble: true, tiempo: { bytes: 100000 } }) === 'rf,ble,hs' && o({ hs: true, ble: true }) === 'ble,hs');
  chk('E7_radio_apagada_rfcomm_al_final', o({ wd: true, rf: true, ble: true, btErr: { causa: 'RADIO_APAGADA', at: 5 }, bleDesde: 1, now: 10 }) === 'wd,ble,rf');
  chk('E8_texto_y_llamada_sin_cambios', E.ordenCaminos('text').join() === 'lan,ble,p2p,net,wd,gw' && E.ordenCaminos('call').join() === 'lan,p2p,ble,net,gw');
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  return r;
}

async function caso(nombre, pA, pB) {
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
  const cnA = A.win.bleInterface.caminos, cnB = B.win.bleInterface.caminos;
  const k = pA.aware ? 'aw' : pA.hotspot ? 'hs' : 'rf';
  await sleep(3000);   // el intercambio de claves (kx) lleva qué caminos tiene cada uno
  if (pA.wifiDirect && pB.wifiDirect) { await waitFor(() => A.win.bleInterface.wifiDirect.peers.has(nxB), 20000); await sleep(3500); }   // el permiso de Wi-Fi Direct se pide ~2,5 s después
  const anuncia = !!(cnA && cnA[k] && cnA[k].peers.has(nxB));
  const has = async (b64) => (await B.win.vaultLoadMessages(idA)).some((m) => m.attachmentPayload === b64 || (m.attachmentRef && nB.files.get(m.attachmentRef) === b64));
  const chunksOf = (id) => air.filter((x) => x.indexOf('"m":"' + id) >= 0).length;
  const offers = () => air.filter((x) => x.indexOf('"type":"yq"') >= 0).length;
  const lastAttId = async () => ((await A.win.vaultLoadMessages(idB)).filter((m) => m.attachmentType).pop() || {}).msgId;
  const send = async (n, kk, name) => { const f = bytes(n, kk); await pickFile(A, new A.win.File([f], name, { type: 'application/octet-stream' })); const s = await waitFor(() => has(f.toString('base64')), 300000); return { s, id: await lastAttId() }; };
  const statusA = (mid) => { const s = A.win.document.querySelector('.message[data-msg-id="' + mid + '"] .msg-status'); return s ? s.className.replace('msg-status status-', '') : null; };
  const r = { caso: nombre, A_lo_tiene: !!(cnA && cnA[k] && cnA[k].supported()), B_lo_anuncia: anuncia };
  const mal = [], chk = (kk, v) => { if (!v) mal.push(kk); };
  const x1 = await send(/^hotspot/.test(nombre) ? 600000 : 400000, 13, 'mediano.bin');
  r.llega_s = x1.s; r.trozos = chunksOf(x1.id); r.ofertas = offers();
  r.por_camino_A = nA.stats['cnSends_' + k] || 0; r.montados_B = nB.stats['cnHosts_' + k] || 0; r.fallos_A = nA.stats['cnFails_' + k] || 0;
  r.grupos_wd_B = nB.stats.wdGroups || 0; r.bytes_wd = nA.stats.wdBytes || 0; r.por_l2_A = nA.stats.l2pSends || 0;
  chk('llega', x1.s !== null);
  await waitFor(() => /delivered|read/.test(statusA(x1.id) || ''), 20000);
  r.estado_A = statusA(x1.id);
  chk('entregado_en_A', /delivered|read/.test(r.estado_A || ''));
  const porEl = r.por_camino_A === 1 && r.trozos === 0;
  const libreB = () => !!cnB && !cnB[k].turno && !cnB[k].incoming.size;
  if (nombre === 'aware') { chk('anuncian', r.A_lo_tiene && anuncia); chk('va_por_aware_sin_grupo_wd', porEl && r.grupos_wd_B === 0 && r.bytes_wd === 0); chk('rapido', x1.s !== null && x1.s < 15); }
  else if (nombre === 'aware_falla') { r.B_libre = libreB(); r.cancelaciones_B = nB.stats.cnCancels || 0; chk('se_intento', r.ofertas === 1 && r.montados_B === 1 && r.fallos_A === 1); chk('B_no_se_queda_esperando', r.B_libre && r.cancelaciones_B >= 1); chk('siguio_por_wifi_direct', r.grupos_wd_B === 1 && r.bytes_wd > 0 && r.trozos === 0); }
  else if (nombre === 'aware_sin_par') { chk('ni_se_ofrece', !anuncia && r.ofertas === 0 && r.montados_B === 0); chk('por_wifi_direct', r.grupos_wd_B === 1 && r.bytes_wd > 0); }
  else if (nombre === 'rfcomm') { chk('anuncian', r.A_lo_tiene && anuncia); chk('va_por_rfcomm', porEl && r.por_l2_A === 0); }
  else if (nombre === 'rfcomm_con_l2') { chk('canal_rapido_primero', r.por_l2_A === 1 && r.ofertas === 0 && r.trozos === 0); }
  else if (nombre === 'hotspot') { chk('anuncian', r.A_lo_tiene && anuncia); chk('va_por_el_punto_de_acceso', porEl); }
  else if (nombre === 'rfcomm_privada' || nombre === 'hotspot_no_acepta') {
    chk('se_intento_y_llego_en_trozos', r.ofertas === 1 && r.fallos_A === 1 && r.por_camino_A === 0 && r.trozos > 10);
    r.B_libre = libreB(); chk('B_no_se_queda_esperando', r.B_libre);
    const x2 = await send(nombre === 'hotspot_no_acepta' ? 600000 : 300000, 17, 'otro.bin');
    r.segundo_llega_s = x2.s; r.ofertas_despues = offers();
    chk('segundo_sin_ofrecer_otra_vez', x2.s !== null && r.ofertas_despues === 1 && chunksOf(x2.id) > 10);
  }
  const errs = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 3);
  chk('sin_errores', !errs.length); if (errs.length) r.errores = errs;
  r.diag = logs.filter((l) => /\[(AWARE|PUNTO-ACCESO|RFCOMM|CAMINOS)\]/.test(l)).map((l) => l.replace(/ (log|warn): /, ' ').substring(0, 160)).slice(0, 6);
  if (process.env.CN_LOGS) fs.writeFileSync(process.env.CN_LOGS + '_' + nombre + '.log', logs.join('\n'));
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  try { A.win.close(); B.win.close(); } catch (e) {}
  return r;
}

(async () => {
  const AW = { aware: true, wifiDirect: true }, RF = { rfcomm: true, noL2: true }, HS = { hotspot: true, noL2: true };
  const casos = [['aware', AW, AW], ['aware_falla', Object.assign({ awFail: true }, AW), AW], ['aware_sin_par', AW, { wifiDirect: true }],
    ['rfcomm', RF, RF], ['rfcomm_privada', Object.assign({ rfPrivada: true }, RF), RF], ['rfcomm_con_l2', { rfcomm: true }, { rfcomm: true }],
    ['hotspot', HS, HS], ['hotspot_no_acepta', Object.assign({ hsDecline: true }, HS), HS]].filter((c) => !solo || c[0] === solo);
  const res = [];
  if (!solo || solo === 'E_elegir') { let r; try { r = await puro(); } catch (e) { r = { caso: 'E_elegir', resultado: 'FALLO', error: String(e && e.message) }; } console.log('CAMINOSNUEVOS_CASO ' + JSON.stringify(r)); res.push(r); }
  for (const c of casos) {
    let r;
    try { r = await caso(c[0], c[1], c[2]); } catch (e) { r = { caso: c[0], resultado: 'FALLO', error: String(e && e.message) }; }
    console.log('CAMINOSNUEVOS_CASO ' + JSON.stringify(r));
    res.push(r);
  }
  const ok = res.every((r) => r.resultado === 'OK');
  console.log('CAMINOSNUEVOS ' + JSON.stringify({ prueba: 'caminosnuevos', build: path.basename(buildDir), resultado: ok ? 'OK' : 'FALLO', casos: res.map((r) => r.caso + ':' + r.resultado).join(' ') }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
