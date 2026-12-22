// F-33 (diagnóstico de un S24: nos.lol y nostr.mom «rate-limited: too many auth attempts» y 20–40 s sin publicar): al cambiar el reparto de
// etiquetas (SEG-3) cada relé que pide identificarse cerraba y abría conexión EN CADA cambio y volvía a firmar con todas sus claves (≤ 40).
// NetLink de verdad con 4 relés de prueba que piden identificarse y limitan los AUTH como los reales (nostr_relay.js, authLimit):
//  A1  40 cambios de reparto en 1 minuto (contactos que dicen «a tu relé X no llego» y luego que sí): conexiones y AUTH por relé acotados y
//      ningún «too many auth attempts»;
//  A2  SEG-3: ninguna clave se firma en una conexión donde ya se firmó otra que ahora no le toca a ese relé, y al calmarse cada conexión
//      solo ha visto las suyas;
//  A3  lo que un contacto manda mientras tanto (solo al par de relés de su etiqueta) llega;
//  A4  lo que manda un contacto AÑADIDO en mitad de los cambios (etiqueta nueva en relés que esperan) también llega;
//  L1  un relé que limita la identificación (y cierra la conexión): mientras dura no recibe otro AUTH ni otra conexión, con más cambios de por medio;
//  L2  los demás siguen: lo mandado entonces llega; y ese relé no queda en pausa para publicar por ese aviso;
//  L3  pasado el límite vuelve a identificarse y entrega lo que solo él guardaba, con una etiqueta que no había oído nunca.
// Uso: node repartoauth.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(50); } return null; };

(async () => {
  const r = { prueba: 'repartoauth' }, logs = [], T0 = Date.now();
  const olog = console.log;
  console.log = console.warn = (...a) => { logs.push(((Date.now() - T0) / 1000).toFixed(1) + ' ' + a.join(' ').slice(0, 220)); };
  const relays = [0, 1, 2, 3].map(() => new NostrRelay({ authRequired: true, authLimit: { max: 60, winMs: 60000, castigoMs: 30000 } }));
  const U = []; for (const x of relays) U.push(await x.start());
  global.window = { NEXO_NET_RELAYS: U, NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const { repartoDe } = await importSrc('core/ruta/reparto.js');
  const A = 'nxa0000001', B = 'nxb0000002', E = 'nxe0000005', F = 'nxf0000006', ruido = [1, 2, 3, 4, 5].map((i) => 'nxc000000' + i);
  const pares = {}; // la misma clave de pareja en los dos lados (lo que da e2eIdentityDH)
  for (const nx of [B, E, F].concat(ruido)) { const kraw = crypto.getRandomValues(new Uint8Array(32)); pares[nx] = { pub: 'clave-' + nx, kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) }; }
  const contacto = (nx, pub) => ({ nexoId: nx, nt: 1, publicKey: pub, lastSeen: Date.now() });
  const lista = [B].concat(ruido).map((nx) => contacto(nx, pares[nx].pub)), llegados = new Set();
  const calla = (n) => { n._saveState = () => {}; n._hello = () => {}; n._helloAll = () => {}; n._presPublish = () => Promise.resolve(false); return n; };
  const net = calla(new NetLink({ localNexoId: A, getBLEContacts: () => lista, _onNetPayload: (nx, p) => llegados.add(nx + '|' + p) }));
  Object.keys(pares).forEach((nx) => net.pairs.set(nx, pares[nx]));
  net.state.peerTk = {}; Object.keys(pares).forEach((nx) => { net.state.peerTk[nx] = net._repH(); });
  // Los que me escriben: publican repartido (solo en el par de la etiqueta) y no escuchan nada
  const emisor = async (nx) => {
    const n = calla(new NetLink({ localNexoId: nx, getBLEContacts: () => [contacto(A, pares[nx].pub)] }));
    n.pairs.set(A, pares[nx]); n.state.peerTs = { [A]: n._repH() }; n.state.peerLee = { [A]: { lee: U.slice(), at: Date.now() } };
    U.forEach((u) => n._connect(u));
    await hasta(() => n.openRelayUrls().length === 4, 5000);
    return (txt) => n.send(A, txt, { solo: true, noWake: true }).then(() => 'ok', (e) => String((e && e.message) || e));
  };
  const deB = await emisor(B), deE = await emisor(E), deF = await emisor(F);
  const base = relays.map((x) => x.stats.conns); // las de los que escriben no cuentan
  // A2: con cada AUTH, lo que esa conexión ya firmó tiene que tocarle aún a ese relé
  let juntas = 0;
  relays.forEach((x, i) => { x.opts.onAuth = (ws) => { const on = net._tagsOn(net.relays.get(U[i])).p; if (Array.from(ws.authed).some((k) => on.indexOf(k) < 0)) juntas++; }; });
  const conns = () => relays.map((x, i) => x.stats.conns - base[i]), auths = () => relays.map((x) => x.stats.authTries || 0), limites = () => relays.reduce((n, x) => n + (x.stats.authLimited || 0), 0);
  // Todo quieto: cada relé tiene firmadas justo las claves que le tocan (lo que ha visto la conexión = lo que escucho en él)
  const suyas = (i) => { const on = net._tagsOn(net.relays.get(U[i])).p, c = Array.from(relays[i].wss.clients).filter((w) => w.authed.size); return c.length === 1 && c[0].authed.size === on.length && on.every((t) => c[0].authed.has(t) && Array.from(c[0].subs.values()).some((fs) => fs.some((f) => (f['#p'] || []).indexOf(t) >= 0))); };
  const reloj = setInterval(() => net.tick(), 3000); // el latido de la app (15 s), más seguido
  await net.tick();
  r.arranque_ms = await hasta(() => net.openRelayUrls().length === 4 && U.every((u, i) => suyas(i)), 60000);

  // --- A: 40 cambios en 1 minuto, por donde llegan de verdad (el saludo del contacto con «no llego» / ya sin él) ---
  const c0 = conns(), a0 = auths(), l0 = limites(), no = {}, tk = net._repH(), envios = [];
  const cambia = (nx) => { no[nx] = !no[nx]; net._deliver(nx, { h: 1, pv: 1, rp: 1, tk, t: Date.now(), nl: no[nx] ? [U[0]] : [] }); };
  const tA = Date.now();
  for (let i = 0; i < 40; i++) {
    cambia(ruido[(i >> 1) % 5]);
    if (i % 10 === 5) envios.push(deB('B' + i));
    if (i === 12) { lista.push(contacto(E, pares[E].pub)); await net.tick(); envios.push(deE('E12')); }
    await sleep(Math.max(0, tA + (i + 1) * 1500 - Date.now()));
  }
  r.A_conexiones = conns().map((n, i) => n - c0[i]); r.A_auth = auths().map((n, i) => n - a0[i]); r.A_limites = limites() - l0;
  r.A_envios = await Promise.all(envios);
  r.A1 = r.arranque_ms !== null && r.A_conexiones.every((n) => n <= 3) && r.A_auth.every((n) => n <= 50) && r.A_limites === 0;
  const p = r.A1 ? 1 : 0.1; // en rojo no hace falta esperar los topes enteros
  r.A3 = (await hasta(() => [5, 15, 25, 35].every((i) => llegados.has(B + '|B' + i)), 60000 * p)) !== null;
  r.A4 = (await hasta(() => llegados.has(E + '|E12'), 60000 * p)) !== null;
  r.A_calma_ms = await hasta(() => U.every((u, i) => suyas(i)), 150000 * p); // como mucho la espera mínima más larga
  r.A2_firmas_juntas = juntas;
  r.A2 = juntas === 0 && r.A_calma_ms !== null;

  // --- L: un relé del par de la etiqueta de hoy de F limita la identificación y cierra; al otro del par no llega lo de F ---
  relays.forEach((x) => { x.opts.authLimit = null; x._authNo = null; });
  const tagF = net._tag(pares[F], A, S._day(0)).pub, par = repartoDe(tagF, U).map((u) => U.indexOf(u)), X = par[0], otros = [0, 1, 2, 3].filter((i) => i !== X);
  net.relays.get(U[X]).coolUntil = 0; net.relays.get(U[X]).limitKind = '';
  relays[X].castigaAuth(12000, true); // dura menos que la primera pausa (20 s)
  const lx = relays[X].stats.authLimited || 0;
  lista.push(contacto(F, pares[F].pub)); await net.tick();      // etiqueta nueva → AUTH → «too many auth attempts»
  r.L_avisa_ms = await hasta(() => (relays[X].stats.authLimited || 0) > lx, 130000 * p);
  if (r.L_avisa_ms !== null) relays[X].castigaAuth(12000, true);
  await hasta(() => !Array.from(relays[X].wss.clients).some((w) => w.authed.size), 3000); await sleep(200);
  const cx = conns()[X], ax = auths()[X];
  // lo de F queda guardado SOLO en X mientras limita (como si el otro del par lo hubiera perdido); lo de B llega por los demás
  relays[X]._authNo.hasta = Date.now() + 12000;
  const tL = Date.now(), evF = relays.map((x) => x.events.length);
  const guarda = relays[X]._authCastigo; relays[X]._authCastigo = () => false; relays[par[1]].opts.refuse = () => 'error: disco lleno (prueba)';
  r.L_F_guardado = await deF('F1'); relays[X]._authCastigo = guarda; relays[par[1]].opts.refuse = null;
  r.L_solo_en_X = relays.map((x, i) => x.events.length - evF[i]).every((n, i) => n === (i === X ? 1 : 0));
  const quieto = [];
  for (let i = 0; i < 6 && Date.now() - tL < 11000; i++) { cambia(ruido[i % 5]); await net.tick(); quieto.push([conns()[X] - cx, auths()[X] - ax].join()); await sleep(1500); }
  r.L_mientras = quieto.join(' ');
  r.L1 = r.L_avisa_ms !== null && quieto.every((q) => q === '0,0');
  r.L_B = await deB('BL');
  r.L2 = r.L_B === 'ok' && (await hasta(() => llegados.has(B + '|BL'), 20000)) !== null && !net.relayCooling(net.relays.get(U[X])) && otros.every((i) => net.relays.get(U[i]).open);
  r.L3_ms = await hasta(() => llegados.has(F + '|F1') && suyas(X), 150000 * p);
  r.L3 = r.L_solo_en_X && r.L3_ms !== null;

  clearInterval(reloj);
  r.resultado = ['A1', 'A2', 'A3', 'A4', 'L1', 'L2', 'L3'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log = olog;
  if (r.resultado !== 'OK') console.log(logs.slice(-60).join('\n'));
  console.log('REPARTOAUTH ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('REPARTOAUTH {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}\n'); process.exit(1); });
