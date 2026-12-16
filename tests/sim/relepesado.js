// F14 (CONF f1): lo PESADO (trozos de archivo, ≥4000 letras) sin anuncio de «dónde lee» y sin `only` NO inunda a todos los relés: los 2 mejores
// (rotando) y la reserva de 1 en 1 si uno dice no; el que limita queda en pausa él solo; el texto y lo ligero siguen a todos.
//  H1 con 5 relés abiertos cada trozo pesado llega a ≤ 2 relés y un texto a los 5
//  H2 si uno de los elegidos limita, queda en pausa SOLO ese, el trozo entra por la reserva y los demás no se pausan
//  H3 si los dos primeros dicen no, el trozo igual llega (reserva) y los que dicen no no reciben los siguientes
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
(async () => {
  const r = { prueba: 'relepesado' };
  const SAY = 'rate-limited: too many gift wraps from this address, try again later';
  async function mundo(refuse) {
    const relays = [0, 1, 2, 3, 4].map((i) => new NostrRelay(refuse[i] === 'm' ? { muteOk: true } : refuse[i] ? { refuse: () => SAY } : {}));
    const U = []; for (const x of relays) U.push(await x.start());
    global.window = { NEXO_NET_RELAYS: U, NEXO_SPARE_RELAYS: [] };
    const { NetLink } = await importSrc('net/net_link.js'); const S = await importSrc('net/net_link_shared.js');
    const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] }); net._presTick = () => {}; net._presPublish = async () => false;
    U.forEach((u) => net._connect(u)); for (let i = 0; i < 100 && net.openRelayUrls().length < 5; i++) await sleep(50);
    const mk = (len) => S.netMakeEvent(net.randomKey(), S.KIND, [['p', 'ab'.repeat(32)], ['expiration', String(Math.floor(Date.now() / 1000) + 600)]], 'x'.repeat(len));
    return { relays, U, net, mk, evs: () => relays.map((x) => x.stats.events || 0), cool: () => U.map((u) => !!net.relayCooling(net.relays.get(u), Date.now(), true)) };
  }
  let W = await mundo({});
  for (let i = 0; i < 4; i++) await W.net._publish(W.mk(5000));
  await sleep(300); const e1 = W.evs();
  r.H1_pesado_a_2_como_mucho = e1.reduce((a, b) => a + b, 0) <= 8 && e1.reduce((a, b) => a + b, 0) >= 4 && e1.filter((n) => n > 0).length >= 3; // F14 CAMBIOS (4): 4 trozos a 2 relés cada uno ROTAN: ≥ 3 relés distintos
  const b0 = W.evs().reduce((a, b) => a + b, 0); await W.net._publish(W.mk(40)); await sleep(200);
  r.H1_texto_a_todos = W.evs().reduce((a, b) => a + b, 0) - b0 === 5;
  r.eventos_pesados = e1;
  W = await mundo({ 0: 1, 1: 1 });
  const res = []; for (let i = 0; i < 4; i++) res.push(await W.net._publish(W.mk(5000)).then(() => true, () => false)); await sleep(300);
  const e3 = W.evs(), c3 = W.cool();
  r.H3_llega_por_reserva = res.every((x) => x === true) && e3[2] + e3[3] + e3[4] >= 4;
  r.H2_el_que_limita_fue_elegido_y_hubo_reserva = (e3[0] + e3[1] >= 1) && (c3[0] || c3[1]) && e3[2] + e3[3] + e3[4] >= 4; // F14 CAMBIOS (6)
  r.H3_los_que_dicen_no_no_reciben_mas = e3[0] <= 1 && e3[1] <= 1;
  r.H2_pausa_solo_a_los_que_limitan = (!c3[2] && !c3[3] && !c3[4]) && (e3[0] === 0 || c3[0]) && (e3[1] === 0 || c3[1]);
  r.eventos_con_dos_que_dicen_no = e3;
  // F14 CAMBIOS (1) c1: tras el límite (429) de los relés 0 y 1 para lo pesado, lo pesado los salta (relayCooling bulk) pero un TEXTO del usuario no espera ni se pausa
  r.C1_pausa_solo_para_lo_pesado = W.net.relayCooling(W.net.relays.get(W.U[0]), Date.now(), true) === true && W.net.relayCooling(W.net.relays.get(W.U[2]), Date.now(), true) === false;
  { const b = W.evs(); const tx = Date.now(); const okT = await W.net._publish(W.mk(40)).then(() => true, () => false); await sleep(200); const a = W.evs();
    r.C1_texto_no_espera_tras_el_archivo = okT === true && Date.now() - tx < 3000 && a[2] + a[3] + a[4] - (b[2] + b[3] + b[4]) >= 3; }
  // F14 CAMBIOS (5): los 2 mejores «mudos» (guardan pero no confirman): a los 4 s sale por la reserva y el trozo llega al menos a un relé que sí confirma
  W = await mundo({ 0: 'm', 1: 'm', 2: 'm', 3: 'm' });
  const t0 = Date.now(); const rm = await W.net._publish(W.mk(5000)).then(() => true, () => false); await sleep(200);
  r.H4_rele_mudo_sale_por_reserva = rm === true && W.evs()[4] >= 1 && Date.now() - t0 < 15000;
  // F14 CAMBIOS (7): todos dicen no → rechazo limpio (NET_REJECTED), sin colgarse
  W = await mundo({ 0: 1, 1: 1, 2: 1, 3: 1, 4: 1 });
  const t1 = Date.now(); const code = await Promise.race([W.net._publish(W.mk(5000)).then(() => 'ok', (e) => (e && e.code) || 'error'), sleep(20000).then(() => 'cuelga')]);
  r.H5_todos_no_rechazo_limpio = code === 'NET_REJECTED' && Date.now() - t1 < 15000;
  const ks = Object.keys(r).filter((k) => /^H/.test(k)); r.resultado = ks.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('RELEPESADO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('RELEPESADO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); process.exit(1); });
