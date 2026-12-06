// Dueño 06-12 («agregar al diagnóstico los mensajes que se mandan al relé: contarlos para tener un conteo real»): además de los sobres
// enviados por clase (última hora), el diagnóstico dice qué CONTESTÓ cada relé (guardó / limitó / rechazó / sin respuesta) y el total
// desde que abrió la app por clase: sobres enviados y cuántos quedaron guardados en al menos un relé.
// Con un relé que acepta 3 y luego limita, y otro normal (NetLink de verdad):
//  C1  5 mensajes «chat»: el normal guardó 5; el que limita guardó 3 y limitó 1 (luego en pausa, no se le manda más)
//  C2  total desde que abrió la app: chat 5/5 (todos quedaron en algún relé); los saludos se cuentan aparte
//  C3  un relé que no contesta: sus envíos salen como «sin respuesta»
// Uso: node conteorele.js
'use strict';
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'conteorele' };
  let n1 = 0;
  const r1 = new NostrRelay({ refuse: () => (++n1 > 3 ? 'rate-limited: slow down' : null) });
  const r2 = new NostrRelay();
  const U1 = await r1.start(), U2 = await r2.start();
  global.window = { NEXO_NET_RELAYS: [U1, U2] };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => [] });
  net._presPublish = () => Promise.resolve(false); // el aviso de presencia (al conectar) lo cuenta traficoreles.js: aquí solo los sobres de la prueba
  [U1, U2].forEach((u) => net._connect(u));
  for (let i = 0; i < 100 && net.openRelayUrls().length < 2; i++) await sleep(50);
  const ev = (txt) => S._event(net.randomKey(), S.KIND, [['p', 'a'.repeat(64)]], txt);
  const h1 = S._relayHost(U1), h2 = S._relayHost(U2);
  for (let i = 0; i < 5; i++) { await net._publish(net._marcar(ev('texto' + i), 'chat')).catch(() => false); await sleep(30); }
  await net._publish(net._marcar(ev('hola'), 'saludo', true)).catch(() => false);
  await sleep(300);
  const line = net.pubLine();
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  r.C1_normal_guardó_todo = new RegExp(esc(h2) + ' guardó 6(?!\\d)').test(line);
  r.C1_limitado_cuenta = new RegExp(esc(h1) + ' guardó 3, limitó 1').test(line);
  r.C2_total_chat = /Desde que abrió la app[^\n]*chat 5\/5/.test(line);
  r.C2_saludo_aparte = /Desde que abrió la app[^\n]*saludo 1\/1/.test(line);
  // C3: un relé que no contesta (se calla tras recibir): sus envíos quedan «sin respuesta»
  const rr2 = net.relays.get(U2); const origSend = rr2.ws.send.bind(rr2.ws); rr2.ws.send = function() { return true; }; // se pierde en el camino
  net.relays.get(U1).coolUntil = 0;
  await Promise.race([net._publish(net._marcar(ev('perdido'), 'chat')).catch(() => false), sleep(1500)]);
  await sleep(200);
  rr2.ws.send = origSend;
  r.C3_sin_respuesta = new RegExp(esc(h2) + ' guardó 6, sin respuesta 1').test(net.pubLine());

  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  if (!ok) r.diag = net.pubLine();
  console.log('CONTEORELE ' + JSON.stringify(r));
  [r1, r2].forEach((q) => q.stop());
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('CONTEORELE ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
