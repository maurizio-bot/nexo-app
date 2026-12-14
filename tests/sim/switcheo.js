// Grande 17 «switcheo central» (docs/diseños_grandes/17.md). E1 = SOLO MEDIR (§1 «falta medir»: tiempo del cambio, rebotes, lo repetido):
// cada uno de los 4 ejecutores de hoy del cambio de camino deja UNA línea v2 `CAMB ej=…` (diag_v2.cambioCamino, vía _notaCamb) con el
// id corto, el contacto (4 últimos), el camino de → a, la causa (o «?»), el % confirmado si es archivo y si siguió desde lo confirmado
// (desde=ro, M1b), de cero (desde=cero) o en el mismo envío (desde=sigue); y la ficha del diagnóstico lleva C10 (cambios por causa y par).
//  M1a relink: un texto esperando su ✓ pasa del Wi-Fi caído al Bluetooth → CAMB ej=relink de=WL cam=BT causa=wl_caido tipo=texto
//  M1b _restartStream: un archivo al 40 % que sigue por el Wi-Fi con quien entiende seguir → ej=restart de=BT cam=WL pct=40 desde=ro
//  M1c ChatStream.useLink: un envío pasa de un enlace Bluetooth cerrado al que queda → ej=uselink desde=sigue causa=enlace_cerrado
//  M1d _upgradeQueued: un archivo en la cola del Bluetooth sale por el Wi-Fi listo → ej=cola de=BT cam=WL causa=subida:wl_listo
//  M1e resumen C10 (diag_v2.resumenCambios + compose.armarDiag): «C10 cambios=N causa:… par:…» en la ficha; el CAMB de elegir() no cuenta
// Contraprueba: sin la línea en un ejecutor (o sin C10) → FALLO. No cambia conducta: los mismos movimientos de antes (M1x_sin_cambio).
// Uso: node switcheo.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const r = { prueba: 'switcheo', build: path.basename(buildDir) }, fallos = [];
const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info != null ? ' ' + String(info).slice(0, 300) : '')); };
const logs = [];
const fin = () => { r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK'; try { fs.writeFileSync(path.join(__dirname, 'last_logs_switcheo.txt'), logs.join('\n')); } catch (e) {} console.log('SWITCHEO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0); };

const NX = 'nx0d1a2b3c', MAC = 'aabbccddeeff', MAC2 = '112233445566';
const camb = (vistas, ej) => vistas.filter((l) => new RegExp('\\bCAMB ej=' + ej + ' ').test(l));

async function m1() {
  const noop = () => {};
  global.window = global; global.window.addEventListener = global.window.addEventListener || noop; global.window.removeEventListener = global.window.removeEventListener || noop;
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible', hidden: false };
  const log0 = console.log, warn0 = console.warn, vistas = [];
  console.log = (...a) => { const l = a.map(String).join(' '); vistas.push(l); logs.push(l); }; console.warn = (...a) => logs.push('W ' + a.map(String).join(' '));
  try {
    const { BleAckSystem } = await importSrc('ui/ble_ack.js');
    const { ChatStream } = await importSrc('ui/chat_stream.js');
    const { ackFiles } = await importSrc('ui/ble_ack_files.js');
    const dv2 = await importSrc('core/ruta/diag_v2.js');
    const { armarDiag } = await importSrc('core/diag/compose.js');
    const mk = () => { const a = Object.create(BleAckSystem.prototype); a.pendingAcks = new Map(); a.receivedAcks = new Set(); a.maxReceivedAcks = 500; a.maxRetries = 5; a._dispatchStatus = noop; a._dispatchFileProgress = noop; a.ble = { _macToNexoId: new Map([[MAC, NX], [MAC2, NX]]) }; a.outgoingStreams = new Map(); return a; };

    // M1a relink (texto)
    const a1 = mk();
    a1.pendingAcks.set('msg_m1a_abcdefgh', { msgId: 'msg_m1a_abcdefgh', deviceId: 'lan:' + NX, retries: 0 });
    a1.relink('lan:' + NX, MAC, { causa: 'wl_caido' });
    const l1 = camb(vistas, 'relink');
    ok('M1a_sin_cambio_texto_pasa_al_bt', a1.pendingAcks.get('msg_m1a_abcdefgh').deviceId === MAC);
    ok('M1a_relink_linea', l1.length === 1 && / ctc=…2b3c /.test(l1[0]) && / id=abcdefgh /.test(l1[0]) && / de=WL cam=BT /.test(l1[0]) && / causa=wl_caido /.test(l1[0]) && / tipo=texto/.test(l1[0]), l1.join(' | ') || 'sin línea');
    // sin causa conocida → «?»
    const a1b = mk();
    a1b.pendingAcks.set('msg_m1a2_zzzzzzzz', { msgId: 'msg_m1a2_zzzzzzzz', deviceId: MAC, retries: 0 });
    a1b.relink(MAC, 'net:' + NX);
    const l1b = camb(vistas, 'relink').filter((l) => / id=zzzzzzzz /.test(l));
    ok('M1a_causa_desconocida', l1b.length === 1 && / causa=\? /.test(l1b[0]) && / de=BT cam=NET /.test(l1b[0]), l1b.join(' | ') || 'sin línea');

    // M1b _restartStream: archivo al 40 % con quien entiende seguir (md bit 3)
    const a2 = mk();
    a2._contactOf = () => ({ md: 4 });
    const content = 'A'.repeat(10000);
    const st = { type: 'file', content: content, meta: { type: 'file' }, deviceId: MAC, att: 1, _dn: NX, resolve: noop, reject: noop, abort: noop,
      ackedChars: () => 4000, pctDone: () => 40 };
    a2.outgoingStreams.set('f_m1b_12345678', st);
    try { a2._restartStream(st, 'f_m1b_12345678', 'lan:' + NX, false, 'subida:wl_listo'); } catch (e) { logs.push('restart lanza ' + e.message); }
    const ns = a2.outgoingStreams.get('f_m1b_12345678');
    ok('M1b_sin_cambio_sigue_desde_ro', !!ns && ns !== st && ns._roff === 4000, ns && ns._roff);
    try { if (ns) ns.abort(); } catch (e) {}
    const l2 = camb(vistas, 'restart');
    ok('M1b_restart_linea', l2.length === 1 && / id=12345678 /.test(l2[0]) && / de=BT cam=WL /.test(l2[0]) && / causa=subida:wl_listo /.test(l2[0]) && / pct=40 /.test(l2[0]) && / desde=ro/.test(l2[0]) && / tipo=archivo/.test(l2[0]), l2.join(' | ') || 'sin línea');

    // M1c useLink
    const a3 = mk();
    const cs = Object.create(ChatStream.prototype);
    Object.assign(cs, { ackSystem: a3, ble: {}, deviceId: MAC2, msgId: 'f_m1c_87654321', type: 'file', content: 'B'.repeat(5000), _dn: NX, chunkSize: 180, windowSize: 4, windowTimeoutMs: 3000, total: 10, windowStart: 5 });
    cs.useLink(MAC, 'enlace_cerrado');
    const l3 = camb(vistas, 'uselink');
    ok('M1c_sin_cambio_usa_el_enlace', cs.deviceId === MAC);
    ok('M1c_uselink_linea', l3.length === 1 && / id=87654321 /.test(l3[0]) && / de=BT cam=BT /.test(l3[0]) && / causa=enlace_cerrado /.test(l3[0]) && / pct=50 /.test(l3[0]) && / desde=sigue/.test(l3[0]), l3.join(' | ') || 'sin línea');

    // M1d _upgradeQueued
    const moved = [];
    const a4 = Object.assign({}, ackFiles, { ble: { net: null }, _resolveNexoId: () => NX, _startQueued: (dev) => moved.push(dev),
      _fileStartQueue: new Map([['f_m1d_aaaabbbb', { deviceId: MAC, data: 'C'.repeat(3000), meta: { type: 'file' }, waiters: [] }]]) });
    a4._upgradeQueued(NX, true, 'Wi-Fi comprobado');
    const l4 = camb(vistas, 'cola');
    ok('M1d_sin_cambio_sale_por_wifi', moved.length === 1 && moved[0] === 'lan:' + NX, moved.join(','));
    ok('M1d_cola_linea', l4.length === 1 && / id=aaaabbbb /.test(l4[0]) && / de=BT cam=WL /.test(l4[0]) && / causa=subida:wl_listo /.test(l4[0]) && / desde=cero/.test(l4[0]), l4.join(' | ') || 'sin línea');

    // ningún dato personal: nunca el NEXO ID entero ni el contenido
    const todas = vistas.filter((l) => /\bCAMB ej=/.test(l));
    ok('M1_sin_datos_personales', todas.length >= 5 && !todas.some((l) => l.indexOf(NX) >= 0 || /AAAA|BBBB|CCCC/.test(l)), todas.join(' | '));

    // M1e C10: resumen por causa y por par; el CAMB de la decisión (sin ej=) no cuenta
    const dec = dv2.linea('CAMB', { ctc: dv2.ctc(NX), cam: 'BT', de: 'WL', tipo: 'gen', causa: 'caida' });
    const res = typeof dv2.resumenCambios === 'function' ? dv2.resumenCambios(todas.concat([dec])) : '';
    ok('M1e_resumen_c10', /^C10 cambios=5 /.test(res) && /causa:[^ ]*wl_caido=1/.test(res) && /par:[^ ]*BT>WL=2/.test(res) && /WL>BT=1/.test(res), res || 'sin resumenCambios');
    const full = ['NEXO diagnóstico', 'NEXO ID x', 'Build 1', '===== ESTADO =====', 'batería 50% ·', '===== SESIÓN ACTUAL ====='].concat(todas).join('\n');
    const d = armarDiag(full, { kind: 'prueba', build: '1' });
    const ficha = d.split('===== EVENTOS v2')[0];
    ok('M1e_c10_en_la_ficha', /\nC10 cambios=5 /.test(ficha), ficha.slice(-400));
    ok('M1e_c10_ninguno_sin_linea', !(typeof dv2.resumenCambios === 'function' && dv2.resumenCambios([dec])));
  } finally { console.log = log0; console.warn = warn0; }
}

(async () => {
  await m1();
  fin();
})().catch((e) => { r.error = String(e && e.stack || e).slice(0, 600); fallos.push('error'); fin(); });
