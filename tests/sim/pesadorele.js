// (b)8 (dueño 09-12; diag. manual S24 3260 13:53: primal «too many gift wraps» con 597 trozos «f» de archivos): lo PESADO (los trozos de
// un archivo que van por internet como sobres, «t":"f"») no puede gastar el tope del relé que lleva los textos. NetLink de verdad
// (net.send) y un relé con tope aprendido de 10/min: en el mismo minuto se mandan 12 trozos de un archivo y DESPUÉS 3 mensajes.
//  Q1  un trozo de archivo es de la clase 'pesado' (un mensaje sigue siendo 'alta');
//  Q2  los 3 mensajes salen (3 de 3) aunque el archivo empezó antes: los trozos usan como mucho la mitad del tope (≤ 5 de 12);
//  Q3  al relé nunca le llegan más de 10 en el minuto (su tope);
//  Q4  sin tope conocido, lo pesado NO se frena (un freno fijo dejaba sin llegar un archivo de 12 MB: bignet.js) y el mensaje sale;
// Debe salir ROJA con la base (los trozos eran 'alta': gastaban los 10 y los mensajes se quedaban sin sitio).
// Uso: node pesadorele.js
'use strict';
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'pesadorele' };
  const rel = new NostrRelay();
  const U = await rel.start();
  global.window = { NEXO_NET_RELAYS: [U], NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const B = 'nxb0000001';
  const ble = { localNexoId: 'nxa0000001', getBLEContacts: () => [], _estadoOut: new Set() };
  const net = new NetLink(ble);
  net._presTick = () => {}; net._presPublish = async () => false; net._saveState = () => {}; net._wake = () => {}; net._hello = () => {}; net._helloAll = () => {};
  net._netContacts = () => [{ nexoId: B, publicKey: 'pkB' }];
  const kraw = new Uint8Array(32).fill(7);
  net._pair = async () => ({ kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) });
  net._connect(U);
  for (let i = 0; i < 100 && !net.openRelayUrls().length; i++) await sleep(50);
  net.online = () => true;
  net.state.relayCupo = { [U]: { cap: 10, at: Date.now() } };
  const chat = (id) => JSON.stringify({ v: 1, type: 'chat', from: 'nxa0000001', msgId: id, seq: 1, payload: { text: 'E2:abc' } });
  const trozo = (i) => JSON.stringify({ v: 1, t: 'f', m: 'fx_1_aa', i, n: 40, d: 'A'.repeat(2000), a: 0 });
  const P = (c) => (typeof net._prioPaquete === 'function' ? net._prioPaquete(B, c, {}, net._calId(c)) : '?');
  r.clases = { trozo: P(trozo(3)), mensaje: P(chat('m1')) };
  r.Q1_clase_pesado = r.clases.trozo === 'pesado' && r.clases.mensaje === 'alta';
  const res = { pesado: [0, 0], alta: [0, 0] };
  const go = (k, c) => net.send(B, c, { solo: true }).then(() => true, () => false).then((ok) => { res[k][1]++; if (ok) res[k][0]++; });
  const ev0 = rel.stats.events || 0;
  const pend = [];
  for (let i = 0; i < 12; i++) { pend.push(go('pesado', trozo(i))); await sleep(20); }
  await sleep(200);
  for (let i = 1; i <= 3; i++) { pend.push(go('alta', chat('m' + i))); await sleep(40); }
  await Promise.all(pend); await sleep(300);
  r.salen = res;
  r.al_rele = (rel.stats.events || 0) - ev0;
  r.Q2_mensajes_salen = res.alta[0] === 3 && res.pesado[0] <= 5;
  r.Q3_tope_del_rele = r.al_rele <= 10;
  net.state.relayCupo = {};
  const res4 = { pesado: [0, 0], alta: [0, 0] };
  const go4 = (k, c) => net.send(B, c, { solo: true }).then(() => true, () => false).then((ok) => { res4[k][1]++; if (ok) res4[k][0]++; });
  const pend4 = [];
  for (let i = 12; i < 82; i++) { pend4.push(go4('pesado', trozo(i))); if (i === 50) pend4.push(go4('alta', chat('m9'))); await sleep(5); }
  await Promise.all(pend4); await sleep(300);
  r.sin_tope = { salen: res4, al_rele_minuto: (rel.stats.events || 0) - ev0 };
  r.Q4_sin_tope_conocido = res4.pesado[0] === 70 && res4.alta[0] === 1;
  const ok = Object.keys(r).filter((k) => /^Q\d/.test(k)).every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PESADORELE ' + JSON.stringify(r));
  rel.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PESADORELE ' + JSON.stringify({ prueba: 'pesadorele', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
