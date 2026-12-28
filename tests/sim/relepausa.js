// 29-11 (contrato G.1; diag. S24 28-11 15:24 «sus relés están en pausa: todos en pausa 14959 s» con internet bueno, y Redmi 16:36: 2 textos
// 70 min sin ✓✓): un «no» de un relé ponía UNA pausa para TODO lo que fuera a ese relé (6 h si era de política), sin mirar a qué evento
// le había dicho que no. Un trozo de archivo rechazado por su tamaño callaba también los textos, los ✓✓ y el saludo.
// Ahora (relés simulados con el «no» de cada caso):
//  P1  relés que rechazan lo PESADO («blocked: … policy»): quedan en pausa SOLO para lo pesado; un texto sale por ellos al momento;
//  P2  otro sobre pesado queda pendiente al momento sin mandarles nada (no sumar infracciones);
//  P3  un «no» de política a lo LIGERO: pausa de 15 min (no 6 h) y, si al volver a probar sigue diciendo que no, 30 min;
//  P4  con el anuncio «dónde leo» del contacto (lee en esos relés): el texto sale, lo pesado queda en pausa;
//  P5  un «rate-limited» a un sobre pesado pausa TODO (es por la cuenta de sobres, no por el evento);
//  P6  el diagnóstico trae cada pausa con su tipo, a qué afecta, el TEXTO del «no», desde y hasta;
//  P7  un solo clasificador: motivos.deRele da lo mismo que la política común;
//  P9  con los relés de siempre en pausa para lo pesado entra el de reserva y lo pesado sale por él;
//  P8  el diagnóstico dice la intensidad de la señal (Wi-Fi en dBm, datos en barras) y lo que Android estima de bajada y subida.
// Contraprueba (build anterior): P1 falla (el texto se rechaza: «todos en pausa»).
// Uso: node relepausa.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'relepausa' };
  const NO_PESADO = 'blocked: event violates relay policy (too large)', NO_WOT = 'blocked: pubkey is not in our web of trust';
  const pesado = (ev) => String(ev.content || '').length >= 4000;
  const relays = [new NostrRelay({ refuse: (ev) => (pesado(ev) ? NO_PESADO : null) }), new NostrRelay({ refuse: (ev) => (pesado(ev) ? NO_PESADO : null) }),
    new NostrRelay({ refuse: () => NO_WOT }), new NostrRelay({ refuse: (ev) => (pesado(ev) ? 'rate-limited: slow down' : null) })];
  const U = [];
  for (const x of relays) U.push(await x.start());
  const reserva = new NostrRelay(); const UR = await reserva.start();
  global.window = { NEXO_NET_RELAYS: U.slice(0, 3), NEXO_SPARE_RELAYS: [UR] };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const MO = await importSrc('core/ruta/motivos.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
  U.slice(0, 3).forEach((u) => net._connect(u));
  for (let i = 0; i < 100 && net.openRelayUrls().length < 3; i++) await sleep(50);
  const mk = (len) => S.netMakeEvent(net.randomKey(), S.KIND, [['p', 'ab'.repeat(32)], ['expiration', String(Math.floor(Date.now() / 1000) + 600)]], 'x'.repeat(len || 40));
  const evs = () => relays.map((x) => x.stats.events || 0);
  const rel = (i) => net.relays.get(U[i]);
  const pub = (ev, nx) => net._publish(ev, null, nx).then(() => true, (e) => String((e && e.message) || e));

  // P1
  r.pesado_1 = await pub(mk(5000));
  await sleep(300);
  r.pausa_general = [0, 1].map((i) => net.relayCooling(rel(i)));
  r.pausa_pesado = [0, 1].map((i) => net.relayCooling(rel(i), Date.now(), true));
  const e0 = evs();
  r.texto_sale = await pub(mk(40));
  await sleep(200);
  const e1 = evs();
  r.texto_llego_a = [e1[0] - e0[0], e1[1] - e0[1]];
  r.P1 = r.pesado_1 !== true && r.pausa_general.join() === 'false,false' && r.pausa_pesado.join() === 'true,true' && r.texto_sale === true && r.texto_llego_a.join() === '1,1';
  if (process.env.CONTRA) { console.log('RELEPAUSA_CONTRA ' + JSON.stringify({ texto_sale: r.texto_sale, P1: r.P1 })); process.exit(r.P1 ? 1 : 0); }

  // P9 (con los de siempre en pausa para lo pesado entra el de reserva, y por él SÍ sale lo pesado)
  for (let i = 0; i < 80 && !(net.relays.get(UR) && net.relays.get(UR).open && !net.relays.get(UR).lo); i++) await sleep(50);
  r.reserva_entra = !!(net.relays.get(UR) && net.relays.get(UR).open) && (net._spareOn || []).indexOf(UR) >= 0;
  r.pesado_por_reserva = await pub(mk(5000));
  r.P9 = r.reserva_entra && r.pesado_por_reserva === true && (reserva.stats.events || 0) >= 1;
  net._spareOn = []; { const rr = net.relays.get(UR); if (rr && rr.ws) { rr.ws.onclose = null; try { rr.ws.close(); } catch (e) {} } net.relays.delete(UR); } // lo que sigue, sin la reserva
  global.window.NEXO_SPARE_RELAYS = [];
  await sleep(100);

  // P2
  const t0 = Date.now(), b2 = evs();
  r.pesado_2 = await pub(mk(5000));
  const a2 = evs();
  r.P2 = r.pesado_2 !== true && /en pausa/.test(r.pesado_2) && Date.now() - t0 < 2500 && a2[0] === b2[0] && a2[1] === b2[1]; // (< 2,5 s: tras un límite lo pesado lleva un respiro de 1,2 s entre sobres)

  // P3 (el relé 2 dijo «no» de política al texto de P1)
  const p3a = rel(2).coolUntil - rel(2).limitAt;
  rel(2).limitAt -= p3a + 1000; rel(2).coolUntil = Date.now() - 1000; // como si ya hubieran pasado los 15 min
  await pub(mk(40)); await sleep(300);
  const p3b = rel(2).coolUntil - rel(2).limitAt;
  r.politica_ligero_min = [Math.round(p3a / 60000), Math.round(p3b / 60000)];
  r.P3 = rel(2).limitKind === 'policy' && p3a === 900000 && p3b === 1800000;

  // P4
  const nx = 'nxb0000002';
  net.state.peerLee = {}; net.state.peerLee[nx] = { lee: [U[0], U[1]], at: Date.now() };
  r.lee = net.peerReads(nx);
  r.texto_con_anuncio = await pub(mk(40), nx);
  r.pesado_con_anuncio = await pub(mk(5000), nx);
  r.P4 = Array.isArray(r.lee) && r.lee.length === 2 && r.texto_con_anuncio === true && r.pesado_con_anuncio !== true && /en pausa/.test(r.pesado_con_anuncio);

  // P5
  net._connect(U[3]);
  for (let i = 0; i < 100 && !(rel(3) && rel(3).open); i++) await sleep(50);
  await pub(mk(5000)); await sleep(300);
  r.rate_pesado_pausa_todo = net.relayCooling(rel(3)) === true && rel(3).limitKind === 'rate' && !rel(3).bulkLim;
  r.P5 = r.rate_pesado_pausa_todo;

  // P6
  // CI 3184: la pausa de lo pesado dura 6 h; si la prueba corre de 18:00 a 24:00 (hora del reloj) el «hasta» cae al día siguiente y
  // el diagnóstico lo escribe con su fecha («hasta 30-11 01:23:36»): la comprobación exigía solo la hora y fallaba según la hora del día.
  const lines = net.relayLines();
  r.diag = lines;
  const l0 = lines[0] || '', l2 = lines[2] || '';
  r.P6 = lines.length === 4 && /EN PAUSA para lo PESADO/.test(l0) && l0.indexOf(NO_PESADO) > 0 && /desde (\d\d-\d\d )?\d\d:\d\d:\d\d hasta (\d\d-\d\d )?\d\d:\d\d:\d\d/.test(l0) && /política del relé/.test(l0) &&
    /para publicar TODO/.test(l2) && l2.indexOf(NO_WOT) > 0 && /2\.ª vez/.test(l2);

  // P7
  const c = (m) => { const x = MO.deRele(false, m); return x.error ? x.error.causa : 'ok'; };
  r.causas = [c('blocked: not allowed'), c('restricted: nope'), c(NO_WOT), c('rate-limited: x'), c('banned: y'), c('blocked: unpaid stuff'), c('invalid: z')];
  r.P7 = r.causas.join() === 'CASTIGADO,CASTIGADO,POLITICA,LIMITADO,CASTIGADO,CASTIGADO,INVALIDO';

  // P8 (dueño: «tipo de red e intensidad de señal» en el diagnóstico)
  const D = await importSrc('ui/diag_state.js');
  r.senal = [D._signalTxt({ net: 'Wi-Fi', sig: -75, down: 43000, up: 12000 }), D._signalTxt({ net: 'datos móviles', cell: 1, down: 800 }), D._signalTxt({ net: 'Wi-Fi' })];
  r.P8 = r.senal[0] === ' (señal -75 dBm DÉBIL, ≈43 Mbps de bajada, 12 Mbps de subida)' && r.senal[1] === ' (señal 1/4 DÉBIL, ≈800 kbps de bajada)' && r.senal[2] === '';
  // P10 (F-102): qué red de datos es (2G/3G/4G/5G; nada si el teléfono no lo dice, y nunca con Wi-Fi) y la gama del teléfono
  r.gen = [D._signalTxt({ net: 'datos móviles', gen: '3G', cell: 2 }), D._signalTxt({ net: 'datos móviles', gen: '' }), D._signalTxt({ net: 'Wi-Fi', gen: '4G' })];
  r.gama = [D._gamaTxt({ gama: 'baja', ram: 2800000000, cpu: 8 }), D._gamaTxt({ gama: 'baja', ram: 3900000000, cpu: 8, us: 1200 }), D._gamaTxt({}), D._gamaTxt(null)];
  r.P10 = r.gen[0] === ' (3G, señal 2/4)' && r.gen[1] === '' && r.gen[2] === '' && r.gama[0] === 'gama baja (memoria 2,8 GB, 8 núcleos)' && r.gama[1] === 'gama baja (memoria 3,9 GB, 8 núcleos, cálculo 1200 µs)' && r.gama[2] === '' && r.gama[3] === '';

  r.resultado = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('RELEPAUSA ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('RELEPAUSA {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
