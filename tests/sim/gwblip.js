// 03-12 (diag. vivo + S24 11:54–11:56, al sol con Wi-Fi débil): el S24 prestaba internet al vivo (sin red) y pasaba de Wi-Fi a datos;
// sus relés volvían en 0,4 s pero cortaba la sesión del puente AL MOMENTO («sin internet») y el vivo quedaba 7–14 s sin internet y
// sin camino con todos, cada 20–30 s.
//  B1  un «sin internet» del que presta no corta la sesión antes de 15 s; pasado ese rato, sí;
//  B2  si el relé de una sesión abierta se cae, el aviso al que pide lleva «reabre ya» (r:1);
//  B3  una sesión pedida durante el corte no recibe «no»: se abre en cuanto vuelve su internet;
//  B4  el que pide, con «reabre ya», reintenta en ~1 s (antes: la espera creciente del relé).
//  B5  (AREAS 🔴3) el que PRESTA: con Bluetooth listo con quien le presta, «internet» con él no es otro camino (pasa por ese mismo
//      Bluetooth): canReach falso; sí lo es si él dice que tiene internet propio o si el Bluetooth se cae.
//  B6  (auditoría 06-12, hallazgo 3) los tiempos del puente son los del vector común con el nativo (tests/vectores/gw_puente.json;
//      GwServeTest.kt comprueba los de GwServe.kt contra el mismo archivo).
//  B7  (auditoría 06-12, hallazgo 13) una sesión pedida al empezar un corte de ~9 s (dentro del margen de 15 s) no recibe «no» (antes:
//      12 × 700 ms = 8,4 s); se abre con el aviso de que volvió el relé.
// Uso: node gwblip.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } }; global.dispatchEvent = () => true; global.addEventListener = () => {};
  const { GwLink, GW_SRV_CONF } = await importSrc('net/gw_link.js');
  const R = 'wss://relay.snort.social', r = { prueba: 'gwblip' };
  const relays = new Map([[R, { open: true }]]), socks = [];
  const net = { me: () => 'nxcccccccc', relays, relayUrls: () => [R], _newSocket: () => { const w = { close() {}, send() {} }; socks.push(w); return w; } };
  const g = new GwLink(net), sent = [];
  g._tx = (dev, o) => sent.push(o);
  g._neighbors = () => new Map([['nxaaaaaaaa', 'AA:00']]);
  g.handle({ type: 'ig', op: 'o', from: 'nxaaaaaaaa', s: '0123456789ab', u: R }, 'AA:00');
  socks[0].onopen();
  const key = 'nxaaaaaaaa|0123456789ab', t0 = Date.now();
  relays.get(R).open = false;                      // cambio de red del que presta
  g._srvTick(t0); g._srvTick(t0 + 5000);
  r.B1_espera = g.sess.has(key);
  g._srvTick(t0 + 16000);
  r.B1_corta_despues = !g.sess.has(key);
  // B2: sesión abierta cuyo relé se cae
  relays.get(R).open = true; g._noShareAt = 0; sent.length = 0;
  g.handle({ type: 'ig', op: 'o', from: 'nxaaaaaaaa', s: '0123456789ac', u: R }, 'AA:00');
  socks[1].onopen(); sent.length = 0; socks[1].onclose();
  r.B2_reabre_ya = sent.some((o) => o.op === 'x' && o.r === 1);
  // B3: pide durante el corte → nada de «no»; al volver el internet, se abre
  relays.get(R).open = false; g._noShareAt = 0; g._srvTick(Date.now()); sent.length = 0; const n0 = socks.length;
  g.handle({ type: 'ig', op: 'o', from: 'nxaaaaaaaa', s: '0123456789ad', u: R }, 'AA:00');
  await sleep(800);
  const sinNo = !sent.some((o) => o.op === 'k' && !o.ok);
  relays.get(R).open = true; g.realBack(); await sleep(100);   // 06-12 (hallazgo 13): el aviso real de que volvió un relé (net_relays → realBack)
  r.B3_abre_al_volver = sinNo && socks.length === n0 + 1;
  // B7 (auditoría 06-12, hallazgo 13): corte de ~9 s, DENTRO del margen de 15 s: antes 12 × 700 ms = 8,4 s y «no»; ahora espera y se abre
  g.sess.clear(); relays.get(R).open = false; g._noShareAt = 0; g._srvTick(Date.now()); sent.length = 0; const n7 = socks.length;
  g.handle({ type: 'ig', op: 'o', from: 'nxaaaaaaaa', s: '0123456789a7', u: R }, 'AA:00');
  await sleep(9200);
  const sinNo7 = !sent.some((o) => o.op === 'k' && !o.ok);
  relays.get(R).open = true; g.realBack(); await sleep(100);
  r.B7_corte_de_9s_no_dice_no = sinNo7 && socks.length === n7 + 1;
  r.B7_dat = { sinNo: sinNo7, abiertas: socks.length - n7 };
  // B8: si el margen vence sin internet, la sesión guardada SÍ recibe «no» (no se queda esperando para siempre)
  g.sess.clear(); relays.get(R).open = false; g._noShareAt = 0; g._srvTick(Date.now()); g._noShareAt = Date.now() - 14700; sent.length = 0;
  g.handle({ type: 'ig', op: 'o', from: 'nxaaaaaaaa', s: '0123456789a8', u: R }, 'AA:00');
  const antes8 = sent.some((o) => o.op === 'k' && !o.ok);
  await sleep(700);
  r.B8_vence_el_margen_dice_no = !antes8 && sent.some((o) => o.op === 'k' && !o.ok && o.s === '0123456789a8');
  relays.get(R).open = true; g._noShareAt = 0;
  // B4: el que pide
  const c = new GwLink({ me: () => 'nxdddddddd', relays: new Map([['gw:nxbbbbbbbb', { backoff: 8000, retryAt: Date.now() + 8000 }]]) });
  c._tx = () => {}; let ticks = 0; c.tick = () => { ticks++; };
  c.bridges.set('nxbbbbbbbb', { nx: 'nxbbbbbbbb', dev: 'BB:00', key: 'gw:nxbbbbbbbb', url: R });
  c.socks.set('0123456789ae', { br: c.bridges.get('nxbbbbbbbb'), _end() {} });
  c.handle({ type: 'ig', op: 'x', from: 'nxbbbbbbbb', s: '0123456789ae', r: 1 }, 'BB:00');
  const rr = c.net.relays.get('gw:nxbbbbbbbb');
  await sleep(1200);
  r.B4_reintenta_pronto = rr.retryAt - Date.now() < 1000 && rr.backoff === 2000 && ticks >= 1;
  // B5: NetLink real del que presta
  const { NetLink } = await importSrc('net/net_link.js');
  const nl = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] }), X = 'nxbbbbbbbb';
  nl.relays.set('wss://r', { open: true }); nl.peers.set(X, { up: true }); nl.pairs.set(X, {});
  let est = null;
  nl.ble = { _bleReadyFor: (nx) => (nx === X ? 'AA:BB' : null), calidad: { estDe: () => est } };
  const b5 = { sin_prestar: nl.canReach(X) };
  nl.gw.sess.set(X + '|s1', { from: X, open: true, dev: 'AA:BB' });
  b5.prestando = nl.canReach(X);
  est = { i: 'p' }; b5.prestado_dicho = nl.canReach(X);
  est = { i: 'd' }; b5.con_datos_propios = nl.canReach(X);
  est = null; nl.ble._bleReadyFor = () => null; b5.bt_caido = nl.canReach(X);
  r.B5_dat = b5;
  r.B5_no_es_otro_camino = b5.sin_prestar === true && b5.prestando === false && b5.prestado_dicho === false && b5.con_datos_propios === true && b5.bt_caido === true;
  const V = require('../vectores/gw_puente.json');
  r.B6_vector_comun = !!GW_SRV_CONF && Object.keys(V).filter((k) => k !== '_').every((k) => GW_SRV_CONF[k] === V[k]);
  r.resultado = ['B6_vector_comun', 'B1_espera', 'B1_corta_despues', 'B2_reabre_ya', 'B3_abre_al_volver', 'B7_corte_de_9s_no_dice_no', 'B8_vence_el_margen_dice_no', 'B4_reintenta_pronto', 'B5_no_es_otro_camino'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('GWBLIP ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GWBLIP ' + JSON.stringify({ prueba: 'gwblip', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
