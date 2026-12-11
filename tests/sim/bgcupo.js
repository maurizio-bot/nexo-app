// 10-12 (AREAS (b)8, «ráfaga al abrir la app»; diag. 3264: damus «you are noting too much» al PRIMER sobre tras volver a la app): con la
// app oculta publica la parte nativa (NetBg: ✓✓, saludos, la bandeja) y lleva SU cuenta de sobres por relé del último minuto y SU tope
// aprendido; la app llevaba otra. Al volver la app empezaba en cero mientras el relé (que cuenta por dirección IP) ya tenía lo del nativo:
// el primer saludo/texto se llevaba el «no» y una pausa. Ahora netBgDrain trae también la cuenta (sent: url → [ms]) y el tope (cupo: url →
// {cap, at}) y la app los suma a los suyos.
// Con un relé de prueba que limita como noteguard (6/min, contando los del nativo) y otro normal (NetLink de verdad):
//  C1 tras el relevo, la app sabe que en ese relé ya van 5 sobres y su tope aprendido (5): rojo antes (0 y sin tope).
//  C2 3 textos al volver: NINGÚN «no» nuevo del relé lleno y los 3 quedan guardados en el otro (antes: el relé dice que no).
//  C3 no cuenta lo de hace más de un minuto ni lo del futuro, y un tope del nativo más alto no sube el que la app ya tenía.
// Uso: node bgcupo.js
'use strict';
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'bgcupo' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const acc = [];
  const r1 = new NostrRelay({ refuse: () => { const now = Date.now(); while (acc.length && now - acc[0] > 60000) acc.shift(); if (acc.length >= 6) return 'rate-limited: you are noting too much'; acc.push(now); return null; } });
  const r2 = new NostrRelay();
  const U1 = await r1.start(), U2 = await r2.start();
  const now0 = Date.now();
  // lo que el nativo mandó al relé 1 en el último minuto (el relé ya los contó) y uno viejo y uno del futuro que no cuentan
  const nat = [now0 - 40000, now0 - 30000, now0 - 20000, now0 - 10000, now0 - 5000];
  nat.forEach((t) => acc.push(t));
  const sent = { [U1]: nat.concat([now0 - 120000, now0 + 3600000]), [U2]: [now0 - 1000] };
  const cupo = { [U1]: { cap: 5, at: now0 - 60000 }, [U2]: { cap: 50, at: now0 - 60000 } };
  global.window = { NEXO_NET_RELAYS: [U1, U2], NEXO_SPARE_RELAYS: [], NEXO_NO_JOIN: true,
    Capacitor: { Plugins: { NexoBLE: { netBgDrain: async () => ({ events: [], gaps: {}, cool: {}, rx: {}, sent, cupo }) } } } };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [], _onNetPayload: () => {} });
  net._saveState = () => {};
  net.state.relayCupo = { [U2]: { cap: 8, at: now0 - 60000 } }; // la app ya sabía uno más bajo para el 2
  [U1, U2].forEach((u) => net._connect(u));
  for (let i = 0; i < 100 && net.openRelayUrls().length < 2; i++) await sleep(50);
  await net._drainBg();
  const t = Date.now(), R1 = net.relays.get(U1), R2 = net.relays.get(U2);
  ok('C1_cuenta_del_nativo', net._relaySent(R1, t) === 5, 'sent=' + net._relaySent(R1, t));
  ok('C1_tope_del_nativo', net._relayCap(U1, t) === 5, 'cap=' + net._relayCap(U1, t));
  ok('C3_viejo_y_futuro_no', net._relaySent(R1, t) === 5 && net._relaySent(R2, t) === 1, 'R2=' + net._relaySent(R2, t));
  ok('C3_tope_mas_alto_no_sube', net._relayCap(U2, t) === 8, 'cap2=' + net._relayCap(U2, t));
  const no1 = () => r1.stats.rejected.filter((x) => /noting too much/.test(x)).length;
  const ev = (txt) => S._event(net.randomKey(), S.KIND, [['p', 'a'.repeat(64)]], txt);
  const antesR2 = r2.stats.events || 0;
  const oks = await Promise.all(Array.from({ length: 3 }, (_, i) => net._publish(net._marcar(ev('texto' + i), 'chat')).then(() => true, () => false)));
  await sleep(300);
  ok('C2_ningun_no_del_relé_lleno', no1() === 0, 'no=' + no1());
  // solo los 3 textos (kind 1059 «textoN»): al conectar la app publica también su evento de estado (kind 30078, d:nx), que es legítimo
  // (medido 10-12: r2 = 3 textos + 1 de estado; contar todos los sobres daba 4 y la prueba se había aflojado a «>= 3»)
  const textosR2 = r2.events.filter((e) => e.kind === S.KIND && /^texto\d$/.test(e.content)).length;
  ok('C2_textos_guardados_en_el_otro', oks.every(Boolean) && textosR2 === 3, 'r2 textos=' + textosR2 + ' sobres=' + ((r2.stats.events || 0) - antesR2));
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('BGCUPO ' + JSON.stringify(r));
  [r1, r2].forEach((q) => q.stop());
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('BGCUPO ' + JSON.stringify({ prueba: 'bgcupo', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
