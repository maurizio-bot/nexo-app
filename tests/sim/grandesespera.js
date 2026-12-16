// F14 (L3, decidido 15-12): un archivo GRANDE a un contacto lejano que no tiene Tor directo espera (13-12) y, si Tor no conecta a tiempo,
// sale cifrado E2E por internet normal (relés). Casos: E1 antes de agotar la espera sigue esperando; E2 agotada la espera sale; E3 «Usar Tor
// siempre» NUNCA sale por internet normal; E4 Tor apagado en Ajustes: sale sin esperar; E5 la espera es por contacto; E6 con Tor directo
// o al limpiar la marca vuelve a la regla; E7 sobre el tope de internet no sale; E8 lo mediano no cambia.
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'grandesespera' }, fallos = [];
  const ok = (k, v) => { r[k] = v; if (v !== true) fallos.push(k); };
  const A = 'nx0v74707a', B = 'nx0v74707b';
  global.window = { crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, NEXO_TOR_ESPERA_GRANDE_MS: 60 };
  const log0 = console.log; console.log = () => {};
  const S = await importSrc('ui/ble_ack_shared.js');
  const mk = (extra) => Object.assign({ canReach: () => true, filesOk: () => true, mailboxFilesOk: () => false, peers: new Map([[A, { torUp: false, torOk: false }]]), state: {} }, extra || {});
  const G = { len: 34000000, tope: 56000000 };
  const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
  ok('E1_sin_marca_espera', S._netArchivo(mk(), A, G) === false);
  S._grandeEsperaMarca(A);
  ok('E1_marcado_pero_no_agotada_espera', S._netArchivo(mk(), A, G) === false);
  await sleep(90);
  ok('E2_agotada_sale_por_internet', S._netArchivo(mk(), A, G) === true);
  ok('E3_tor_siempre_nunca', S._netArchivo(mk({ state: { tor: true } }), A, G) === false);
  ok('E4_tor_apagado_sin_esperar', S._netArchivo(mk({ state: { tor: false } }), B, G) === true);
  ok('E5_por_contacto', S._netArchivo(mk(), B, G) === false);
  ok('E7_sobre_el_tope_no', S._netArchivo(mk(), A, { len: 60000000, tope: 56000000 }) === false);
  ok('E8_mediano_igual', S._netArchivo(mk(), B, { len: 4000000, tope: 56000000 }) === true);
  S._grandeEsperaClear(A);
  ok('E6_limpiar_vuelve_a_esperar', S._netArchivo(mk(), A, G) === false);
  S._grandeEsperaMarca(A); await sleep(90);
  ok('E6_con_tor_directo_ok', S._netArchivo(mk({ via: () => 'tor' }), A, G) === true);
  // Por el camino REAL de ble_ack_files._sendFileBest (primer rechazo marca, un solo temporizador por contacto, reintenta y se auto-borra)
  const { ackFiles } = await importSrc('ui/ble_ack_files.js');
  const mkSelf = (state, torUp) => { const js = [], av = [];
    const net = { canReach: () => true, filesOk: () => true, bothWifi: () => true, gwOnly: () => false, mailboxFilesOk: () => false, mailboxOk: () => true, preferTorFor() {}, state: state || {}, torUp: () => !!torUp, torReady: () => !!torUp, peers: new Map([[B, { torUp: !!torUp, torOk: !!torUp }]]) };
    const self = Object.assign({}, ackFiles, { ble: { net, lan: { canReach: () => false, ready: () => false }, localNexoId: 'nxa0000001', _avisar: (nx, why) => av.push(nx + ':' + why), _resolveDeviceIdForNexoId: () => 'net:' + B }, _resolveNexoId: () => B,
      _sendFileJS: (dev) => { js.push(dev); return Promise.resolve({ ok: true }); } });
    const send = (id) => Promise.resolve().then(() => self._sendFileBest('net:' + B, id, 'A'.repeat(34000000), { type: 'file', to: B })).then(() => 'ok', (e) => (e && e.code) || 'error');
    return { self, js, av, send }; };
  const norm = () => S._grandeEsperaClear(B);
  norm(); window.NEXO_TOR_VENTANA_GRANDE_MS = 1500;
  { const c = mkSelf({}); const r1 = await c.send('fa'), r2 = await c.send('fb');
    ok('P1_primer_rechazo_espera_pendiente', r1 === 'PEER_ABSENT' && r2 === 'PEER_ABSENT' && c.js.length === 0);
    ok('P1_un_solo_temporizador_por_contacto', !!c.self._gEspTimer && Object.keys(c.self._gEspTimer).length === 1);
    await sleep(1200); ok('P2_dispara_y_reintenta_una_vez', c.av.length === 1 && c.av[0] === B + ':grande_espera_fin');
    const r3 = await c.send('fa'); ok('P2_reintento_sale_por_reles', r3 === 'ok' && c.js.length === 1 && /^net:/.test(c.js[0]));
    await sleep(1800); const r4 = await c.send('fc'); ok('P3_marca_caduca_y_espera_de_nuevo', r4 === 'PEER_ABSENT' && c.js.length === 1); }
  norm();
  { const c = mkSelf({}); await c.send('fa'); const c2 = mkSelf({}, true); c2.self._gEspTimer = c.self._gEspTimer; const r5 = await c2.send('fa');
    ok('P4_con_tor_directo_sale_y_limpia_la_marca_y_el_temporizador', r5 === 'ok' && c2.js.length === 1 && !c2.self._gEspTimer[B]);
    await sleep(1200); ok('P4_el_temporizador_cancelado_no_dispara', c.av.length === 0 && c2.av.length === 0);
    const r6 = await mkSelf({}).send('fz'); ok('P4_marca_borrada_espera_de_nuevo', r6 === 'PEER_ABSENT'); }
  norm();
  { const c = mkSelf({ tor: true }); const r7 = await c.send('fa'); await sleep(1200);
    ok('P5_tor_siempre_ni_marca_ni_temporizador', r7 === 'PEER_ABSENT' && c.js.length === 0 && c.av.length === 0 && !c.self._gEspTimer); }
  // c2: Tor directo que aparece con el envío por relés en curso: la decisión sigue siendo «sale» (no vuelve a esperar ni reinicia)
  S._grandeEsperaMarca(A); await sleep(90);
  ok('P6_tor_a_mitad_sigue_saliendo', S._netArchivo(mk(), A, G) === true && S._netArchivo(mk({ via: () => 'tor' }), A, G) === true);
  // F14 CAMBIOS (2) c2: «Usar Tor siempre» a mitad de un envío por relés corta el archivo GRANDE (no el mediano); sin Tor siempre no corta
  ok('Q1_tor_siempre_a_mitad_corta_lo_grande', S._grandeCorteTor(mk({ state: { tor: true } }), A, 34000000) === true);
  ok('Q2_sin_tor_siempre_no_corta', S._grandeCorteTor(mk(), A, 34000000) === false && S._grandeCorteTor(mk({ state: { tor: false } }), A, 34000000) === false);
  ok('Q3_mediano_no_se_corta', S._grandeCorteTor(mk({ state: { tor: true } }), A, 4000000) === false);
  ok('Q4_tor_siempre_con_Tor_directo_no_corta_el_que_ya_va_por_Tor', S._grandeCorteTor(mk({ state: { tor: true }, via: () => 'tor' }), A, 34000000) === false);
  ok('Q5_tor_siempre_con_par_torOk_no_corta', S._grandeCorteTor(mk({ state: { tor: true }, peers: new Map([[A, { torUp: true, torOk: true }]]) }), A, 34000000) === false);
  // F14 CAMBIOS (3) c3: al completarse el envío se limpia marca Y temporizador (ble_ack_files lo llama en su camino de éxito)
  norm(); { const c = mkSelf({}); await c.send('fq'); S._grandeEsperaMarca(B); c.self._grandeLimpiar(B);
    ok('R1_limpiar_borra_temporizador', !c.self._gEspTimer[B]); const r8 = await mkSelf({}).send('fz'); ok('R1_limpiar_borra_marca_y_vuelve_a_esperar', r8 === 'PEER_ABSENT');
    ok('R1_el_camino_de_exito_lo_llama', /_isNetDevice\(deviceId\)\) \{ try \{ self\._grandeLimpiar/.test(require('fs').readFileSync(require('path').join(__dirname, '../../src/ui/ble_ack_files.js'), 'utf8'))); }
  console.log = log0;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('GRANDESESPERA ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('GRANDESESPERA FALLO ' + (e && e.stack)); process.exit(1); });
