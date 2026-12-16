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
  console.log = log0;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('GRANDESESPERA ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('GRANDESESPERA FALLO ' + (e && e.stack)); process.exit(1); });
