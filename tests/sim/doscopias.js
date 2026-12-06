// 06-12 (docs/PRESENCIA_RELES.md condición 8; diag. S24 3229: cada sobre iba a los 4–6 relés que lee el contacto, ×465 saludos/h, y los
// relés nos frenaron, «too many gift wraps»): HASTA 2 COPIAS aceptadas por sobre, en los 2 mejores de los que lee el destino, rotando; si
// uno no da OK a tiempo o dice que no, el siguiente; cerca del tope aprendido de un relé, a otro de los suyos ANTES del castigo.
// NetLink de verdad y 5 relés de prueba (R0…R3 los lee B; R4 no lo lee nadie):
//  C1  20 sobres a B (lee R0…R3): cada uno con 2 copias, ni una más; ninguna en R4; todos con ✓;
//  C2  rotando: los 4 relés de B reciben parecido (ninguno < 5 de las 40 copias);
//  C3  R2 no da el OK (conexión muda): cada sobre queda igual en 2 relés que contestan a tiempo (el siguiente de la reserva) y el ✓ no espera;
//  C4  R3 dice «rate-limited»: el sobre se rehace en otro de los suyos (2 aceptadas) y R3 queda en pausa;
//  C5  B2 lee solo R0 y R1: esos 2, los dos;
//  C6  R0 con tope aprendido de 5/min: no se le pasa de 4 en el minuto (se desvía antes) y nunca dice que no;
//  C7  el ✓ solo con OK de un relé que el destino lee (B3 lee solo R4, que dice que no: sin ✓ aunque otros acepten).
// Debe salir ROJA con la base (cada sobre a TODOS sus relés: 4 copias).
// Uso: node doscopias.js [dir_build]
'use strict';
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'doscopias' };
  const flags = { r3no: false, r4no: false };
  const rel = [
    new NostrRelay(), new NostrRelay(), new NostrRelay(),
    new NostrRelay({ refuse: () => (flags.r3no ? 'rate-limited: slow down' : null) }),
    new NostrRelay({ refuse: () => (flags.r4no ? 'blocked: no (prueba)' : null) }),
  ];
  const U = [];
  for (const x of rel) U.push(await x.start());
  const [R0, R1, R2, R3, R4] = U;
  global.window = { NEXO_NET_RELAYS: U.slice(), NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
  net._presTick = () => {}; net._presPublish = async () => false; net._saveState = () => {};
  U.forEach((u) => net._connect(u));
  for (let i = 0; i < 100 && [...net.relays.values()].filter((x) => x.open).length < 5; i++) await sleep(50);
  const mk = () => S.netMakeEvent(net.randomKey(), S.KIND, [['p', 'ab'.repeat(32)], ['expiration', String(Math.floor(Date.now() / 1000) + 600)]], 'x'.repeat(40));
  const B = 'nxb0000001', B2 = 'nxb0000002', B3 = 'nxb0000003';
  net._deliver(B, { h: 1, t: Date.now(), w: 1, lr: [R0, R1, R2, R3] });
  net._deliver(B2, { h: 1, t: Date.now(), w: 1, lr: [R0, R1] });
  net._deliver(B3, { h: 1, t: Date.now(), w: 1, lr: [R4] });
  await sleep(200);
  const copias = (id, which) => (which || [0, 1, 2, 3, 4]).filter((i) => rel[i].events.some((e) => e.id === id)).length;
  const enviar = async (nx, n, gap) => {
    const ids = [], oks = [];
    for (let i = 0; i < n; i++) { const ev = mk(); ids.push(ev.id); const t0 = Date.now(); oks.push(net._publish(ev, null, nx).then(() => Date.now() - t0, () => -1)); if (gap) await sleep(gap); }
    return { ids, ms: await Promise.all(oks) };
  };

  // C1 + C2
  const a = await enviar(B, 20, 30);
  await sleep(600);
  const c1 = a.ids.map((id) => copias(id));
  r.c1_copias = [...new Set(c1)].join(',');
  r.C1_dos_copias = c1.every((n) => n === 2) && a.ids.every((id) => copias(id, [4]) === 0) && a.ms.every((m) => m >= 0);
  const porRele = [0, 1, 2, 3].map((i) => a.ids.filter((id) => rel[i].events.some((e) => e.id === id)).length);
  r.c2_por_rele = porRele.join(',');
  r.C2_rotando = porRele.every((n) => n >= 5);

  // C3: R2 no da el OK (su conexión queda muda: ni guarda ni contesta)
  rel[2].muteAll();
  const c = await enviar(B, 8, 100);
  await sleep(5000);
  rel[2].dropAll();
  const c3 = c.ids.map((id) => copias(id, [0, 1, 3]));
  r.c3_copias_a_tiempo = c3.join(',');
  r.c3_ms_check = Math.max(...c.ms);
  r.C3_lento_al_siguiente = c3.every((n) => n >= 2) && c.ms.every((m) => m >= 0 && m < 3000);

  // C4: R3 dice que no por ritmo
  flags.r3no = true;
  const d = await enviar(B, 6, 50);
  await sleep(500);
  flags.r3no = false;
  const c4 = d.ids.map((id) => copias(id, [0, 1, 2]));
  r.c4_copias = c4.join(',');
  r.C4_rechazo_al_siguiente = c4.every((n) => n >= 2) && d.ms.every((m) => m >= 0) && net.relays.get(R3).coolUntil > Date.now();
  net.relays.get(R3).coolUntil = 0;

  // C5: B2 lee solo 2
  const e = await enviar(B2, 5, 30);
  await sleep(400);
  r.C5_lee_dos_esos_dos = e.ids.every((id) => copias(id, [0, 1]) === 2 && copias(id) === 2) && e.ms.every((m) => m >= 0);

  // C6: R0 con tope aprendido 5/min (minuto nuevo para todos)
  [...net.relays.values()].forEach((x) => { x._sentT = []; x._okT = []; });
  net.state.relayCupo = { [R0]: { cap: 5, at: Date.now() } };
  const no0 = rel[0].stats.rejected.length, ev0 = rel[0].stats.events || 0;
  const f = await enviar(B, 16, 30);
  await sleep(400);
  const a0 = (rel[0].stats.events || 0) - ev0;
  r.c6_a_R0 = a0;
  r.C6_desvia_antes_del_tope = a0 <= 4 && rel[0].stats.rejected.length === no0 && f.ids.every((id) => copias(id) === 2);
  net.state.relayCupo = {};

  // C7: ✓ solo de uno que el destino lee
  flags.r4no = true;
  const g = await enviar(B3, 1, 0);
  flags.r4no = false;
  r.C7_check_solo_de_los_suyos = g.ms[0] === -1 && copias(g.ids[0], [0, 1, 2, 3]) === 0;

  const ok = Object.keys(r).filter((k) => /^C\d/.test(k)).every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DOSCOPIAS ' + JSON.stringify(r));
  rel.forEach((q) => q.stop());
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DOSCOPIAS ' + JSON.stringify({ prueba: 'doscopias', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
