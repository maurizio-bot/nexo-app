// F-85 (diagnóstico de la 3767: hasta 218 identificaciones en 60 s en un relé, y más de la mitad de los cortes de la app, nuestros). NetLink de
// verdad con 4 relés de prueba que piden identificarse y 20 contactos (40 etiquetas). Cuánto se identifica y cuántas conexiones abre en cada relé:
//  M1  al abrir la app, con los relés abriendo a distinto tiempo;   M2  al salir de la app y volver;   M3  cuando un relé se cae y vuelve.
//  S1  SEG-3 sigue: ninguna clave se firma en una conexión donde ya se firmó otra que ahora no le toca a ese relé.
//  E1  lo que manda un contacto mientras un relé de su par está caído llega.
// Uso: node identificaciones.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(50); } return null; };

(async () => {
  const r = { prueba: 'identificaciones' }, logs = [], T0 = Date.now(), olog = console.log;
  console.log = console.warn = (...a) => { logs.push(((Date.now() - T0) / 1000).toFixed(1) + ' ' + a.join(' ').slice(0, 220)); };
  const relays = [0, 400, 1500, 3000].map((ms) => new NostrRelay({ authRequired: true, connectDelayMs: ms })); // abren a distinto tiempo, como en la vida real;
  const U = []; for (const x of relays) U.push(await x.start());
  global.window = { NEXO_NET_RELAYS: U, NEXO_SPARE_RELAYS: [], addEventListener() {}, removeEventListener() {} };
  global.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const { repartoDe } = await importSrc('core/ruta/reparto.js');
  const A = 'nxa0000001', otros = Array.from({ length: 20 }, (_, i) => 'nxc0000' + String(100 + i)), pares = {};
  for (const nx of otros) { const kraw = crypto.getRandomValues(new Uint8Array(32)); pares[nx] = { pub: 'clave-' + nx, kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) }; }
  const contacto = (nx, pub) => ({ nexoId: nx, nt: 1, publicKey: pub, lastSeen: Date.now() });
  const llegados = new Set(), calla = (n) => { n._saveState = () => {}; n._hello = () => {}; n._helloAll = () => {}; n._presPublish = () => Promise.resolve(false); return n; };
  const lista = otros.map((nx) => contacto(nx, pares[nx].pub));
  const net = calla(new NetLink({ localNexoId: A, getBLEContacts: () => lista, _onNetPayload: (nx, p) => llegados.add(nx + '|' + p) }));
  otros.forEach((nx) => net.pairs.set(nx, pares[nx]));
  net.state.peerTk = {}; otros.forEach((nx) => { net.state.peerTk[nx] = net._repH(); });
  // el contacto que escribe: uno cuyo par incluye el relé 3 (el que se cae)
  const B = otros.find((nx) => repartoDe(net._tag(pares[nx], A, S._day(0)).pub, U).indexOf(U[3]) >= 0);
  const emi = calla(new NetLink({ localNexoId: B, getBLEContacts: () => [contacto(A, pares[B].pub)] }));
  emi.pairs.set(A, pares[B]); emi.state.peerTs = { [A]: emi._repH() }; emi.state.peerLee = { [A]: { lee: U.slice(), at: Date.now() } };
  U.forEach((u) => emi._connect(u)); await hasta(() => emi.openRelayUrls().length === 4, 5000);
  const base = relays.map((x) => x.stats.conns); let juntas = 0;
  relays.forEach((x, i) => { x.opts.onAuth = (ws) => { const on = net._tagsOn(net.relays.get(U[i])).p, req = Array.from(net.reqTags.keys()); if (Array.from(ws.authed).some((k) => on.indexOf(k) < 0 && !suyoSiempre.has(k) && req.indexOf(k) < 0)) juntas++; }; });
  const suyoSiempre = new Set(); // mi propio buzón de solicitudes: va en todos los relés
  const foto = () => ({ c: relays.map((x, i) => x.stats.conns - base[i]), a: relays.map((x) => x.stats.authTries || 0) });
  const resta = (y, x) => ({ conexiones: y.c.map((n, i) => n - x.c[i]), identif: y.a.map((n, i) => n - x.a[i]) });
  const reloj = setInterval(() => net.tick(), 1500);
  let f = { c: [0, 0, 0, 0], a: [0, 0, 0, 0] }; const paso = async (ms) => { await sleep(ms); const g = foto(), d = resta(g, f); f = g; return d; };
  await net.tick(); Array.from(net.reqTags.keys()).forEach((k) => suyoSiempre.add(k));
  r.M1 = await paso(9000);
  r.tocan = U.map((u) => net._tagsOn(net.relays.get(u)).p.length);
  await sleep(23000); f = foto(); // la espera entre reconexiones no tapa lo que viene
  global.document.visibilityState = 'hidden'; await net.tick(); await sleep(2500); global.document.visibilityState = 'visible'; await net.tick();
  r.M2 = await paso(3000);
  await sleep(10000); f = foto();
  Array.from(relays[3].wss.clients).forEach((w) => w.terminate()); // se cae y tarda unos segundos en volver
  await sleep(500); r.envio = await emi.send(A, 'mientras', { solo: true, noWake: true }).then(() => 'ok', (e) => String((e && e.message) || e));
  r.E1_ms = await hasta(() => llegados.has(B + '|mientras'), 8000);
  r.M3 = await paso(36000);
  clearInterval(reloj);
  const max = (l) => Math.max.apply(null, l);
  r.M1_ok = max(r.M1.conexiones) === 1 && r.M1.identif.every((n, i) => n <= r.tocan[i]);
  r.M2_ok = max(r.M2.conexiones) === 0 && max(r.M2.identif) === 0;
  r.M3_ok = r.M3.conexiones.join() === '0,0,0,1' && r.M3.identif.slice(0, 3).every((n) => n === 0);
  r.S1 = juntas === 0; r.S1_n = juntas; r.E1 = r.E1_ms !== null;
  r.resultado = ['M1_ok', 'M2_ok', 'M3_ok', 'S1', 'E1'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log = olog;
  if (r.resultado !== 'OK') console.log(logs.slice(-40).join('\n'));
  console.log('IDENTIFICACIONES ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('IDENTIFICACIONES {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}\n'); process.exit(1); });
