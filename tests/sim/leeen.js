// Fase 1 (internet) del contrato de los caminos, 28-11 (docs/CONTRATO_CAMINOS_28-11.md §B.5): «dónde leo» y «publicar donde el otro lee».
// Caso real: diag. S24 27-11 21:53 (3160): los relés de siempre del S24 limitaban, entraban los de RESERVA y lo que salía solo por ellos daba ✓
// sin llegar nunca (el S23 no los leía). Relés simulados: 2 de siempre (r0, r1), 2 de reserva (s0 que A solo escucha, s1 que A usa para publicar).
//  E1  el saludo lleva mi lista de lectura (lr) y quien lo recibe la guarda (sobrevive en el estado; caduca a las 24 h);
//  E2  B lee en r0, r1 y s0; r0 y r1 en pausa: el sobre va SOLO a s0 (una reserva que A solo escucha) y no a s1 (que B no lee);
//  E3  B lee solo en r0 y r1, los dos en pausa: queda pendiente al momento SIN mandar nada (y lo reconoce como espera, no como fallo);
//  E4  ninguno de los de B abierto: pendiente «en espera» sin mandar nada; un anuncio con relés que no conozco se ignora (como hasta hoy);
//  E5  sin anuncio: como hasta la 3167 (los míos abiertos sin pausa que no son solo de escucha);
//  E7  «listo por internet» solo con alguno de SUS relés abierto y sin pausa (si no, se abre uno suyo);
//  E8  saludo con su reloj adelantado (≤ 5 s): oído al instante, lastRx nunca en el futuro;
//  E9  al abrir la app, lo primero que recibe el teléfono ya lleva los de reserva (F-240);
//  E6  la parte nativa recibe lo mismo: lo que escucho (también lo), dónde lee cada contacto y las pausas; y las pausas que pone el nativo
//      se respetan al volver la app.
// Uso: node leeen.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'leeen' };
  const relays = [new NostrRelay(), new NostrRelay(), new NostrRelay(), new NostrRelay()];
  const U = [];
  for (const x of relays) U.push(await x.start());
  const [R0, R1, S0, S1] = U;
  global.window = { NEXO_NET_RELAYS: [R0, R1], NEXO_SPARE_RELAYS: [S0, S1] };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const H = await importSrc('ui/ble_helpers.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
  net._presTick = () => {}; net._presPublish = async () => false; // 06-12: el aviso de presencia (uno por persona) lo prueban traficoreles/presenciae2e; aquí se cuentan los sobres a B
  U.forEach((u) => net._connect(u));
  for (let i = 0; i < 100 && net.openRelayUrls().length + 0 < 4 && [...net.relays.values()].filter((x) => x.open).length < 4; i++) await sleep(50);
  // A: s0 solo de escucha, s1 en uso para publicar
  net.relays.get(S0).lo = true; net.relays.get(S1).lo = false;
  const mk = () => S.netMakeEvent(net.randomKey(), S.KIND, [['p', 'ab'.repeat(32)], ['expiration', String(Math.floor(Date.now() / 1000) + 600)]], 'x'.repeat(40));
  const evs = () => relays.map((x) => x.stats.published);
  const B = 'nxb0000001';

  // E1
  const lr = net.myReads();
  net._deliver(B, { h: 1, t: Date.now(), w: 1, lr: [R0, R1, S0] });
  r.mi_lista = lr.length;
  r.guardado = JSON.stringify(net.state.peerLee && net.state.peerLee[B] && net.state.peerLee[B].lee);
  r.E1 = lr.length === 4 && [R0, R1, S0].every((u) => (net.peerReads(B) || []).indexOf(u) >= 0);

  // E2
  const far = Date.now() + 60000;
  net.relays.get(R0).coolUntil = far; net.relays.get(R1).coolUntil = far;
  const e0 = evs();
  const ok2 = await net._publish(mk(), null, B).then(() => true, (e) => String(e.message));
  await sleep(200);
  const e1 = evs();
  r.E2_reparto = e1.map((v, i) => v - e0[i]);
  r.E2 = ok2 === true && r.E2_reparto.join() === '0,0,1,0';

  // E3
  net._deliver(B, { h: 1, t: Date.now() + 1, w: 1, lr: [R0, R1] });
  const err3 = await net._publish(mk(), null, B).then(() => null, (e) => e);
  await sleep(200);
  const e2 = evs();
  r.E3_mandados = e2.reduce((a, b) => a + b, 0) - e1.reduce((a, b) => a + b, 0);
  r.E3 = !!err3 && err3.code === 'NET_REJECTED' && H._resendWaitErr(err3) && H._failStatus(err3) === 'pending' && r.E3_mandados === 0;

  // E4
  net.relays.get(R0).coolUntil = 0; net.relays.get(R1).coolUntil = 0;
  const w0 = net.relays.get(R0).ws, w1 = net.relays.get(R1).ws;
  net.relays.get(R0).open = false; net.relays.get(R1).open = false;
  const err4 = await net._publish(mk(), null, B).then(() => null, (e) => e);
  net.relays.get(R0).open = true; net.relays.get(R1).open = true;
  const e3 = evs();
  r.E4_mandados = e3.reduce((a, b) => a + b, 0) - e2.reduce((a, b) => a + b, 0);
  net._deliver(B, { h: 1, t: Date.now() + 2, w: 1, lr: ['wss://relay.de-otro.example'] });
  r.E4_ajeno = net.peerReads(B);
  r.E4 = !!err4 && H._resendWaitErr(err4) && H._failStatus(err4) === 'pending' && r.E4_mandados === 0 && r.E4_ajeno === null && !!w0 && !!w1;

  // E5
  net.relays.get(S0).lo = true; net.relays.get(S1).lo = false; net._spareCheck = () => {}; net._spareOn = [S1];
  const ok5 = await net._publish(mk(), null, 'nxc0000001').then(() => true, () => false);
  await sleep(200);
  const e4 = evs();
  r.E5_reparto = e4.map((v, i) => v - e3[i]);
  r.E5 = ok5 && r.E5_reparto.join() === '1,1,0,1';

  // E6
  net._deliver(B, { h: 1, t: Date.now() + 3, w: 1, lr: [R0, S0] });
  net.relays.get(R1).coolUntil = Date.now() + 90000; net.relays.get(R1).limitKind = 'rate'; net.relays.get(R1).limitN = 1; net.relays.get(R1).limitAt = Date.now();
  let cfg = null;
  const pl = { netBgConfig: async (c) => { cfg = c; return {}; }, netBgDrain: async () => ({ events: [], gaps: {}, cool: { [R0]: { kind: 'ban', n: 1, at: Date.now(), hasta: Date.now() + 600000 } } }) };
  net._netContacts = () => [{ nexoId: B, publicKey: 'x', name: 'B', nt: 1 }];
  net._pair = async () => ({ kraw: new Uint8Array(32) });
  global.window.Capacitor = { Plugins: { NexoBLE: pl } };
  // F-25 (parte nativa): se le dice al nativo hasta dónde oí cada relé, con el margen. F-215: también al que va en vivo (su conexión puede estar muerta sin saberlo: NetBgRelevoTest r5)
  const st0 = [net.state.lastSeen, net.state.seenBy], ra = net.relays.get(R0), rb = net.relays.get(R1), ant = [ra, rb].map((x) => [x.open, x.sub, x.liveSub, x.markOk]);
  const hace = Date.now() - 600000; net.state.lastSeen = Date.now(); net.state.seenBy = { [R0]: hace, [R1]: hace };
  ra.open = true; ra.sub = ra.liveSub = 's0'; ra.markOk = true; rb.open = false; rb.sub = rb.liveSub = null;
  await net._bgConfig();
  r.E6b_marcas = cfg && cfg.sb; r.E6b = !!cfg && cfg.mg >= 120000 && JSON.stringify(cfg.sb) === JSON.stringify({ [R0]: hace - cfg.mg, [R1]: hace - cfg.mg });
  [ra, rb].forEach((x, i) => { [x.open, x.sub, x.liveSub, x.markOk] = ant[i]; }); [net.state.lastSeen, net.state.seenBy] = st0;
  r.E6_cfg = cfg ? { lo: cfg.lo, lee: cfg.contacts && cfg.contacts[0] && cfg.contacts[0].lee, cool: Object.keys(cfg.cool || {}) } : 'sin llamada';
  await net._drainBg();
  r.E6_pausa_del_nativo = net.relayCooling(net.relays.get(R0));
  r.E6 = !!cfg && cfg.lo.join() === S0 && net.relays.get(S0).lo === true && (cfg.contacts[0].lee || []).join() === [R0, S0].join() && cfg.cool[R1] && cfg.cool[R1].hasta > Date.now() && r.E6_pausa_del_nativo === true;

  // E7 (04-12, CALIDAD_CAMINOS M3): «internet listo» con B solo si tengo abierto (y sin pausa) alguno de los relés que ÉL lee; si no,
  //     el enrutador no debe elegir internet (el sobre quedaría en espera) y se abre uno de los suyos.
  // 21-12 (E7 intermitente en zona): cada _deliver de E1–E6 lanzaba un tick() real y asíncrono (resuscribe, reescribe p.up, reconecta)
  //     que se cruzaba con E7; E7 no prueba el tick (_theirsTick va a mano). Sin ticks y con R0 y S0 con ws vivo antes de medir.
  net.tick = async () => {};
  for (let i = 0; i < 100 && ![R0, S0].every((u) => { const x = net.relays.get(u); return x && x.open && x.ws; }); i++) await sleep(50);
  const estado = () => { const p = net._peer(B), l = net.peerReads(B); return { up: p.up, on: net.online(), oido: net.oidoAhora(B), lee: (l || []).length, rw: (l || []).map((u) => { const x = net.relays.get(u); return x ? [!!x.open, !!x.ws] : null; }) }; };
  net._peer(B).up = true; net.pairs.set(B, net.pairs.get(B) || {});
  r.E7_estado = estado();
  const abiertos = []; net.ensureRelay = (u) => { abiertos.push(u); return Promise.resolve(); };
  const s0 = net.relays.get(S0), r0 = net.relays.get(R0);
  r.E7_con_s0 = net.canReach(B);                 // lee en R0 (en pausa) y S0 (abierto): sí
  s0.open = false; net._theirsAt = new Map();
  r.E7_r0_en_pausa = net.canReach(B);           // R0 abierto EN PAUSA, S0 cerrado: sí (CI 3217: la pausa es pasajera; el sobre espera)
  const r0open = r0.open; r0.open = false; net._theirsAt = new Map();
  r.E7_sin_ninguno = net.canReach(B);            // ninguno suyo abierto: no, y se abre uno de los suyos
  if (typeof net._theirsTick === 'function') net._theirsTick(); // 06-12 (auditoría): abrir uno suyo lo hace el tick, no la consulta canReach
  r.E7_abre_suyo = abiertos.indexOf(S0) >= 0 || abiertos.indexOf(R0) >= 0;
  r0.open = r0open; r0.coolUntil = 0;
  r.E7_r0_libre = net.canReach(B);               // R0 sin pausa: sí
  s0.open = true;
  r.E7 = r.E7_con_s0 === true && r.E7_r0_en_pausa === true && r.E7_sin_ninguno === false && r.E7_abre_suyo && r.E7_r0_libre === true;

  // E8 (21-12, CI rev/d9d01e3: E7 intermitente): un saludo con su reloj 2 s adelantado (dentro de g1, FUTURO_MS 5 s) cuenta como oído YA:
  //     «oído» se guarda tope ahora (como peerRx); sin tope, oidoFresco ve «reloj atrás» y canReach da false hasta que pase su hora.
  net._deliver(B, { h: 1, t: Date.now() + 2000, w: 1, lr: [R0, S0] });
  r.E8_adelantado_oido = net.oidoAhora(B) === true;   // el hecho F1 #20 (canReach suma el estado de relés que E7 dejó tocado)
  r.E8_canReach_info = net.canReach(B);
  r.E8_estado = estado();
  r.E8_no_futuro = !(net._peer(B).lastRx > Date.now());
  const rxAntes = net._peer(B).lastRx;
  net._deliver(B, { h: 1, t: Date.now() + 60000, w: 1, lr: [R0, S0] }); // > FUTURO_MS (5 s): no cuenta como oído (g1)
  r.E8_muy_futuro_no = net._peer(B).lastRx === rxAntes;
  r.E8 = r.E8_adelantado_oido && r.E8_no_futuro && r.E8_muy_futuro_no;

  // E9 (F-240): al abrir la app, lo PRIMERO que se le dice al teléfono ya lleva los de reserva que se escuchan. Sin ellos cerraba esas conexiones, ya
  //     identificadas («relé quitado»), y a los segundos se le volvían a dar.
  const cfgs = []; global.window.Capacitor.Plugins.NexoBLE = { netBgConfig: async (c) => { cfgs.push(c.lo.slice().sort().join()); return {}; }, netBgDrain: async () => ({ events: [] }) };
  const otra = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] }); otra._presTick = () => {}; otra._presPublish = async () => false;
  await otra.tick(); for (let i = 0; i < 100 && [...otra.relays.values()].filter((x) => x.open).length < 2; i++) await sleep(50);
  await otra.tick(); await sleep(300); await otra._bgConfig(); r.E9_lo = cfgs.map((x) => x.split(',').filter(Boolean).length); r.E9 = cfgs.length > 0 && cfgs.every((x) => x === [S0, S1].sort().join());
  const ok = r.E9 && r.E1 && r.E2 && r.E3 && r.E4 && r.E5 && r.E6 && r.E6b && r.E7 && r.E8;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('LEEEN ' + JSON.stringify(r));
  try { net._closeAll(); net.relays.forEach((x) => { x.retryAt = Date.now() + 9e6; }); clearInterval(net._timer); } catch (e) {}
  for (const x of relays) await x.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('LEEEN {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
