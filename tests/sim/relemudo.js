// (b)9 «relé mudo para escribir» (dueño 09-12 14:00: al entrar a un chat «Conectando…» y los mensajes tardan; AREAS (b)9). Un relé que
// reparte lo que leo pero NUNCA contesta OK a lo que publico no bajaba de puntos y seguía entrando en las 2 copias de cada sobre.
// Con 3 relés (1 mudo, 2 sanos), NetLink de verdad:
//  C1 tras 3 sobres sin OK, el mudo queda en pausa «no confirma» para publicar y baja de puntos (antes: 0,5 «sin datos», sin pausa)
//  C2 los sobres siguientes no van al mudo y cada uno se confirma (✓) en < 2 s
//  C3 un OK que llega tarde no se cuenta dos veces; el ÚLTIMO relé abierto no se pausa (que llegue manda)
//  C4 aviso temprano por OK, no por lo que llega: una conexión que recibe (NOTICE cada 0,5 s) pero no saca lo que escribo se da por
//     muerta en ~5 s (pregunta sin respuesta) y se reconecta; antes esperaba 12 s y no se reconectaba (rxAt fresco)
//  C5 (T-RELEMUDO) lo mismo con el OK de OTRO envío anterior (el aviso de presencia al conectar) todavía en camino: llega después de mandar el sobre y no prueba que ese
//     sobre salga. Pasaba por viva: 12 s sin aviso y sin reconectar. El OK viejo se suelta a mano, justo tras mandar (sin tiempos fijos)
//  C6 un relé lento pero vivo (contesta a los 4 s) no se reconecta: el sobre se confirma
//  C7 (lectura en frío) línea lenta pero viva: el OK de algo anterior llega pasados los 3 s y el del sobre a los 6 s: no se corta
//  C8 (lectura en frío) la conexión se relevó (cambio de red) después de mandar el sobre: la nueva, recién abierta, no se corta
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
  // C5: el OK de un envío anterior llega con el sobre ya mandado
  const mv = new NostrRelay(), UV = await mv.start();
  const net3 = new NetLink({ localNexoId: 'nxa0000003', getBLEContacts: () => [], _onNetPayload: () => {} });
  net3._saveState = () => {};
  window.NEXO_NET_RELAYS = [UV];
  // el envío anterior es el aviso de presencia que la app manda sola al conectar: su OK se retiene hasta que el sobre ya salió
  const alta = net3._onRelayMsg, manda = net3._send;
  let guardado = null, soltar = null, pres = null;
  net3._send = function(x, m) { if (!pres && m[0] === 'EVENT' && m[1].kind === 30078) pres = m[1].id; return manda.apply(this, arguments); };
  net3._onRelayMsg = function(u, x, d) { if (pres && !guardado && String(d).indexOf('"OK","' + pres) >= 0) { guardado = [u, x, d]; soltar(); return; } return alta.apply(this, arguments); };
  const retenido = new Promise((res) => { soltar = res; });
  net3._connect(UV);
  await Promise.race([retenido, sleep(10000)]);
  const conns1 = mv.stats.conns; mv.medioCerrar(500);
  const t5 = Date.now(); let err5 = null;
  const p5 = net3._publish(net3._marcar(ev('c5'), 'chat')).catch((e) => { err5 = e; });
  await sleep(20);
  if (guardado) alta.apply(net3, guardado);
  await p5;
  const dt5 = Date.now() - t5;
  for (let i = 0; i < 60 && mv.stats.conns === conns1; i++) await sleep(50);
  ok('C5_ok_viejo_no_prueba_nada', !!guardado && !!err5 && dt5 < 8000, 'retenido=' + !!guardado + ' ms=' + dt5 + ' err=' + (err5 && err5.code));
  ok('C5_reconecta', mv.stats.conns > conns1, 'conexiones ' + conns1 + '→' + mv.stats.conns);
  mv.stop();
  // C6: lento pero vivo
  const ml = new NostrRelay(), UL = await ml.start();
  const net4 = new NetLink({ localNexoId: 'nxa0000004', getBLEContacts: () => [], _onNetPayload: () => {} });
  net4._saveState = () => {};
  window.NEXO_NET_RELAYS = [UL];
  net4._connect(UL);
  for (let i = 0; i < 100 && net4.openRelayUrls().length < 1; i++) await sleep(50);
  const conns2 = ml.stats.conns; ml.opts.latencyMs = 4000;
  let err6 = null;
  await net4._publish(net4._marcar(ev('c6'), 'chat')).catch((e) => { err6 = e; });
  ok('C6_lento_pero_vivo_no_se_corta', !err6 && ml.stats.conns === conns2, 'err=' + (err6 && err6.code) + ' conexiones ' + conns2 + '→' + ml.stats.conns);
  ml.stop();
  // C7 y C8: una conexión propia cada una
  const abre = async (nx) => {
    const m = new NostrRelay(), U = await m.start(), n = new NetLink({ localNexoId: nx, getBLEContacts: () => [], _onNetPayload: () => {} });
    n._saveState = () => {}; window.NEXO_NET_RELAYS = [U]; n._connect(U);
    for (let i = 0; i < 100 && n.openRelayUrls().length < 1; i++) await sleep(50);
    return { m, U, n, x: n.relays.get(U), c: m.stats.conns };
  };
  const c7 = async () => {
    const a = await abre('nxa0000005'), previo = ev('c7previo');
    a.m.opts.latencyMs = 3500; a.n._publish(a.n._marcar(previo, 'chat')).catch(() => {}); // su OK llega a los 3,5 s
    await sleep(100); a.m.opts.latencyMs = 6000;
    let e = null; await a.n._publish(a.n._marcar(ev('c7'), 'chat')).catch((q) => { e = q; });
    ok('C7_linea_lenta_no_se_corta', !e && a.m.stats.conns === a.c, 'err=' + (e && e.code) + ' conexiones ' + a.c + '→' + a.m.stats.conns);
    a.m.stop();
  };
  const c8 = async () => {
    const a = await abre('nxa0000006'); a.m.medioCerrar(500);
    const p = a.n._publish(a.n._marcar(ev('c8'), 'chat')).catch(() => {});
    await sleep(3500); a.n._relevo(a.U, a.x);
    await p; await sleep(300);
    ok('C8_la_recien_relevada_no_se_corta', a.m.stats.conns === a.c + 1, 'conexiones ' + a.c + '→' + a.m.stats.conns);
    a.m.stop();
  };
  await Promise.all([c7(), c8()]);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('RELEMUDO ' + JSON.stringify(r));
  [mudo, s1, s2].forEach((q) => q.stop());
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('RELEMUDO ' + JSON.stringify({ prueba: 'relemudo', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
