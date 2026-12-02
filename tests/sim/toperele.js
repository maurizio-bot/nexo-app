// 02-12 (diag. S24 02-12: relay.damus.io 39 castigos en 24 h, «rate-limited: you are noting too much»): damus filtra con noteguard, que
// cuenta los sobres por IP (≈6/min). Hasta hoy solo había un cupo global para lo PESADO: los saludos a 27 contactos, ✓✓ y reenvíos
// salían a todos los relés y el que limita bajo castigaba una y otra vez. Ahora cada relé tiene su TOPE por minuto (conocido o aprendido).
// Con un relé de prueba que limita como noteguard (6 aceptados/min) y otro normal (NetLink de verdad):
//  T1  una ráfaga de 27 saludos: el relé limita UNA vez y se aprende su tope (uno menos de lo que aceptó: 5/min), guardado en el estado;
//  T2  después, 10 textos en el mismo minuto: NINGUNO va al relé lleno (ningún «no» nuevo) y todos quedan guardados en el otro;
//  T3  los saludos usan solo la mitad del tope (sitio para los textos); damus tiene su tope conocido (6) sin esperar a que castigue;
//  T4  el calendario no resube a un contacto del que no se sabe nada hace > 24 h (ni con lo oído guardado ni por Bluetooth).
// Uso: node toperele.js
'use strict';
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'toperele' };
  const acc = [];
  const r1 = new NostrRelay({ refuse: () => { const now = Date.now(); while (acc.length && now - acc[0] > 60000) acc.shift(); if (acc.length >= 6) return 'rate-limited: you are noting too much'; acc.push(now); return null; } });
  const r2 = new NostrRelay();
  const U1 = await r1.start(), U2 = await r2.start();
  global.window = { NEXO_NET_RELAYS: [U1, U2] };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const P = await importSrc('core/ruta/politica_reles.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
  [U1, U2].forEach((u) => net._connect(u));
  for (let i = 0; i < 100 && net.openRelayUrls().length < 2; i++) await sleep(50);
  const ev = (txt) => S._event(net.randomKey(), S.KIND, [['p', 'a'.repeat(64)]], txt);
  const no1 = () => r1.stats.rejected.filter((x) => /noting too much/.test(x)).length;

  // T1: ráfaga de 27 saludos
  await Promise.all(Array.from({ length: 27 }, (_, i) => net._publish(net._marcar(ev('hola' + i), 'saludo', true)).catch(() => false)));
  await sleep(300);
  const cap = net.state.relayCupo && net.state.relayCupo[U1] && net.state.relayCupo[U1].cap;
  r.T1_limita_y_aprende_tope_5 = no1() > 0 && cap === 5;
  r.T1_otro_relé_sin_tope = !(net.state.relayCupo && net.state.relayCupo[U2]);
  // termina la pausa de 20 s (se simula) pero sigue en el mismo minuto: el relé está lleno
  net.relays.get(U1).coolUntil = 0;
  const antes = no1(), antesR2 = r2.stats.events || 0;
  const oks = await Promise.all(Array.from({ length: 10 }, (_, i) => net._publish(net._marcar(ev('texto' + i), 'chat')).then(() => true, () => false)));
  await sleep(300);
  r.T2_ningún_no_nuevo = no1() === antes;
  r.T2_textos_guardados_en_el_otro = oks.every(Boolean) && (r2.stats.events || 0) - antesR2 === 10;
  // T3
  r.T3_saludo_mitad_del_tope = P.cabeEnRele(2, 6, true) && !P.cabeEnRele(3, 6, true) && P.cabeEnRele(5, 6, false) && !P.cabeEnRele(6, 6, false);
  r.T3_damus_tope_conocido = P.cupoRele(null, 'relay.damus.io', Date.now()) === 6 && P.cupoRele(null, 'nos.lol', Date.now()) === 0;
  r.T3_tope_sube_y_se_olvida = P.cupoRele({ cap: 5, at: 1 }, 'x', 1 + 12 * 3600000) === 7 && P.cupoRele({ cap: 5, at: 1 }, 'x', 1 + 8 * 86400000) === 0;
  r.T3_diagnóstico = /saludo ×27/.test(net.pubLine()) && /tope 5\/min/.test(net.pubLine());
  // T4
  const now = Date.now();
  net.state.peerRx = { nxb0000001: now - 30 * 3600000, nxb0000002: now - 3600000 };
  r.T4_ausente_más_de_24h = net._calAusente('nxb0000001', now) === true;
  r.T4_reciente_no = net._calAusente('nxb0000002', now) === false;
  r.T4_sin_datos_no = net._calAusente('nxb0000003', now) === false;

  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  if (!ok) r.diag = net.pubLine() + ' | cap=' + cap + ' no1=' + no1();
  console.log('TOPERELE ' + JSON.stringify(r));
  [r1, r2].forEach((q) => q.stop());
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('TOPERELE ' + JSON.stringify({ prueba: 'toperele', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
