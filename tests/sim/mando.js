// E3 «FALTA (b)» / M11c (06-12): EL MANDO ENTERO A `elegir()` (src/core/ruta/elegir.js). Antes de quitar cada orden viejo se comprueba
// aquí que `elegir()` decide IGUAL en sus casos (todas las combinaciones de caminos listos × calidad mala × tipo), o MEJOR con causa
// medida (cada diferencia, con nombre y porqué). Los «viejos» de abajo son COPIA LITERAL de la lógica que había en cada sitio.
//  P  puro: P1 resolvedor (ble_startup) · P2 _lanDegraded · P3 upgradeLinks · P4 canReach (net_link) · P5 envío sin directo (ble_send)
//     · P6 error tipificado (M9b): RADIO_APAGADA cambia ya, APP_CALLA/MTU_MINIMA esperan, de un enlace anterior o viejo no cuenta
//  I  integración: cada sitio pide la decisión a elegir() (resolvedor, _lanDegraded, upgradeLinks, canReach, envío) y ya no ordena él
//  D  diagnóstico v2: línea CAMB del mando (de→a, causa) una vez por cambio; y «cambio_camino» no salta el primer minuto tras agregar
//     un contacto mientras sus caminos solo SUBEN (ninguno→net→ble); una bajada (lan→ble) en ese minuto sí, y los demás contactos, sí
// Uso: node mando.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');

// ---- VIEJOS (copia de la lógica de antes del 06-12) ----
function viejoResolver(f, kind) { // ble_startup._resolveDeviceIdForNexoId (parte de los caminos listos)
  const orden = [];
  if (f.lan) orden.push('lan');
  if (kind === 'text' && f.ble) orden.push('ble');
  if (f.net) orden.push('net');
  if (f.ble && kind !== 'text') orden.push('ble');
  if (!orden.length) return null;
  if (orden.length > 1) { for (let i = 0; i < orden.length; i++) { if (f.malo[orden[i]]) continue; return orden[i]; } }
  return orden[0];
}
function viejoLanDegraded(f) { return f.net ? 'net' : f.ble ? 'ble' : null; } // ble_links._lanDegraded
function viejoUpgrade(f) { return f.lan ? 'lan' : f.net ? 'net' : null; }      // ble_ack.upgradeLinks (a dónde sube un archivo que va por BT)
function viejoCanReach(g) {                                                    // net_link.canReach (las dos reglas de doble salto)
  if (g.gwOnly && g.bleListo) return false;
  if (g.sirvoPorBt && g.bleListo && g.suInternet !== 'w' && g.suInternet !== 'd') return false;
  return true;
}
function viejoEnvio(f) { return f.directo ? 'directo' : f.jump ? 'jump' : f.buzon ? 'buzon' : 'PAUSADO'; } // ble_send.sendChatMessage

(async () => {
  const r = { prueba: 'mando' };
  const fallos = [], difs = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const E = await importSrc('core/ruta/elegir.js');
  const combos = [];
  for (let m = 0; m < 64; m++) combos.push({ lan: !!(m & 1), ble: !!(m & 2), net: !!(m & 4), malo: { lan: !!(m & 8), ble: !!(m & 16), net: !!(m & 32) } });
  const nom = (f, k) => (k || 'gen') + ' ' + ['lan', 'ble', 'net'].filter((c) => f[c]).map((c) => c + (f.malo[c] ? '(m)' : '')).join('+');

  // P1: el resolvedor, idéntico en las 64 × 3
  const p1 = [];
  combos.forEach((f) => ['text', 'file', undefined].forEach((k) => { const v = viejoResolver(f, k), n = E.elegir(f, k).orden[0] || null; if (v !== n) p1.push(nom(f, k) + ' viejo=' + v + ' nuevo=' + n); }));
  ok('P1_resolvedor_igual', !p1.length, p1.slice(0, 5).join(' | '));

  // P2: _lanDegraded (Wi-Fi degradado → ¿a dónde lo que iba?) = elegir sin el Wi-Fi, lo general. Igual salvo internet MALO con
  // Bluetooth bueno: el viejo lo mandaba a internet igual; elegir lo deja en Bluetooth (causa medida: la calidad de internet es mala).
  const p2 = [];
  combos.forEach((f) => {
    const v = viejoLanDegraded(f), n = E.elegir(Object.assign({}, f, { sin: 'lan' })).orden[0] || null;
    if (v === n) return;
    const esperada = f.net && f.ble && f.malo.net && !f.malo.ble && v === 'net' && n === 'ble';
    if (esperada) { if (difs.indexOf('P2 internet malo, Bluetooth bueno: viejo net, elegir ble') < 0) difs.push('P2 internet malo, Bluetooth bueno: viejo net, elegir ble'); } else p2.push(nom(f) + ' viejo=' + v + ' nuevo=' + n);
  });
  ok('P2_lan_degradado_igual_o_mejor', !p2.length, p2.slice(0, 5).join(' | '));

  // P3: upgradeLinks (un archivo que va por Bluetooth sube a Wi-Fi o internet). elegir(file) con el Bluetooth listo: sube si el 1.º no es
  // el Bluetooth. Diferencias (todas con causa medida): no sube a un camino MALO si hay otro bueno (Wi-Fi malo → internet; destino malo y
  // Bluetooth bueno → se queda).
  const p3 = [];
  combos.filter((f) => f.ble).forEach((f) => {
    const v = viejoUpgrade(f), e = E.elegir(f, 'file').orden[0], n = e === 'ble' ? null : e;
    if (v === n) return;
    const destMalo = v && f.malo[v];
    if (destMalo) { const k = 'P3 destino ' + v + ' MALO: viejo ' + v + ', elegir ' + (n || 'se queda en ble'); if (difs.indexOf(k) < 0) difs.push(k); } else p3.push(nom(f, 'file') + ' viejo=' + v + ' nuevo=' + n);
  });
  ok('P3_upgrade_igual_o_mejor', !p3.length, p3.slice(0, 5).join(' | '));

  // P4: canReach, las dos reglas de doble salto, idénticas
  const p4 = [];
  for (let m = 0; m < 8; m++) ['', 'w', 'd', 'n'].forEach((i) => { const g = { gwOnly: !!(m & 1), bleListo: !!(m & 2), sirvoPorBt: !!(m & 4), suInternet: i || undefined }; if (viejoCanReach(g) !== E.internetCuenta(g)) p4.push(JSON.stringify(g)); });
  ok('P4_canReach_igual', !p4.length, p4.join(' | '));

  // P5: el envío sin camino directo (Jump > buzón > cola), idéntico
  const p5 = [];
  for (let m = 0; m < 8; m++) { const f = { directo: !!(m & 1), jump: !!(m & 2), buzon: !!(m & 4) }; const n = E.elegir({ ble: f.directo, jump: f.jump, buzon: f.buzon }, 'text').carril; const v = viejoEnvio(f); if ((v === 'directo' ? 'ble' : v) !== n) p5.push(JSON.stringify(f) + ' viejo=' + v + ' nuevo=' + n); }
  ok('P5_envio_sin_directo_igual', !p5.length, p5.join(' | '));

  // P6: error tipificado (nuevo: el viejo no lo usaba)
  const now = 1e12, err = (causa, tipo, at) => ({ causa, tipo, at: at === undefined ? now - 1000 : at });
  const base = { lan: false, ble: true, net: true, malo: {}, now, bleDesde: now - 5000 };
  const T = (e, k) => E.elegir(Object.assign({}, base, { btErr: e }), k || 'text');
  ok('P6_radio_apagada_cambia', T(err('RADIO_APAGADA', 'SIN_CAMINO')).orden.join() === 'net,ble' && /RADIO_APAGADA: cambia/.test(T(err('RADIO_APAGADA', 'SIN_CAMINO')).motivo));
  ok('P6_sin_otro_no_quita', E.elegir(Object.assign({}, base, { net: false, btErr: err('RADIO_APAGADA', 'SIN_CAMINO') }), 'text').orden.join() === 'ble');
  ok('P6_app_calla_espera', T(err('APP_CALLA', 'DORMIDO')).orden.join() === 'ble,net' && /APP_CALLA: espera/.test(T(err('APP_CALLA', 'DORMIDO')).motivo));
  ok('P6_mtu_minima_espera', T(err('MTU_MINIMA', 'FALLO')).orden.join() === 'ble,net' && /espera/.test(T(err('MTU_MINIMA', 'FALLO')).motivo));
  ok('P6_sin_avance_lo_lleva_el_enlace', T(err('SIN_AVANCE', 'FALLO')).orden.join() === 'ble,net' && T(err('SIN_AVANCE', 'FALLO')).motivo === '');
  ok('P6_de_enlace_anterior_no_cuenta', T(err('RADIO_APAGADA', 'SIN_CAMINO', now - 9000)).orden.join() === 'ble,net');
  ok('P6_viejo_no_cuenta', E.elegir(Object.assign({}, base, { bleDesde: 0, btErr: err('RADIO_APAGADA', 'SIN_CAMINO', now - E.ERR_VENTANA_MS - 1) }), 'text').orden.join() === 'ble,net');

  // P7 (diag 3302, 11-12 17:24, c95d lan→net→lan→ble): todos «malos» pero el Bluetooth solo EN PRUEBA (no MALO medido) → Bluetooth, no el
  // Wi-Fi medido MALO; todos MALO medido → el de siempre con su motivo; en prueba y otro bueno → el bueno (lo del 06-12 no cambia)
  const p7 = (malo, prueba, k) => E.elegir({ lan: true, ble: true, net: true, malo, prueba }, k || 'text');
  ok('P7_en_prueba_antes_que_malo', p7({ lan: true, net: true }, { ble: true }).orden[0] === 'ble' && p7({ lan: true, net: true }, { ble: true }, 'file').orden[0] === 'ble', p7({ lan: true, net: true }, { ble: true }).orden.join());
  ok('P7_todos_malo_el_de_siempre', p7({ lan: true, ble: true, net: true }, {}).orden[0] === 'lan' && p7({ lan: true, ble: true, net: true }, {}).motivo === 'todos MALO: el de siempre');
  ok('P7_en_prueba_y_otro_bueno', p7({ lan: true }, { ble: true }).orden[0] === 'net' && p7({}, { ble: true }).orden[0] === 'lan');
  const DV = await importSrc('core/ruta/diag_v2.js');
  ok('P7_causa_todos_malos', DV.causaCambio('todos MALO: el de siempre', 'net', ['lan', 'ble', 'net']) === 'todos_malos');

  // ---- I: integración (cada sitio pide a elegir() y ya no ordena él) ----
  const noop = () => {};
  global.window = global.window || global; global.window.addEventListener = global.window.addEventListener || noop; global.window.dispatchEvent = global.window.dispatchEvent || (() => true);
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  const olog = console.log, owarn = console.warn, logs = [];
  console.log = (...a) => logs.push(a.join(' ')); console.warn = console.log;
  try {
    const { bleStartup } = await importSrc('ui/ble_startup.js');
    const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
    const NX = 'nxbbbbbbbb', MAC = 'AA:BB:CC:DD:EE:01';
    const mk = (f) => {
      const b = Object.assign({}, BLE_LINK_METHODS);
      ['_resolveDeviceIdForNexoId', '_resolveFallback', '_rutaHechos', '_bleSinAvanceMs', '_internetCuenta', '_netLlego', '_rutaElegir', '_rutaCamb'].forEach((k) => { b[k] = bleStartup[k]; });
      b._deviceStates = new Map(); b._macToNexoId = new Map(); b._nexoIdToMac = new Map(); b._mtuByDevice = new Map(); b._bleDeadUntil = new Map();
      b.connectedDevices = new Map(); b.foundDevices = new Map(); b._macOfOther = () => false;
      if (f.ble) { b._deviceStates.set(MAC, { state: 'ready_to_chat', since: now - 5000 }); b._macToNexoId.set(MAC, NX); b._mtuByDevice.set(MAC, 517); }
      b.lan = { canReach: () => !!f.lan }; b.net = { canReach: () => !!f.net, online: () => true, gwOnly: () => false, mailboxOk: () => !!f.buzon };
      b.calidad = { malo: (nx, c) => !!(f.malo && f.malo[c]) };
      b.relinks = []; b.ackSystem = { relink: (a, c, o) => b.relinks.push(a + '>' + c + (o && o.keepTooBig ? ' keep' : '')) };
      return b;
    };
    // I1: el resolvedor = elegir en las 64 × 3 (la misma tabla que P1, ahora pasando por el código de la app)
    const i1 = [];
    combos.forEach((f) => ['text', 'file', undefined].forEach((k) => {
      const b = mk(f), d = b._resolveDeviceIdForNexoId(NX, false, k), c = d == null ? null : /^lan/.test(d) ? 'lan' : /^net/.test(d) ? 'net' : 'ble';
      if (c !== viejoResolver(f, k)) i1.push(nom(f, k) + ' app=' + c);
    }));
    ok('I1_resolvedor_por_elegir', !i1.length, i1.slice(0, 5).join(' | '));
    // I2: _lanDegraded pide a elegir (sin Wi-Fi): internet malo + Bluetooth bueno → al Bluetooth
    const b2 = mk({ lan: true, ble: true, net: true, malo: { net: true } }); b2.linkOf = () => 'wifi';
    b2._lanDegraded(NX, true);
    ok('I2_lan_degradado_por_elegir', b2.relinks.join() === 'lan:' + NX + '>' + MAC + ' keep', b2.relinks.join());
    const b2b = mk({ lan: true, ble: true, net: true, malo: {} }); b2b.linkOf = () => 'wifi'; b2b._lanDegraded(NX, true);
    // fusión con la auditoría (hallazgo 5): CADA COSA con el orden de su tipo: los textos en vuelo al Bluetooth (como un texto nuevo) y lo
    // demás a internet (como un archivo nuevo)
    ok('I2_lan_degradado_igual', b2b.relinks.join() === 'lan:' + NX + '>' + MAC + ' keep,lan:' + NX + '>net:' + NX + ' keep', b2b.relinks.join());
    // I3: el código ya no ordena por su cuenta (fuente)
    const src = (f) => fs.readFileSync(path.join(buildDir, 'src', f), 'utf8');
    const st = src('ui/ble_startup.js'), lk = src('ui/ble_links.js'), ack = src('ui/ble_ack.js'), nl = src('net/net_link.js'), sd = src('ui/ble_send.js');
    ok('I3_sin_ordenes_viejos', !/orden\.push\(\['lan'/.test(st) && /_rutaElegir\(/.test(st) && /_relinkPorTipo\(_lanId\(nx\), nx, \{[^}]*sin: 'lan'[^}]*\}\)/.test(lk) && /this\._rutaElegir\(nx, 'text', q\)/.test(lk) &&
      /_rutaElegir\(nx, 'file'/.test(ack) && /internetCuenta\(/.test(st) && !/internetCuenta\(/.test(nl) && !/this\.gwOnly\(\) && this\.ble && typeof this\.ble\._bleReadyFor === 'function' && this\.ble\._bleReadyFor\(nx\)\) return false/.test(nl) &&
      /_rutaElegir\(uuid, 'text'/.test(sd), 'fuente');
    // I4: un error tipificado que manda cambiar mueve lo que iba por el Bluetooth al camino que elige elegir (nexo:ruta:error)
    const b4 = mk({ ble: true, net: true, malo: {} }); b4._btFallos = new Map([[NX, [{ at: Date.now(), causa: 'RADIO_APAGADA', tipo: 'SIN_CAMINO', de: 'radio_apagada' }]]]);
    b4._deviceStates.get(MAC).since = Date.now() - 5000; const res4 = []; b4._resendPendingMessages = (nx) => res4.push(nx); b4._avisar = function (nx, m, ms) { var s = this; return ms == null ? s._resendPendingMessages(nx) : setTimeout(function() { try { s._resendPendingMessages(nx); } catch (e) {} }, ms); }; // 14 E4 L1
    b4._rutaError({ nx: NX, camino: 'ble', error: { causa: 'RADIO_APAGADA', tipo: 'SIN_CAMINO' } });
    ok('I4_error_cambia_ya', b4.relinks.join() === MAC + '>net:' + NX && res4.join() === NX && b4._resolveDeviceIdForNexoId(NX, false, 'text') === 'net:' + NX, b4.relinks.join() + ' / ' + res4.join());
    // I5 (diag 3302): los hechos separan la prueba del Bluetooth de su MALO medido y la decisión toma el Bluetooth en prueba
    const b7 = mk({ lan: true, ble: true, net: true, malo: { lan: true, net: true } }), enPr = true;
    b7.calidad = { malo: (nx, c, op) => (c === 'ble' ? !(op && op.sinPrueba) && enPr : c === 'lan' || c === 'net'), _enPruebaBle: () => enPr };
    const h7 = b7._rutaHechos(NX), d7 = b7._resolveDeviceIdForNexoId(NX, false, 'text');
    ok('I5_prueba_aparte_en_hechos', h7.malo.ble === false && !!(h7.prueba && h7.prueba.ble) && d7 === MAC, JSON.stringify(h7.malo) + " " + d7);
    // I6 (Grande 14 E2, cond. 5 del validador): los hechos marcan el Bluetooth SIN PROBAR (enlace del contacto con clave sin `proven` de S4);
    // probado o sin clave (primer contacto, TOFU) no; con clave y SIN foto del enlace todavía (arranque): sin probar (cond. 7 del validador ad4e595)
    const mac6 = MAC.replace(/:/g, '').toLowerCase(), b6 = (pv, key, foto) => { const b = mk({ ble: true, net: true, malo: {} }); b._contactKey = () => key;
      b._linkView = new Map(foto ? [[NX, { nx: NX, state: 'LISTO', all: ['c:' + mac6 + '|LISTO|247|1' + (pv ? '|1' : '|0')] }]] : []); return b._rutaHechos(NX); };
    const s6a = b6(false, 'k', true), s6b = b6(true, 'k', true), s6c = b6(false, null, true), s6d = b6(false, 'k', false);
    ok('I6_sin_probar_en_hechos', !!(s6a.sinProbar && s6a.sinProbar.ble) && !(s6b.sinProbar && s6b.sinProbar.ble) && !(s6c.sinProbar && s6c.sinProbar.ble) && !!(s6d.sinProbar && s6d.sinProbar.ble),
      JSON.stringify([s6a.sinProbar, s6b.sinProbar, s6c.sinProbar, s6d.sinProbar]));
    const b6e = mk({ ble: true, net: true, malo: {} }); b6e._contactKey = () => 'k'; b6e._linkView = new Map();
    ok('I6b_con_clave_sin_foto_no_ble_primero', b6e._resolveDeviceIdForNexoId(NX, false, 'text') !== MAC, String(b6e._resolveDeviceIdForNexoId(NX, false, 'text')));
    // I7 (Grande 14 E2, CAMBIOS (1) a38bf0a): con datos de pago, lo que salió por el Bluetooth sin ✓ pasado sinAckMs llena h.sinAvance y
    // elegir() sube a internet (archivo y texto); recién salido (sin pasar el plazo), el Bluetooth sigue primero para el texto
    const b7p = (hace) => { const b = mk({ ble: true, net: true, malo: {} }); b.net._metered = true;
      b.ackSystem.pendingAcks = new Map([['m1', { deviceId: MAC, sentAt: Date.now() - hace }], ['m2', { deviceId: 'net:' + NX, sentAt: Date.now() - 90000 }]]); return b; };
    const p7a = b7p(20000), h7a = p7a._rutaHechos(NX), p7b = b7p(1000), h7b = p7b._rutaHechos(NX);
    ok('I7_sin_avance_sube_a_internet', !!(h7a.sinAvance && h7a.sinAvance.ble >= 20000) && p7a._resolveDeviceIdForNexoId(NX, false, 'file') === 'net:' + NX &&
      p7a._resolveDeviceIdForNexoId(NX, false, 'text') === 'net:' + NX && !!(h7b.sinAvance && h7b.sinAvance.ble < 8000) && p7b._resolveDeviceIdForNexoId(NX, false, 'text') === MAC,
      JSON.stringify([h7a.sinAvance, h7b.sinAvance, p7a._resolveDeviceIdForNexoId(NX, false, 'file'), p7b._resolveDeviceIdForNexoId(NX, false, 'text')]));
    // I7b (CAMBIOS (1) 88b604c): un ARCHIVO atascado va por outgoingStreams, no por pendingAcks: sin texto pendiente, el flujo del enlace
    // sin ACK hace 20 s llena sinAvance y el archivo sube a internet; un flujo abortado o de otro enlace no cuenta; una copia con `dst`
    // (puente/grupo para otro) en pendingAcks tampoco
    const b7s = (strm, pend) => { const b = mk({ ble: true, net: true, malo: {} }); b.net._metered = true;
      b.ackSystem.pendingAcks = new Map(pend || []); b.ackSystem.outgoingStreams = new Map(strm); return b; };
    const p7c = b7s([['f1', { deviceId: MAC, startTime: Date.now() - 20000 }]]), h7c = p7c._rutaHechos(NX);
    const p7d = b7s([['f1', { deviceId: MAC, startTime: Date.now() - 20000, aborted: true }], ['f2', { deviceId: 'net:' + NX, startTime: Date.now() - 90000 }],
      ['f3', { deviceId: MAC, startTime: Date.now() - 20000, meta: { dst: 'nxzzzzzzzz' } }], ['f4', { deviceId: MAC, startTime: Date.now() - 20000, meta: { fwd: true } }],
      ['f5', { deviceId: MAC, startTime: Date.now() - 20000, meta: { type: 'fenix' } }]], // cond. 3 de 4eb2f59: flujos con dst/fwd y Fénix no cuentan
      [['m3', { deviceId: MAC, sentAt: Date.now() - 90000, dst: 'nxzzzzzzzz' }]]), h7d = p7d._rutaHechos(NX);
    ok('I7b_archivo_atascado_sube', !!(h7c.sinAvance && h7c.sinAvance.ble >= 20000) && p7c._resolveDeviceIdForNexoId(NX, false, 'file') === 'net:' + NX &&
      !(h7d.sinAvance && h7d.sinAvance.ble), JSON.stringify([h7c.sinAvance, h7d.sinAvance]));
    const b4b = mk({ ble: true, net: true, malo: {} }); b4b._resendPendingMessages = noop;
    b4b._btFallos = new Map([[NX, [{ at: Date.now(), causa: 'APP_CALLA', tipo: 'DORMIDO', de: 'medio_muerto' }]]]);
    b4b._rutaError({ nx: NX, camino: 'ble', error: { causa: 'APP_CALLA', tipo: 'DORMIDO' } });
    ok('I4_error_espera', b4b.relinks.length === 0 && logs.some((l) => /APP_CALLA: espera/.test(l)), b4b.relinks.join());

    // ---- D: diagnóstico v2 ----
    // D1: una línea CAMB por cambio (no por cada consulta), con de→a y causa
    logs.length = 0;
    const f5 = { lan: false, ble: true, net: true, malo: {} }; const b5 = mk(f5);
    b5._resolveDeviceIdForNexoId(NX, false, 'text'); b5._resolveDeviceIdForNexoId(NX, false, 'text');
    f5.malo.ble = true; b5._resolveDeviceIdForNexoId(NX, false, 'text'); b5._resolveDeviceIdForNexoId(NX, false, 'text');
    f5.malo.ble = false; b5._resolveDeviceIdForNexoId(NX, false, 'text');
    b5._deviceStates.clear(); b5._resolveDeviceIdForNexoId(NX, false, 'text');
    const camb = logs.filter((l) => / CAMB /.test(l));
    r.D1_lineas = camb;
    ok('D1_camb_una_por_cambio', camb.length === 3 && /^\d\d:\d\d:\d\d\.\d{3} CAMB ctc=…bbbb cam=NET de=BT tipo=text causa=calidad sit=S\d$/.test(camb[0]) &&
      / cam=BT de=NET tipo=text causa=mejor /.test(camb[1]) && / cam=NET de=BT tipo=text causa=caida /.test(camb[2]), JSON.stringify(camb));
  } finally { console.log = olog; console.warn = owarn; }

  // D2: «cambio_camino» no salta el primer minuto tras agregar un contacto (calidad_live._vigilarCamino)
  {
    const { CalidadLive } = await importSrc('ui/calidad_live.js');
    const reps = []; const hs = {};
    global.window.__nexoAutoDiag = { report: (k, i) => { reps.push(k + ' ' + i); return 'ok'; } };
    global.window.__nexoDiagCosto = () => ({ sin: 1, lentos: 0 }); // F-287: el cambio dejó un mensaje sin llegar (si no costó nada, no se manda: caminotarde.js C14)
    global.window.addEventListener = (t, fn) => { hs[t] = fn; };
    global.window.NEXO_CAMINO_ESPERA_MS = 5;
    let cam = { nxnuevo001: 'ninguno', nxnuevo002: 'lan', nxviejo001: 'ninguno' };
    const bl = { net: null, lan: null, _linkView: new Map([['nxnuevo001', {}], ['nxnuevo002', {}], ['nxviejo001', {}]]), _macToNexoId: new Map() };
    const q = new CalidadLive(bl); q._timer && clearInterval(q._timer);
    q.caminoAhora = (nx) => cam[nx];
    const o2 = console.log; console.log = noop;
    try {
      const t0 = Date.now();
      q._vigilarCamino(t0);
      if (hs['nexo:ble:contactAdded']) { hs['nexo:ble:contactAdded']({ detail: { nexoId: 'nxnuevo001' } }); hs['nexo:ble:contactAdded']({ detail: { nexoId: 'nxnuevo002' } }); }
      cam = { nxnuevo001: 'net', nxnuevo002: 'ble', nxviejo001: 'ble' }; q._vigilarCamino(t0 + 5000);
      cam = { nxnuevo001: 'ble', nxnuevo002: 'ble', nxviejo001: 'net' }; q._vigilarCamino(t0 + 10000);
      await new Promise((res) => setTimeout(res, 60));
    } finally { console.log = o2; }
    r.D2_reportes = reps;
    ok('D2_alta_reciente_sin_diag', !reps.some((x) => /nxnuevo001/.test(x)), JSON.stringify(reps));
    ok('D2_bajada_en_alta_si', reps.some((x) => /cambio_camino nxnuevo002 lan→ble/.test(x)), JSON.stringify(reps));
    ok('D2_contraprueba_otro_si', reps.some((x) => /cambio_camino nxviejo001 ninguno→ble→net/.test(x)), JSON.stringify(reps));
  }

  r.diferencias = difs;
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('MANDO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('MANDO {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 600) + '"}'); process.exit(1); });
