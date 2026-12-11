// (b)9 «relé mudo para escribir» (dueño 09-12 14:00: al entrar a un chat «Conectando…» y los mensajes tardan; AREAS (b)9). Un relé que
// reparte lo que leo pero NUNCA contesta OK a lo que publico no bajaba de puntos y seguía entrando en las 2 copias de cada sobre.
// Con 3 relés (1 mudo, 2 sanos), NetLink de verdad:
//  C1 tras 3 sobres sin OK, el mudo queda en pausa «no confirma» para publicar y baja de puntos (antes: 0,5 «sin datos», sin pausa)
//  C2 los sobres siguientes no van al mudo y cada uno se confirma (✓) en < 2 s
//  C3 un OK que llega tarde no se cuenta dos veces; el ÚLTIMO relé abierto no se pausa (que llegue manda)
//  C4 aviso temprano por OK, no por lo que llega: una conexión que recibe (NOTICE cada 0,5 s) pero no saca lo que escribo se da por
//     muerta en ~5 s (pregunta sin respuesta) y se reconecta; antes esperaba 12 s y no se reconectaba (rxAt fresco)
// Uso: node relemudo.js [dir_build]   (roja antes: node relemudo.js builds/<anterior>)
'use strict';
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'relemudo' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const mudo = new NostrRelay({ muteOk: true }), s1 = new NostrRelay(), s2 = new NostrRelay();
  const UM = await mudo.start(), U1 = await s1.start(), U2 = await s2.start();
  global.window = { NEXO_NET_RELAYS: [UM, U1, U2], NEXO_SPARE_RELAYS: [], NEXO_NO_JOIN: true };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const P = await importSrc('core/ruta/reles_puntos.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [], _onNetPayload: () => {} });
  net._saveState = () => {};
  [UM, U1, U2].forEach((u) => net._connect(u));
  for (let i = 0; i < 100 && net.openRelayUrls().length < 3; i++) await sleep(50);
  const ev = (txt) => S._event(net.randomKey(), S.KIND, [['p', 'a'.repeat(64)]], txt);
  const RM = net.relays.get(UM);
  // los sobres pasan por el mudo hasta la racha (se manda uno tras otro, como los textos)
  for (let i = 0; i < 6 && !net.relayCooling(RM, Date.now()); i++) { await net._publish(net._marcar(ev('a' + i), 'chat')).catch(() => {}); await sleep(4500); }
  const pausa = net.relayCooling(RM, Date.now()) && RM.limitKind === 'no-confirma';
  ok('C1_mudo_en_pausa_no_confirma', pausa, 'limitKind=' + RM.limitKind);
  const pm = P.puntuar((net._puntos || {})[UM], Date.now()), ps = P.puntuar((net._puntos || {})[U1], Date.now());
  ok('C1_mudo_baja_de_puntos', pm < 0.5 && pm < ps, 'mudo=' + pm + ' sano=' + ps);
  const antes = mudo.stats.events || 0, tiempos = [];
  for (let i = 0; i < 3; i++) { const t = Date.now(); await net._publish(net._marcar(ev('b' + i), 'chat')).catch(() => {}); tiempos.push(Date.now() - t); }
  ok('C2_no_va_al_mudo', (mudo.stats.events || 0) === antes, 'al mudo=' + ((mudo.stats.events || 0) - antes));
  ok('C2_confirmados_rapido', tiempos.every((t) => t < 2000), tiempos.join(','));
  // C3: OK tardío (ya contado sin OK) no suma otra vez; y el último relé abierto no se pausa
  const st0 = JSON.stringify((net._puntos || {})[UM]);
  const id = Array.from(RM._sinOkIds || [])[0];
  if (id) net._onRelayMsg(UM, RM, JSON.stringify(['OK', id, true, '']));
  ok('C3_ok_tardio_no_cuenta_doble', !!id && JSON.stringify((net._puntos || {})[UM]) === st0, 'id=' + !!id);
  const R1 = net.relays.get(U1), R2 = net.relays.get(U2);
  R2.coolUntil = Date.now() + 600000; RM.coolUntil = Date.now() + 600000; R1._sinOkN = 0;
  if (typeof net._sinOk === 'function') for (let i = 0; i < 3; i++) net._sinOk(R1, 'x' + i);
  ok('C3_ultimo_relé_no_se_pausa', typeof net._sinOk === 'function' && !net.relayCooling(R1, Date.now()), 'sin _sinOk');
  // C4: el único relé abierto con la conexión medio cerrada
  const md = new NostrRelay(), UD = await md.start();
  const net2 = new NetLink({ localNexoId: 'nxa0000002', getBLEContacts: () => [], _onNetPayload: () => {} });
  net2._saveState = () => {};
  window.NEXO_NET_RELAYS = [UD];
  net2._connect(UD);
  for (let i = 0; i < 100 && net2.openRelayUrls().length < 1; i++) await sleep(50);
  await sleep(300);
  const conns0 = md.stats.conns; md.medioCerrar(500);
  const t4 = Date.now(); let err4 = null;
  await net2._publish(net2._marcar(ev('c4'), 'chat')).catch((e) => { err4 = e; });
  const dt4 = Date.now() - t4;
  for (let i = 0; i < 60 && md.stats.conns === conns0; i++) await sleep(50);
  ok('C4_aviso_temprano_por_ok', !!err4 && dt4 < 8000, 'ms=' + dt4 + ' err=' + (err4 && err4.code));
  ok('C4_reconecta_la_conexion_medio_cerrada', md.stats.conns > conns0, 'conexiones ' + conns0 + '→' + md.stats.conns);
  md.stop();
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('RELEMUDO ' + JSON.stringify(r));
  [mudo, s1, s2].forEach((q) => q.stop());
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('RELEMUDO ' + JSON.stringify({ prueba: 'relemudo', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
