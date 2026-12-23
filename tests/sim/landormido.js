// F-26 (#28/#36; 22-12): Wi-Fi local con el otro DORMIDO. El nativo ya no corta a los 31 s la conexión de quien avisó que se duerme
// (LanHubDozeTest): sigue abierta, callada, hasta 10 min. La app no puede contarla como camino mientras calla (si no, no buscaría a esa
// persona por Bluetooth y lo nuevo se iría a un enlace mudo), y vuelve a usarla en cuanto contesta, sin reconectar.
// D1 contestando: camino · D2 callado 31 s: no es camino, lo suyo se mueve y se le busca (_lanDown, una vez) · D3 no se cierra ni se
// reconecta · D4 contesta: camino otra vez y sale lo pendiente (_lanUp) · D5 oculto pero contestando: nunca deja de serlo
// Prueba sobre LanLink con el nativo simulado. Uso: node landormido.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'landormido' }, NX = 'nx1905c1ee';
  let peer = { nx: NX, rtt: 20, idle: 100 };
  const pide = { drop: 0, connect: 0 }, av = [];
  global.document = { visibilityState: 'visible', addEventListener: () => {} };
  global.window = global.window || global;
  global.localStorage = global.localStorage || { getItem: () => null, setItem: () => {} };
  global.Capacitor = { Plugins: { NexoBLE: { lanStatus: async () => ({ supported: true, wifi: true, peers: [peer] }), addListener: () => ({}), lanStart: async () => ({ wifi: true }), lanConnect: async () => { pide.connect++; }, lanDrop: async () => { pide.drop++; } } } };
  const { LanLink } = await importSrc('ui/lan.js');
  const lan = new LanLink({ localNexoId: 'nx1n36c283', getBLEContacts: () => [], _lanUp: () => av.push('up'), _lanDown: () => av.push('down'), _lanDegraded: () => {} });
  lan.start = () => {};
  lan.links.set(NX, { up: true, verified: true, routable: true, upAt: Date.now() });
  const tick = async (idle, rtt) => { peer = { nx: NX, rtt: rtt === undefined ? 20 : rtt, idle }; await lan._tick(); };
  await tick(100); r.D1_contestando_camino = lan.canReach(NX) === true;
  for (const i of [4000, 9000, 14000, 20000, 28000]) await tick(i);
  r.D5_menos_de_31s_sigue = lan.canReach(NX) === true && !av.length;
  await tick(32000); await tick(36000); await tick(90000);
  r.D2_callado_no_es_camino = lan.canReach(NX) === false && av.join() === 'down';
  r.D3_no_se_cierra = pide.drop === 0 && pide.connect === 0 && !!(lan.links.get(NX) && lan.links.get(NX).up);
  await tick(300); r.D4_contesta_vuelve = lan.canReach(NX) === true && av.join() === 'down,up';
  await tick(32000); lan._onDown({ nx: NX, motivo: 'silencio 600 s' }); lan._onUp({ nx: NX });
  lan.links.get(NX).verified = true; await tick(100); r.D6_reconectado_camino = lan.canReach(NX) === true;
  if (!r.D2_callado_no_es_camino) r.avisos = av.join();
  r.resultado = Object.keys(r).filter((k) => /^D/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('LANDORMIDO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('LANDORMIDO ' + JSON.stringify({ prueba: 'landormido', error: String(e && e.stack || e), resultado: 'FALLO' })); process.exit(1); });
