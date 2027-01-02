// C1 «un solo decisor» (CALIDAD_CAMINOS.md §11; CAMBIO_CAMINOS_PLAN E3 (b) «lo que faltaba»; 07-12): los ~11 sitios que aún decidían el
// camino POR FUERA de `elegir()` (src/core/ruta/elegir.js) le preguntan a él (o a una función de su módulo), con el mismo comportamiento que
// probaban sus pruebas; Wi-Fi Direct y puente son caminos de `elegir()`; y AREAS 🔴 3: con quien solo tiene internet PRESTADO, internet (doble
// salto) va al final: Wi-Fi local (regla 1, siempre primero) → Bluetooth → Jump por Bluetooth → … → internet.
// Cada bloque compara la COPIA LITERAL de la regla vieja de ese sitio con lo que decide ahora el mando (igual en todos los casos) y mira la
// fuente (el sitio ya no decide solo). «Roja antes»: node mandounico.js builds/antes.
//  U1 calls._link (llamada)               U2 calidad.alternativa          U3 reglaP3 (ble_link_view y wifi_direct) + 🔴3 «prestado»
//  U4 wifi_direct.planFor (WD vs internet) U5 l2_fast.fasterThanWd (L2CAP vs WD)
//  U6 «internet lleva este archivo» (antes filesOk/mailboxFilesOk en 6 sitios de 5 archivos)   U7 velocidad propia de upgradeLinks
//  W  Wi-Fi Direct y puente como caminos de elegir()      R3 🔴3 en el resolvedor y el envío      K  vectores del gemelo Kotlin (EstRegla)
// Uso: node mandounico.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');

(async () => {
  const r = { prueba: 'mandounico' };
  const fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
  const src = (f) => fs.readFileSync(path.join(buildDir, 'src', f), 'utf8');
  const cuerpo = (s, desde, n) => { const i = s.indexOf(desde); return i < 0 ? '' : s.slice(i, i + (n || 2500)); };
  const noop = () => {};
  global.window = global.window || global; global.window.addEventListener = global.window.addEventListener || noop; global.window.dispatchEvent = global.window.dispatchEvent || (() => true);
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}
  const olog = console.log, owarn = console.warn; const logs = [];
  const callar = () => { console.log = (...a) => logs.push(a.join(' ')); console.warn = console.log; };
  const hablar = () => { console.log = olog; console.warn = owarn; };
  const E = await importSrc('core/ruta/elegir.js');
  const bloque = async (k, fn) => { callar(); try { await fn(); } catch (e) { ok(k + '_error', false, e && e.stack); } finally { hablar(); } };
  const NX = 'nxbbbbbbbb', MAC = 'AA:BB:CC:DD:EE:01';

  // ---- U1: calls._link (antes: su propio orden lan > p2p > Bluetooth > internet; preferBle salta el Wi-Fi si hay Bluetooth) ----
  await bloque('U1', async () => {
    const { Calls } = await importSrc('ui/calls.js');
    const viejo = (f) => { const wifi = f.reach && f.up; if (wifi && !(f.pref && f.bt)) return 'lan'; if (f.p2p) return 'p2p'; if (f.bt) return 'bt'; if (f.net) return 'net'; return null; };
    const difs = [];
    for (let m = 0; m < 64; m++) {
      const f = { reach: !!(m & 1), up: !!(m & 2), p2p: !!(m & 4), bt: !!(m & 8), net: !!(m & 16), pref: !!(m & 32) };
      const fake = { ble: { _bleReadyFor: () => (f.bt ? MAC : null), lan: { quality: () => ({ up: f.up }), canReach: () => f.reach }, net: { canReach: () => f.net } }, p2p: { ready: () => f.p2p } };
      const l = Calls.prototype._link.call(fake, NX, f.pref), c = l == null ? null : /^lan:/.test(l) ? 'lan' : /^p2p:/.test(l) ? 'p2p' : /^net:/.test(l) ? 'net' : l === MAC ? 'bt' : '?' + l;
      if (c !== viejo(f)) difs.push(JSON.stringify(f) + ' app=' + c + ' viejo=' + viejo(f));
    }
    ok('U1_llamada_igual', !difs.length, difs.slice(0, 3).join(' | '));
    ok('U1_llamada_pregunta_a_elegir', /elegir\(/.test(cuerpo(src('ui/calls.js'), '_link(nx, preferBle, sinLan) {', 1400)) && Array.isArray(E.ORDEN_LLAMADA) && E.ordenCaminos('call').join() === E.ORDEN_LLAMADA.join());
  });

  // ---- U2: calidad.alternativa (antes: su propio bucle sobre ORDEN_ALT) ----
  await bloque('U2', async () => {
    const C = await importSrc('core/ruta/calidad.js');
    const CAM = ['lan', 'ble', 'p2p', 'net', 'wd', 'gw', 'jump'];
    const viejo = (mias, suyas, sin) => { for (const c of ['lan', 'ble', 'p2p', 'net', 'wd', 'gw']) { if (c === sin || mias.indexOf(c) < 0) continue; if (suyas && suyas.indexOf(c) < 0) continue; return c; } return null; };
    const sub = (m) => CAM.filter((c, i) => m & (1 << i));
    const difs = [];
    for (let a = 0; a < 128; a += 3) for (let b = -1; b < 128; b += 5) for (const sin of [undefined, 'lan', 'ble', 'net', 'gw']) {
      const mias = sub(a), suyas = b < 0 ? null : sub(b), v = viejo(mias, suyas, sin), n = C.alternativa(mias, suyas, sin);
      if (v !== n) difs.push(mias + '/' + suyas + '/' + sin + ' viejo=' + v + ' nuevo=' + n);
    }
    ok('U2_alternativa_igual', !difs.length, difs.slice(0, 3).join(' | '));
    ok('U2_alternativa_pregunta_a_elegir', /elegir\(/.test(cuerpo(src('core/ruta/calidad.js'), 'export function alternativa', 700)) && !/ORDEN_ALT\[i\]/.test(src('core/ruta/calidad.js')));
  });

  // ---- U3: reglaP3 (ble_link_view._linkWants y wifi_direct.planFor) vive en el módulo de elegir(); 🔴3: «él prestado» ----
  await bloque('U3', async () => {
    const CL = await importSrc('ui/calidad_live.js');
    ok('U3_regla_en_elegir', typeof E.reglaP3 === 'function' && CL.reglaP3 === E.reglaP3 && CL.estLleno === E.estLleno);
    const n = Date.now(), lleno = { v: 1, i: 'd', l: 6, t: n }, llenoPrestado = { v: 1, i: 'p', l: 6, t: n }, bajaPrestado = { v: 1, i: 'p', l: 1, b: 1, t: n };
    const R = E.reglaP3 || CL.reglaP3;
    // con él PRESTADO, su «internet» es doble salto (relé → su puente → Bluetooth → él): no cuenta como el internet que lo lleva
    ok('U3_prestado_pide_bt', R(null, lleno, { netOk: true }).pedirBt === false && R(null, llenoPrestado, { netOk: true }).pedirBt === true &&
      R(null, bajaPrestado, { netOk: true }).wd === true && R(null, { v: 1, i: 'd', l: 1, b: 1, t: n }, { netOk: true }).wd === false);
    const lv = src('ui/ble_link_view.js'), wdj = src('ui/wifi_direct.js');
    ok('U3_sitios_preguntan_al_modulo', /import \{[^}]*reglaP3[^}]*\} from '\.\.\/core\/ruta\/elegir\.js'/.test(lv) && !/from '\.\/calidad_live\.js'; \/\/ P3/.test(wdj) && !/reglaP3\(/.test(wdj));
    // _linkWants real: él lleno y PRESTADO con internet → sí se le pide el enlace (Bluetooth antes que internet de doble salto)
    const { BLE_LINK_VIEW_METHODS } = await importSrc('ui/ble_link_view.js');
    const ests = { nxllllllll: lleno, nxpppppppp: llenoPrestado };
    const fake = Object.assign({}, BLE_LINK_VIEW_METHODS, { _cameraBlePaused: false, isDummyMode: false, _activeChatDeviceId: null, calls: null,
      getBLEContacts: () => [{ nexoId: 'nxllllllll' }, { nexoId: 'nxpppppppp' }], _bleReadyFor: () => null, _hasActiveFileTransfer: () => false,
      _linkPending: () => true, _linkManualAt: new Map(), _linkAliveAt: new Map(), _linkExtra: new Map(), _linkPass: new Map(), _linkMacs: () => new Map(),
      calidad: { estDe: (x) => ests[x] || null }, net: { canReach: () => true } });
    const quien = fake._linkWants().map((w) => w.nx).join(',');
    ok('U3_linkwants_prestado', quien === 'nxpppppppp', quien);
  });

  // ---- U4: wifi_direct.planFor (antes: wdPlan + reglaP3 dentro de wifi_direct) → elegir(file) con wd y net ----
  await bloque('U4', async () => {
    const W = await importSrc('ui/wifi_direct.js');
    ok('U4_reglas_en_elegir', typeof E.wdPlan === 'function' && W.wdPlan === E.wdPlan && W.wdSlowSetup === E.wdSlowSetup);
    const T = (bytes, kbps, setup, est) => E.elegir({ net: true, wd: true, tiempo: { bytes, netKbps: kbps, wdSetupS: setup }, est: est || null }, 'file');
    const n = Date.now(), baja = { v: 1, i: 'd', l: 1, b: 1, t: n };
    const a = T(4000000, 30, null), b = T(4000000, 2000, null), c = T(4000000, 30, null, { mio: baja }), d = T(4000000, 30, null, { suyo: Object.assign({}, baja, { i: 'p' }) });
    ok('U4_elegir_wd_antes_si_llega_antes', a.orden[0] === 'wd' && !!a.plan && a.plan.use === true && b.orden[0] === 'net' && c.orden[0] === 'net' && /batería/.test(c.motivo) && d.orden[0] === 'wd',
      JSON.stringify([a, b, c, d].map((x) => x && x.orden)));
    // la app real: planFor con un doble de lo demás da lo que decide elegir (y la batería baja, por internet, como antes)
    const mkWd = (kbps, est) => {
      window.NEXO_recentSpeed = () => kbps; window.NEXO_recentConnect = () => null;
      const bl = { localNexoId: 'nxaaaaaaaa', _macToNexoId: new Map([['aabbccddee01', NX]]), _bleReadyFor: () => MAC, _getDeviceState: () => ({ state: 'ready_to_chat' }),
        calidad: { miEst: () => (est && est.mio) || null, estDe: () => (est && est.suyo) || null } };
      const w = new W.WifiDirect(bl); w.status = { supported: true, wifiOn: true, granted: true }; w._statusAt = Date.now(); w.peers.add(NX); w.supported = () => true;
      return w;
    };
    const p1 = mkWd(30).planFor(NX, 4000000), p2 = mkWd(5000).planFor(NX, 4000000), p3 = mkWd(30, { mio: baja }).planFor(NX, 4000000);
    ok('U4_planfor_igual', !!p1 && p1.use === true && p1.dev === MAC && !!p2 && p2.use === false && p3 === null, JSON.stringify([p1, p2, p3]));
    ok('U4_planfor_pregunta_a_elegir', /elegir\(/.test(cuerpo(wdj(), 'planFor(nexoId, bytes) {', 2200)) && !/wdPlan\(bytes, kbps/.test(wdj()));
    function wdj() { return src('ui/wifi_direct.js'); }
  });

  // ---- U5: l2_fast.fasterThanWd (antes: l2BeatsWd suelto) → elegir(file) con ble (canal rápido) y wd ----
  await bloque('U5', async () => {
    const L = await importSrc('ui/l2_fast.js');
    ok('U5_regla_en_elegir', typeof E.l2BeatsWd === 'function' && L.l2BeatsWd === E.l2BeatsWd);
    const F = (vel) => E.elegir({ ble: true, wd: true, l2: true, vel }, 'file').orden[0];
    ok('U5_wd_antes_que_ble_salvo_l2_medido', F(undefined) === 'wd' && F({ l2: 900, wd: 300 }) === 'ble' && F({ l2: 330, wd: 300 }) === 'wd' && F({ l2: 900 }) === 'wd' &&
      E.elegir({ ble: true, wd: true, vel: { l2: 900, wd: 300 } }, 'file').orden[0] === 'wd'); // sin canal rápido para ESTE archivo, el Bluetooth en trozos no gana
    window.NEXO_recentSpeed = (k) => (k === 'l2' ? 900 : 300);
    const lf = new L.L2Fast({ _macToNexoId: new Map() }); const si = lf.fasterThanWd(MAC);
    window.NEXO_recentSpeed = (k) => (k === 'l2' ? 300 : 900); const no = lf.fasterThanWd(MAC);
    ok('U5_faster_igual', si === true && no === false);
    ok('U5_faster_pregunta_a_elegir', /elegir\(/.test(cuerpo(src('ui/l2_fast.js'), 'fasterThanWd(deviceId) {', 900)));
  });

  // ---- U6: «¿lleva internet ESTE archivo?» (antes: filesOk || mailboxFilesOk… repetido en 6 sitios de 5 archivos) ----
  await bloque('U6', async () => {
    ok('U6_funcion_en_elegir', typeof E.internetLlevaArchivo === 'function');
    const TOPE = 56000000, difs = [];
    const viejoLen = (f) => !!(f.filesOk || (f.buzon && f.len <= TOPE));      // ble_blobs, ble_ack.upgradeLinks, ble_ack_files (×2)
    const viejoSinLen = (f) => !!(f.filesOk || f.buzon);                      // ble_ack_resume, chat_stream_path (buzón sin tamaño)
    for (let m = 0; m < 4; m++) for (const len of [10, TOPE, TOPE + 1]) {
      const f = { filesOk: !!(m & 1), buzon: !!(m & 2), len };
      if (E.internetLlevaArchivo && E.internetLlevaArchivo({ filesOk: f.filesOk, buzonArchivos: f.buzon, len, tope: TOPE }) !== viejoLen(f)) difs.push('len ' + JSON.stringify(f));
      if (E.internetLlevaArchivo && E.internetLlevaArchivo({ filesOk: f.filesOk, buzonArchivos: f.buzon }) !== viejoSinLen(f)) difs.push('sin len ' + JSON.stringify(f));
    }
    ok('U6_igual', !!E.internetLlevaArchivo && !difs.length, difs.join(' | '));
    const sitios = ['ui/ble_blobs.js', 'ui/ble_relay.js', 'ui/ble_ack.js', 'ui/ble_ack_files.js', 'ui/ble_ack_resume.js', 'ui/chat_stream_path.js'];
    const sueltos = sitios.filter((f) => /\.filesOk\(/.test(src(f)));
    const sh = src('ui/ble_ack_shared.js');
    ok('U6_sitios_preguntan_al_modulo', !sueltos.length && /internetLlevaArchivo\(/.test(sh), 'deciden solos: ' + sueltos.join(', '));
  });

  // ---- U7: la velocidad propia de upgradeLinks (Bluetooth medido en ESE envío contra internet) ----
  await bloque('U7', async () => {
    ok('U7_funcion_en_elegir', typeof E.subirArchivo === 'function');
    const viejo = (dest, fits, el, done) => { if (dest === 'lan') return 'lan'; if (dest !== 'net') return null; if (!fits) return null; const rate = el > 0 ? done / (el / 1000) : 0; if (el < 8000 || rate >= 12000) return null; return 'net'; };
    const difs = [];
    for (const dest of ['lan', 'net', 'ble', undefined]) for (const fits of [true, false]) for (const el of [0, 7999, 8000, 20000]) for (const done of [0, 50000, 96000, 500000]) {
      const v = viejo(dest, fits, el, done), nn = E.subirArchivo ? E.subirArchivo(dest, { netArchivo: fits, ms: el, hecho: done }) : 'X';
      if (v !== nn) difs.push([dest, fits, el, done, v, nn].join('/'));
    }
    ok('U7_igual', !difs.length, difs.slice(0, 4).join(' | '));
    const up = cuerpo(src('ui/ble_ack.js'), 'upgradeLinks(nexoId, why) {', 3500);
    ok('U7_upgrade_pregunta_a_elegir', /subirArchivo\(/.test(up) && !/UPGRADE_NET_RATE\)/.test(up) && !/rate >= UPGRADE_NET_RATE/.test(up));
  });

  // ---- W: Wi-Fi Direct y puente, caminos de elegir() ----
  await bloque('W', async () => {
    // B.2.10 (07-12): con los caminos nuevos (Wi-Fi Aware delante de Wi-Fi Direct, RFCOMM delante de los trozos, punto de acceso de reserva)
    ok('W_orden_archivo_wd_antes_que_ble', E.ordenCaminos('file').join() === 'lan,net,p2p,aware,wd,rf,ble,hs,gw' && E.ordenCaminos('text').join() === 'lan,ble,p2p,net,wd,gw', E.ordenCaminos('file').join());
    const g = E.elegir({ gw: true, ble: false }, 'text'), g2 = E.elegir({ gw: true, wd: true }, 'file'), g3 = E.elegir({ gw: true, ble: true }, 'file');
    ok('W_puente_es_camino', g.carril === 'gw' && g.orden.join() === 'gw' && g2.orden.join() === 'wd,gw' && g3.orden.join() === 'ble,gw' && g.sit === 'S7', JSON.stringify([g, g2, g3]));
    ok('W_archivo_que_no_va_por_internet', E.elegir({ net: true, ble: true, netArchivo: false }, 'file').orden.join() === 'ble' && E.elegir({ gw: true, netArchivo: false }, 'file').carril !== 'gw');
    // el resolvedor de la app: yo solo con internet PRESTADO (puente) → carril «gw», el enlace sigue siendo net:, y la línea CAMB dice GW
    const { bleStartup } = await importSrc('ui/ble_startup.js');
    const b = Object.assign({}, bleStartup, { _deviceStates: new Map(), _macToNexoId: new Map(), _nexoIdToMac: new Map(), connectedDevices: new Map(), foundDevices: new Map(),
      _macOfOther: () => false, _bleReadyFor: () => null, lan: { canReach: () => false }, net: { canReach: () => true, gwOnly: () => true }, calidad: null });
    const ru = b._rutaElegir(NX, 'text');
    ok('W_resolvedor_puente', ru.e.carril === 'gw' && ru.id === 'net:' + NX && b._resolveDeviceIdForNexoId(NX) === 'net:' + NX, JSON.stringify(ru.e));
    ok('W_relay_archivo_pregunta_a_elegir', /netArchivo/.test(cuerpo(src('ui/ble_relay.js'), 'nextHop(dst, opts) {', 1500)));
  });

  // ---- R3: AREAS 🔴 3 — con quien solo tiene internet PRESTADO, internet (doble salto) al final ----
  await bloque('R3', async () => {
    const EP = (h, t) => E.elegir(Object.assign({ elPrestado: true }, h), t);
    ok('R3_puro', EP({ ble: true, net: true }, 'file').orden.join() === 'ble,net' && EP({ lan: true, ble: true, net: true }, 'file').carril === 'lan' &&
      EP({ net: true, jump: true, jumpBt: true }, 'text').carril === 'jump' && EP({ net: true, jump: true }, 'text').carril === 'net' &&
      E.elegir({ ble: true, net: true }, 'file').carril === 'net' && E.elegir({ net: true, jump: true, jumpBt: true }, 'text').carril === 'net' &&
      EP({ wd: true, net: true, tiempo: { bytes: 4000000, netKbps: 5000 } }, 'file').orden[0] === 'wd' &&
      EP({ ble: true, net: true, malo: { ble: true } }, 'text').carril === 'net' && /prestado/.test(EP({ ble: true, net: true }, 'file').motivo));
    const { bleStartup } = await importSrc('ui/ble_startup.js');
    const mk = (prest, ble) => {
      const b = Object.assign({}, bleStartup, { _deviceStates: new Map(), _macToNexoId: new Map(), _nexoIdToMac: new Map(), connectedDevices: new Map(), foundDevices: new Map(), _macOfOther: () => false,
        _bleReadyFor: () => (ble ? MAC : null), lan: { canReach: () => false }, net: { canReach: () => true, gwOnly: () => false, elPrestado: () => prest }, calidad: null });
      b._deviceStates.set(MAC, { state: 'ready_to_chat', since: Date.now() - 5000 });
      return b;
    };
    const fA = mk(true, true)._resolveDeviceIdForNexoId(NX, true), fB = mk(false, true)._resolveDeviceIdForNexoId(NX, true);
    const j = mk(true, false)._rutaElegir(NX, 'text', { jump: true, jumpBt: true, buzon: true }), j2 = mk(false, false)._rutaElegir(NX, 'text', { jump: true, jumpBt: true, buzon: true });
    ok('R3_resolvedor', fA === MAC && fB === 'net:' + NX && j.e.carril === 'jump' && j2.e.carril === 'net', JSON.stringify({ fA, fB, j: j.e, j2: j2.e }));
    // el que solo dice su «est» (i = 'p'), sin la bandera del internet: también cuenta
    const b3 = mk(false, true); b3.calidad = { estDe: () => ({ v: 1, i: 'p', l: 2, t: Date.now() }), malo: () => false };
    ok('R3_por_su_est', b3._resolveDeviceIdForNexoId(NX, true) === MAC);
    const sd = src('ui/ble_send.js');
    ok('R3_envio_da_jump_local', /jumpBt:/.test(cuerpo(sd, 'var relayHop = self.relay', 900)));
  });

  // ---- K: el gemelo Kotlin (EstRegla.kt) usa los mismos vectores, con «prestado» ----
  await bloque('K', async () => {
    const v = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vectores', 'regla_p3.json'), 'utf8'));
    const pr = v.casos.filter((c) => c.suyo && c.suyo.i === 'p');
    ok('K_vectores_prestado', pr.length >= 2 && pr.some((c) => c.pedirBt === true && c.netOk === true && c.enlace === false), pr.length);
    const kt = fs.readFileSync(path.join(__dirname, '..', '..', 'plugins', 'nexo-ble', 'android', 'src', 'main', 'java', 'com', 'nexo', 'ble', 'EstRegla.kt'), 'utf8');
    const tk = fs.readFileSync(path.join(__dirname, '..', 'kotlin', 'src', 'test', 'kotlin', 'EstReglaTest.kt'), 'utf8');
    ok('K_kotlin_prestado', /prestado/.test(kt) && /optString\("i"/.test(tk));
  });

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('MANDOUNICO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('MANDOUNICO {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 600) + '"}'); process.exit(1); });
