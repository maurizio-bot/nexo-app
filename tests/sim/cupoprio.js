// 06-12 (docs/PRESENCIA_RELES.md condición 5, orden del dueño): CUPO CON PRIORIDADES cuando un relé no da más. El mensaje, el saludo/aviso
// de presencia y las ✓✓ NUNCA se recortan; los estados solo si es grave (pasado el 80 % del tope); la sincronía es lo PRIMERO que se
// recorta (la mitad del tope; se rehace en la siguiente vuelta). NetLink de verdad (net.send) y un relé con tope aprendido de 10/min:
// en el mismo minuto salen 6 mensajes, 3 estados, 3 de sincronía (2 paquetes «sd» y un reenvío de lo que la sincronía vio que falta),
// un saludo y una ✓✓.
//  P1  la clase de cada paquete: mensaje, saludo y ✓✓ = alta; estado = estado; «sd» y reenvío de la sincronía = sincro;
//  P2  los 6 mensajes, el saludo y la ✓✓ salen todos (8 de 8): nada de lo alto se recorta;
//  P3  de los estados salen 2 (hasta 8 de 10) y se recorta 1; de la sincronía, ninguno (ya pasaba de la mitad);
//  P4  al relé nunca le llegan más de 10 en el minuto (su tope).
// Debe salir ROJA con la base (el saludo usaba la mitad del tope y la sincronía y los estados todo: se recortaban el saludo y la ✓✓).
// Uso: node cupoprio.js [dir_build]
'use strict';
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'cupoprio' };
  const rel = new NostrRelay();
  const U = await rel.start();
  global.window = { NEXO_NET_RELAYS: [U], NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const B = 'nxb0000001';
  const ble = { localNexoId: 'nxa0000001', getBLEContacts: () => [], _estadoOut: new Set(['est1', 'est2', 'est3']) };
  const net = new NetLink(ble);
  net._presTick = () => {}; net._presPublish = async () => false; net._saveState = () => {}; net._wake = () => {}; net._hello = () => {}; net._helloAll = () => {}; // solo lo que manda la prueba
  net._netContacts = () => [{ nexoId: B, publicKey: 'pkB' }];
  const kraw = new Uint8Array(32).fill(7);
  const aes = await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  net._pair = async () => ({ kraw, aes });
  net._connect(U);
  for (let i = 0; i < 100 && !net.openRelayUrls().length; i++) await sleep(50);
  net.online = () => true;
  net.state.relayCupo = { [U]: { cap: 10, at: Date.now() } };
  const chat = (id) => JSON.stringify({ v: 1, type: 'chat', from: 'nxa0000001', msgId: id, seq: 1, payload: { text: 'E2:abc' } });
  const sd = (n) => JSON.stringify({ v: 1, t: 'sd', fr: 'nxa0000001', s: n, r: 0, b: {} });
  const ack = JSON.stringify({ type: 'ack', msgId: 'm0', status: 'delivered' });
  net._calSinc = new Map([[net._calKey(B, 'sinc1'), Date.now()]]);
  const P = (nx, c, o) => (typeof net._prioPaquete === 'function' ? net._prioPaquete(nx, c, o, net._calId(c)) : '?');
  r.clases = { mensaje: P(B, chat('m1')), saludo: P(B, '', { hello: true }), ack: P(B, ack), estado: P(B, chat('est1')), sd: P(B, sd(1)), reenvio_sincro: P(B, chat('sinc1')) };
  r.P1_clases = r.clases.mensaje === 'alta' && r.clases.saludo === 'alta' && r.clases.ack === 'alta' && r.clases.estado === 'estado' && r.clases.sd === 'sincro' && r.clases.reenvio_sincro === 'sincro';
  const res = { alta: [0, 0], estado: [0, 0], sincro: [0, 0] };
  const traza = [];
  const go = async (k, c, o) => { const ok = await net.send(B, c, Object.assign({ solo: true }, o || {})).then(() => true, (e) => { traza.push(k + ':' + String(e && e.message).slice(0, 60)); return false; }); res[k][1]++; if (ok) res[k][0]++; await sleep(40); };
  const ev0 = rel.stats.events || 0;
  for (let i = 1; i <= 6; i++) await go('alta', chat('m' + i));
  for (let i = 1; i <= 3; i++) await go('estado', chat('est' + i));
  await go('sincro', sd(1)); await go('sincro', sd(2)); await go('sincro', chat('sinc1'));
  await go('alta', '', { hello: true });
  await go('alta', ack);
  await sleep(300);
  r.salen = res; if (process.env.DBG) { r.traza = traza; r.tot = net._pubStats && net._pubStats.tot; }
  r.al_rele = (rel.stats.events || 0) - ev0;
  r.P2_alta_nunca_se_recorta = res.alta[0] === 8 && res.alta[1] === 8;
  r.P3_estados_y_sincro = res.estado[0] === 2 && res.sincro[0] === 0;
  r.P4_tope_del_rele = r.al_rele <= 10;
  const ok = Object.keys(r).filter((k) => /^P\d/.test(k)).every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('CUPOPRIO ' + JSON.stringify(r));
  rel.stop();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('CUPOPRIO ' + JSON.stringify({ prueba: 'cupoprio', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
