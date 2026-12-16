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
    const relays = [0, 1, 2, 3, 4].map((i) => new NostrRelay(refuse[i] ? { refuse: () => SAY } : {}));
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
  r.H1_pesado_a_2_como_mucho = e1.reduce((a, b) => a + b, 0) <= 8 && e1.reduce((a, b) => a + b, 0) >= 4 && e1.filter((n) => n > 0).length >= 2;
  const b0 = W.evs().reduce((a, b) => a + b, 0); await W.net._publish(W.mk(40)); await sleep(200);
  r.H1_texto_a_todos = W.evs().reduce((a, b) => a + b, 0) - b0 === 5;
  r.eventos_pesados = e1;
  W = await mundo({ 0: 1, 1: 1 });
  const res = []; for (let i = 0; i < 4; i++) res.push(await W.net._publish(W.mk(5000)).then(() => true, () => false)); await sleep(300);
  const e3 = W.evs(), c3 = W.cool();
  r.H3_llega_por_reserva = res.every((x) => x === true) && e3[2] + e3[3] + e3[4] >= 4;
  r.H3_los_que_dicen_no_no_reciben_mas = e3[0] <= 1 && e3[1] <= 1;
  r.H2_pausa_solo_a_los_que_limitan = (!c3[2] && !c3[3] && !c3[4]) && (e3[0] === 0 || c3[0]) && (e3[1] === 0 || c3[1]);
  r.eventos_con_dos_que_dicen_no = e3;
  const ks = Object.keys(r).filter((k) => /^H/.test(k)); r.resultado = ks.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('RELEPESADO ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('RELEPESADO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); process.exit(1); });
