// 3266 (COLA 27; S24 y Motorola 20-11 14:07–14:09: 2 min 17 s sin internet con un Wi-Fi sin salida): cuándo se avisa al teléfono de que
// el Wi-Fi no da internet (función pura noNetStep). Uso: node sinred.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const { noNetStep, NO_NET_AFTER_MS, NO_NET_EVERY_MS } = await importSrc('net/net_link_shared.js');
  const r = { prueba: 'sinred' };
  let st = {};
  r.con_reles_no = noNetStep(st, true, true, 0) === false && noNetStep(st, true, true, 60000) === false;
  st = {};
  r.primer_corte_espera = noNetStep(st, false, true, 1000) === false;                       // empieza a contar
  r.antes_del_plazo_no = noNetStep(st, false, true, 1000 + NO_NET_AFTER_MS - 1) === false;
  r.pasado_el_plazo_avisa = noNetStep(st, false, true, 1000 + NO_NET_AFTER_MS) === true;
  r.no_repite_enseguida = noNetStep(st, false, true, 1000 + NO_NET_AFTER_MS + 15000) === false;
  r.repite_al_minuto = noNetStep(st, false, true, 1000 + NO_NET_AFTER_MS + NO_NET_EVERY_MS) === true;
  st = {};
  r.con_datos_moviles_nunca = [0, 15000, 30000, 90000].every((t) => noNetStep(st, false, false, t) === false);
  st = {};
  noNetStep(st, false, true, 0);
  r.si_vuelven_los_reles_se_olvida = noNetStep(st, true, true, 5000) === false && noNetStep(st, false, true, 20000) === false && noNetStep(st, false, true, 20000 + NO_NET_AFTER_MS) === true;
  r.un_repaso_basta = NO_NET_AFTER_MS < 15000;                                               // el repaso es cada 15 s: al segundo ya avisa
  // F-277 (S23 en la calle, 29-12 15:13: con el Wi-Fi ya sin salida los relés fallaron a los 0,4 s y por datos se conectó a los 31 s): la app de verdad, tres
  // relés que no contestan y Wi-Fi: el teléfono lo sabe enseguida, no en el segundo repaso. Con uno que abre, o sin Wi-Fi, no se dice
  global.WebSocket = require('module').createRequire(require.resolve('./nostr_relay'))('ws'); // el de Node del CI se queda «conectando» para siempre con un puerto cerrado (netbg_helper.mjs); el del teléfono falla en el acto
  const http = require('http'), { NostrRelay } = require('./nostr_relay'), sleep = (ms) => new Promise((f) => setTimeout(f, ms)), log = console.log; console.log = console.warn = () => {};
  const mem = new Map(); global.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  global.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, getElementById: () => null, querySelectorAll: () => [] }; global.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  const { NetLink } = await importSrc('net/net_link.js');
  const cerrado = async () => { const x = http.createServer().listen(0, '127.0.0.1'); await new Promise((f) => x.once('listening', f)); const n = x.address().port; await new Promise((f) => x.close(f)); return 'ws://127.0.0.1:' + n; };
  const mide = async (urls, wifi, ms) => {
    window.NEXO_NET_RELAYS = urls; const t0 = Date.now(); let a = null, n = 0;
    window.Capacitor = global.Capacitor = { Plugins: { NexoBLE: { saveToFile: async () => ({}), loadFromFile: async () => ({ exists: false }), addListener() {}, netBgConfig: async () => ({}), netBgDrain: async () => ({ events: [] }), netBgSuelta: async () => ({}), lanStatus: async () => ({ wifi }), reportNoInternet: async () => { n++; if (a === null) a = Date.now() - t0; return { reported: true }; } } } };
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] }); net._helloAll = () => {}; net._listenSpares = () => false; await net.init(); await net.tick();
    while (Date.now() - t0 < ms && a === null) await sleep(50); const at = a; if (at !== null) await sleep(2500);
    net._closeAll(); net.relays.forEach((x) => { x.retryAt = Date.now() + 9e6; }); clearInterval(net._timer); return [at, n];
  };
  const tres = [await cerrado(), await cerrado(), await cerrado()], vivo = new NostrRelay(); const uv = await vivo.start();
  r.F277 = [await mide(tres, true, 20000), await mide(tres.slice(0, 2).concat(uv), true, 4000), await mide(tres, false, 4000)];
  r.F277_pronto = r.F277[0][0] !== null && r.F277[0][0] < 5000 && r.F277[0][1] === 1; r.F277_con_uno_no = r.F277[1][0] === null; r.F277_sin_wifi_no = r.F277[2][0] === null; vivo.stop();
  console.log = log; const num = r.F277; delete r.F277; log('F277 ' + JSON.stringify(num));
  r.resultado = Object.keys(r).every((k) => k === 'prueba' || r[k] === true) ? 'OK' : 'FALLO';
  console.log('SINRED ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})();
