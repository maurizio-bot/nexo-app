// Fase 1b (29-11, docs/historial/REVISION_FABLE_29-11.md §3.4): el contacto anunció dónde lee y aquí no hay abierto NINGUNO de esos relés: el envío
// quedaba pendiente «en espera» y nadie abría uno de los suyos, aunque están en mi lista conocida. Ahora se intenta abrir (hasta 2, una
// vez por minuto cada uno) y el reintento del mensaje sale por él.
//  S1  B lee solo en un relé de mi lista que tengo cerrado: el primer envío queda en espera sin mandar nada (no se da ✓ en otro relé);
//  S2  ese relé se abre solo y el reintento sale por él (y solo por él);
//  S3  no se insiste: otro envío en el mismo minuto con el relé caído no lo vuelve a intentar abrir.
// Contraprueba (build anterior): S2 falla (el relé sigue cerrado y el reintento vuelve a quedar en espera).
// Uso: node abresuyos.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'abresuyos' };
  const relays = [new NostrRelay(), new NostrRelay()];
  const U = []; for (const x of relays) U.push(await x.start());
  const [R0, R1] = U;
  global.window = { NEXO_NET_RELAYS: [R0, R1], NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
  net._saveState = () => {};
  net._hello = () => {}; net._helloAll = () => {};
  net._connect(R0); net._connect(R1);
  for (let i = 0; i < 100 && [...net.relays.values()].filter((x) => x.open).length < 2; i++) await sleep(50);
  const B = 'nxb0000002';
  net._deliver(B, { h: 1, t: Date.now(), w: 1, lr: [R1], lv: 1 });
  await sleep(300);
  // R1 (donde lee B) se me cae y queda esperando su reintento (5 min): como un relé apartado por inestable
  const caer = () => { const x = net.relays.get(R1); if (x.ws) { x.ws.onclose = null; x.ws.onopen = null; try { x.ws.close(); } catch (e) {} } x.ws = null; x.open = false; x.retryAt = Date.now() + 300000; };
  caer();
  const mk = () => S.netMakeEvent(net.randomKey(), S.KIND, [['p', 'ab'.repeat(32)], ['expiration', String(Math.floor(Date.now() / 1000) + 600)]], 'x'.repeat(40));
  const evs = () => relays.map((x) => x.stats.events || 0);
  const pub = () => net._publish(mk(), null, B).then(() => true, (e) => String((e && e.message) || e));

  // S1
  const e0 = evs();
  r.primero = await pub();
  r.S1 = r.primero !== true && /en espera/.test(r.primero) && evs().join() === e0.join();
  // S2
  for (let i = 0; i < 100 && !(net.relays.get(R1) && net.relays.get(R1).open); i++) await sleep(50);
  r.abierto = !!(net.relays.get(R1) && net.relays.get(R1).open);
  r.segundo = await pub();
  await sleep(200);
  const e1 = evs();
  r.reparto = [e1[0] - e0[0], e1[1] - e0[1]];
  r.S2 = r.abierto && r.segundo === true && r.reparto.join() === '0,1';
  if (process.env.CONTRA) { console.log('ABRESUYOS_CONTRA ' + JSON.stringify({ abierto: r.abierto, S2: r.S2 })); process.exit(r.S2 ? 1 : 0); }
  // S3
  let intentos = 0; const ens = net.ensureRelay.bind(net);
  net.ensureRelay = function() { intentos++; return ens.apply(net, arguments); };
  caer();                                               // se vuelve a caer
  await pub(); await pub();
  r.intentos_mismo_minuto = intentos;
  r.S3 = intentos === 0;

  r.resultado = ['S1', 'S2', 'S3'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('ABRESUYOS ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('ABRESUYOS {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
