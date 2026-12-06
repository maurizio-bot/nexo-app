// Fase 1 del contrato de los caminos (docs/CONTRATO_CAMINOS_28-11.md §D.3, segundo bloque):
//  S  MODO SOMBRA: situacion()/elegirTexto() dan la tabla TEXTO de B.2.3 (S1 lan, S3 net.relay, S4 ble.gatt, S5/S6 net.relay, S7 net.gw,
//     S8 jump, S9 PAUSADO); carrilReal() traduce el camino de hoy; Sombra cuenta iguales/diferencias y anota «[RUTA-SOMBRA] … elegiría X /
//     se hizo Y» sin mandar nada; cada 20, un resumen con el %.
//  R  REPUBLICAR EL MISMO EVENTO: el mismo paquete al mismo contacto el mismo día (y misma clave) devuelve el evento guardado (mismo id);
//     otro paquete, otro día/clave, pasada la ventana de 30 min o a < 2 min de caducar en el relé → null (se cifra uno nuevo); tope de
//     memoria; olvidar(nx).
//  D  el relé que contesta «duplicate» (aunque sea con OK false) cuenta como guardado (net_relays.js).
//  I  net_link.send() usa la caché (busca antes de cifrar; guarda el evento nuevo), salvo saludo y partes de llamada; el envío real por
//     relés lo cubren net.js, bignet.js, relevo.js y leeen.js (que deben seguir verdes).
//  O  (auditoría 06-12, hallazgo 5) UN solo decisor, elegir() (elegir.js; orden de ordenCaminos): texto lan→ble→net (escalón 3),
//     archivo lan→net→ble (3079); lo malo se salta; la alternativa de calidad (ORDEN_ALT) es el mismo orden; la tabla S3 = Bluetooth;
//     el resolvedor (ble_startup) y el relevo en vuelo (_relinkPorTipo, _lanDegraded) usan ese orden: un texto en vuelo con el Wi-Fi
//     degradado va al MISMO camino que un texto nuevo (Bluetooth) y un archivo, al de un archivo nuevo (internet).
// Uso: node rutasombra.js
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'rutasombra' };
  const fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const E = await importSrc('core/ruta/elegir.js');
  // S
  const T = (h) => E.elegirTexto(h);
  const casos = [
    [{ lan: true, cerca: true, yoNet: true, elNet: true, buzon: true }, 'S1', 'lan'],
    [{ cerca: true, yoNet: true, elNet: true, buzon: true }, 'S3', 'ble.gatt'], // 06-12 (hallazgo 5): escalón 3, texto por Bluetooth
    [{ cerca: true, yoNet: false, buzon: false }, 'S4', 'ble.gatt'],
    [{ cerca: true, yoNet: true, elNet: false, buzon: true }, 'S4', 'ble.gatt'],
    [{ yoNet: true, elNet: true, buzon: true }, 'S5', 'net.relay'],
    [{ yoNet: true, elNet: false, buzon: true }, 'S6', 'net.relay'],
    [{ gw: true, buzon: true }, 'S7', 'net.gw'],
    [{ jump: true }, 'S8', 'jump'],
    [{}, 'S9', 'PAUSADO'],
  ];
  const malos = casos.filter((c) => { const e = T(c[0]); return e.sit !== c[1] || e.carril !== c[2]; }).map((c) => JSON.stringify(c[0]) + '→' + JSON.stringify(T(c[0])));
  ok('S_tabla_texto', !malos.length, malos.join(' | '));
  const reales = [[{ deviceId: 'lan:nxaaaaaaaa' }, 'lan'], [{ deviceId: 'net:nxaaaaaaaa' }, 'net.relay'], [{ deviceId: 'netnxaaaaaaaa', gwOnly: true }, 'net.gw'],
    [{ deviceId: 'AA:BB:CC:DD:EE:FF' }, 'ble.gatt'], [{ deviceId: 'wd:nxaaaaaaaa' }, 'wd'], [{ jump: true, deviceId: 'AA' }, 'jump'], [{ buzon: true }, 'net.relay'], [{}, 'PAUSADO']];
  const malos2 = reales.filter((c) => E.carrilReal(c[0]) !== c[1]).map((c) => JSON.stringify(c[0]) + '→' + E.carrilReal(c[0]));
  ok('S_carril_real', !malos2.length, malos2.join(' | '));
  const lines = [];
  const sb = new E.Sombra((l) => lines.push(l));
  for (let i = 0; i < 19; i++) sb.anotar('m' + i, 'TEXTO', { yoNet: true, elNet: true, buzon: true }, { deviceId: 'net:nxaaaaaaaa' });
  const d = sb.anotar('m19', 'TEXTO', { cerca: true, yoNet: true, elNet: true, buzon: true }, { deviceId: 'net:nxaaaaaaaa' });
  r.S_linea = lines[lines.length - 2]; r.S_resumen = lines[lines.length - 1];
  ok('S_sombra_cuenta', sb.total === 20 && sb.iguales === 19 && sb.difs['S3:ble.gatt>net.relay'] === 1 && d.igual === false &&
    /^\[RUTA-SOMBRA\] m19 TEXTO S3 elegiría ble\.gatt \/ se hizo net\.relay ≠$/.test(r.S_linea) && /resumen: 19\/20 iguales \(95 %\); diferencias: S3:ble\.gatt>net\.relay ×1/.test(r.S_resumen), JSON.stringify(lines.slice(-2)));
  // O (hallazgo 5)
  // Fusión 06-12: UN solo decisor, elegir() (la elegirCamino de la auditoría se quitó); su orden sale de ordenCaminos
  ok('O_hay_funcion_unica', typeof E.elegir === 'function' && typeof E.ordenCaminos === 'function' && typeof E.elegirCamino === 'undefined');
  {
    const EC = (l, t, malo) => E.elegir(Object.assign({}, l, { malo: malo || {} }), t).carril;
    const L3 = { lan: true, ble: true, net: true }, L2 = { ble: true, net: true };
    ok('O_texto_ble_antes_que_net', EC(L3, 'text') === 'lan' && EC(L2, 'text') === 'ble' && EC({ net: true }, 'text') === 'net');
    ok('O_archivo_net_antes_que_ble', EC(L3, 'file') === 'lan' && EC(L2, 'file') === 'net' && EC({ ble: true }, 'file') === 'ble');
    const x = E.elegir(Object.assign({}, L2, { malo: { ble: true } }), 'text');
    ok('O_salta_lo_malo', x.carril === 'net' && /^ble MALO/.test(x.motivo) && EC({ ble: true }, 'text', { ble: true }) === 'ble' &&
      EC(L2, 'text', { ble: true, net: true }) === 'ble', JSON.stringify(x));
    const C = await importSrc('core/ruta/calidad.js');
    ok('O_alternativa_mismo_orden', JSON.stringify(Array.from(C.ORDEN_ALT)) === JSON.stringify(E.ordenCaminos('text')));
    ok('O_tabla_S3_igual_que_orden', T({ cerca: true, yoNet: true, elNet: true, buzon: true }).carril === 'ble.gatt' && EC(L2, 'text') === 'ble');
  }
  {
    // relevo en vuelo con el Wi-Fi degradado: el resolvedor y _relinkPorTipo REALES con un doble de lo demás
    global.window = global.window || { addEventListener() {}, dispatchEvent() {}, Capacitor: { Plugins: {} } };
    global.CustomEvent = global.CustomEvent || class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
    try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}
    const { bleStartup } = await importSrc('ui/ble_startup.js');
    const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
    const NX = 'nxaaaaaaaa', rel = [];
    const bi = Object.assign({}, bleStartup, BLE_LINK_METHODS, {
      lan: { canReach: () => false }, net: { canReach: () => true }, calidad: null,
      _bleReadyFor: () => 'aabbccddeeff', _nexoIdToMac: new Map(), _macToNexoId: new Map(), connectedDevices: new Map(), foundDevices: new Map(),
      _macOfOther: () => false, linkOf: () => 'net', ackSystem: { relink: (from, next, o) => rel.push({ from, next, textsOnly: !!(o && o.textsOnly), keep: !!(o && o.keepTooBig) }) },
    });
    const nuevoTexto = bi._resolveDeviceIdForNexoId(NX, false, 'text'), nuevoArchivo = bi._resolveDeviceIdForNexoId(NX);
    bi._lanDegraded(NX, true);
    const relT = rel.find((x) => x.textsOnly), relF = rel.find((x) => !x.textsOnly);
    r.O_relevo = rel.slice();
    ok('O_relevo_texto_igual_que_texto_nuevo', nuevoTexto === 'aabbccddeeff' && !!relT && relT.next === nuevoTexto && relT.keep, JSON.stringify(rel));
    ok('O_relevo_archivo_igual_que_archivo_nuevo', nuevoArchivo === 'net:' + NX && !!relF && relF.next === nuevoArchivo && relF.keep, JSON.stringify(rel));
    // sin otro camino, nada se mueve (degradado ≠ caído)
    rel.length = 0; bi.net = { canReach: () => false }; bi._bleReadyFor = () => null; bi.lan = { canReach: () => true };
    bi._lanDegraded(NX, true);
    ok('O_sin_otro_camino_nada_se_mueve', rel.length === 0, JSON.stringify(rel));
  }
  // R
  const R = await importSrc('core/ruta/republicar.js');
  const now = 1800000000000, exp = String(Math.floor(now / 1000) + 7 * 86400);
  const rp = new R.Republicar();
  const ev = { id: 'e1', tags: [['p', 'x'], ['expiration', exp]] };
  rp.guardar('nxaaaaaaaa', '{"type":"chat","msgId":"m1"}', 'd1|k', ev, 604800, now);
  const a = rp.buscar('nxaaaaaaaa', '{"type":"chat","msgId":"m1"}', 'd1|k', now + 60000);
  ok('R_mismo_paquete_mismo_evento', !!a && a.ev === ev && a.veces === 1);
  ok('R_otro_paquete_nuevo', rp.buscar('nxaaaaaaaa', '{"type":"chat","msgId":"m2"}', 'd1|k', now) === null);
  ok('R_otro_contacto_nuevo', rp.buscar('nxbbbbbbbb', '{"type":"chat","msgId":"m1"}', 'd1|k', now) === null);
  ok('R_otro_dia_o_clave_nuevo', rp.buscar('nxaaaaaaaa', '{"type":"chat","msgId":"m1"}', 'd2|k', now) === null && rp.buscar('nxaaaaaaaa', '{"type":"chat","msgId":"m1"}', 'd1|k2', now) === null);
  ok('R_pasada_la_ventana_nuevo', rp.buscar('nxaaaaaaaa', '{"type":"chat","msgId":"m1"}', 'd1|k', now + R.REPUB.VENTANA_MS + 1) === null);
  const ev2 = { id: 'e2', tags: [['expiration', String(Math.floor(now / 1000) + 60)]] };
  rp.guardar('nxaaaaaaaa', 'casi', 'd1|k', ev2, 600, now);
  ok('R_por_caducar_nuevo', rp.buscar('nxaaaaaaaa', 'casi', 'd1|k', now + 1000) === null);
  for (let i = 0; i < R.REPUB.MAX + 50; i++) rp.guardar('nxcccccccc', 'p' + i, 'd', { id: 'x' + i, tags: [] }, 600, now);
  ok('R_tope_memoria', rp.m.size <= R.REPUB.MAX);
  rp.olvidar('nxcccccccc');
  ok('R_olvidar', Array.from(rp.m.keys()).every((k) => k.indexOf('nxcccccccc|') !== 0));
  ok('R_huella_corta', R.huella('x'.repeat(60000)).length < 20 && R.huella('a') !== R.huella('b'));
  // D
  const relSrc = fs.readFileSync(path.join(__dirname, '../../src/net/net_relays.js'), 'utf8');
  ok('D_duplicate_es_guardado', /var okD = !!m\[2\] \|\| \/\^duplicate:\/i\.test\(String\(m\[3\] \|\| ''\)\);/.test(relSrc) && /fn\(okD, m\[3\]\)/.test(relSrc)); // 3173: el mismo «ok» también puntúa al relé
  // I
  const nl = fs.readFileSync(path.join(__dirname, '../../src/net/net_link.js'), 'utf8');
  ok('I_send_republica', /this\._repub\.buscar\(nx, content, rdia, Date\.now\(\)\)/.test(nl) && /this\._repub\.guardar\(nx, content, rdia, ev, ttl, Date\.now\(\)\)/.test(nl) && /!hello0/.test(nl) && /!== TTL_RT/.test(nl));
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('RUTASOMBRA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('RUTASOMBRA ' + JSON.stringify({ prueba: 'rutasombra', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
