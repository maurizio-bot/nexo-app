// F-152: identificarse menos en los relés. Cada contacto tiene una etiqueta por día y se escuchan dos (hoy y ayer): en CADA reconexión se
// firmaban las dos, y con muchos contactos solo 40 de ellas, en cualquier orden. NetLink de verdad con 4 relés de prueba que piden identificarse:
//  I1  35 contactos y 3 reconexiones: en cada una se firma la mitad que antes (lo de ayer ya se oyó hace menos de 1 h);
//  I2  lo que manda un contacto con el reloj atrasado (etiqueta de AYER) después de una reconexión llega en ≤ 1 h;
//  I3  lo mandado justo antes del cambio de día, estando yo sin conexión, llega al volver, sin esperar esa hora;
//  I4  recién abierta la app, lo guardado de ayer llega enseguida;
//  I7  un relé que rechaza mis identificaciones no las recibe una y otra vez;
//  I6  lo de quien tiene el reloj adelantado (etiqueta de mañana) llega al cambiar el día, como siempre;
//  I5  100 contactos: los 20 chats más recientes se identifican los primeros en los relés de su par; los demás, después y todos.
// Uso: node identificamenos.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const hasta = async (fn, ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (await fn()) return Math.round(performance.now() - t0); await sleep(50); } return null; };

(async () => {
  const r = { prueba: 'identificamenos' }, logs = [], T0 = performance.now(), olog = console.log;
  console.log = console.warn = (...a) => { logs.push(((performance.now() - T0) / 1000).toFixed(1) + ' ' + a.join(' ').slice(0, 220)); };
  // La hora de los teléfonos (y de los relés): empieza a mediodía UTC y se adelanta a mano; los temporizadores, de verdad
  const real = Date.now.bind(Date), DIA = 86400000; let off = 0;
  Date.now = () => real() + off;
  const ponHora = (ms) => { off = ms - real(); };
  const d0 = Math.floor(real() / DIA) * DIA; ponHora(d0 + DIA / 2);

  const relays = [0, 1, 2, 3].map(() => new NostrRelay({ authRequired: true }));
  const U = []; for (const x of relays) U.push(await x.start());
  global.window = { NEXO_NET_RELAYS: U, NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const id = (i) => 'nxc' + String(i).padStart(7, '0'), A = 'nxa0000001', pares = {};
  for (let i = 0; i < 100; i++) { const kraw = crypto.getRandomValues(new Uint8Array(32)); pares[id(i)] = { pub: 'clave-' + i, kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) }; }
  const calla = (n) => { n._saveState = () => {}; n._hello = () => {}; n._helloAll = () => {}; n._presPublish = () => Promise.resolve(false); return n; };
  const contacto = (nx, at) => ({ nexoId: nx, nt: 1, publicKey: pares[nx].pub, lastSeen: Date.now(), lastMessageAt: at || 0 });
  const llegados = new Set();
  const abre = (lista) => {
    const n = calla(new NetLink({ localNexoId: A, getBLEContacts: () => lista, _onNetPayload: (nx, p) => llegados.add(nx + '|' + p) }));
    n.state.peerTk = {}; lista.forEach((c) => { n.pairs.set(c.nexoId, pares[c.nexoId]); n.state.peerTk[c.nexoId] = n._repH(); });
    return n;
  };
  const cierra = (n) => { n.muerto = true; n._connect = () => {}; n.relays.forEach((x) => { const w = x.ws; if (w) { w.onclose = null; w.close(); } x.open = false; x.ws = null; }); };
  // Quien me escribe (id(0)): publica repartido y no escucha. `ayer` = con el reloj atrasado: la etiqueta de ayer
  const em = calla(new NetLink({ localNexoId: id(0), getBLEContacts: () => [{ nexoId: A, nt: 1, publicKey: pares[id(0)].pub, lastSeen: Date.now() }] }));
  em.pairs.set(A, pares[id(0)]); em.state.peerTs = { [A]: em._repH() }; em.state.peerLee = { [A]: { lee: U.slice(), at: Date.now() } };
  em._refreshTags = async () => false; em.inTags = new Map(); em.reqTags = new Map(); // no escucha: ninguna identificación suya en la cuenta
  U.forEach((u) => em._connect(u)); await hasta(() => em.openRelayUrls().length === 4, 5000);
  const manda = async (txt, ayer) => {
    em.state.peerLee[A].at = Date.now();
    if (ayer) em._tag = (p, to) => NetLink.prototype._tag.call(em, p, to, S._day(-1));
    try { return await em.send(A, txt, { solo: true, noWake: true }).then(() => 'ok', (e) => String((e && e.message) || e)); } finally { if (ayer) delete em._tag; }
  };
  let firmas = [0, 1, 2, 3].map(() => []);
  relays.forEach((x, i) => { x.opts.onAuth = (ws, pk) => firmas[i].push(pk); });
  const cuenta = () => { const c = firmas.map((l) => l.length); firmas = firmas.map(() => []); return c; };
  // Quieto: todos abiertos, cada uno oyendo en vivo y sin firmas nuevas en 1,5 s
  const quieto = async (n, ms) => {
    let ant = '', desde = performance.now();
    return hasta(() => { const s = firmas.map((l) => l.length).join(); const ok = n.openRelayUrls().length === 4 && U.every((u) => { const x = n.relays.get(u); return x.sub && x.liveSub === x.sub && !x.repFrom && !n._enEspera(x); }); if (s !== ant || !ok) { ant = s; desde = performance.now(); } return performance.now() - desde > 1500; }, ms);
  };
  // Se le caen las conexiones a mi teléfono (las del que escribe, no)
  const corta = (n) => { const mias = new Set(); n.relays.forEach((x) => x.ws && mias.add(x.ws)); mias.forEach((w) => w.close()); };
  const vuelve = async (n) => { corta(n); await hasta(() => n.openRelayUrls().length === 0, 3000); n.relays.forEach((x) => { x.retryAt = 0; x._sidelined = false; }); await n.tick(); };

  // --- I1 e I2 ---
  const lista = Array.from({ length: 35 }, (_, i) => contacto(id(i), Date.now() - i * 60000));
  let net = abre(lista); const reloj = setInterval(() => net.muerto || net.tick(), 3000);
  await net.tick(); r.I1_abre_ms = await quieto(net, 40000); r.I1_al_abrir = cuenta();
  // Lo de siempre: cada relé, las dos etiquetas de cada contacto que le tocan
  const { repartoDe } = await importSrc('core/ruta/reparto.js');
  const antes = U.map((u) => { let c = 0; lista.forEach((x) => [0, -1].forEach((d) => { if (repartoDe(net._tag(pares[x.nexoId], A, S._day(d)).pub, U).includes(u)) c++; })); return c; });
  const total = antes.reduce((a, b) => a + b, 0); r.I1_antes = antes;
  r.I1_veces = [];
  for (let k = 0; k < 3; k++) { await vuelve(net); const q = await quieto(net, 40000); const c = cuenta(); r.I1_veces.push(q === null ? -1 : c.reduce((a, b) => a + b, 0)); }
  r.I1 = r.I1_abre_ms !== null && r.I1_veces.every((n) => n > 0 && n <= total / 2 + 8); // 8: mi buzón de solicitudes (hoy y ayer) en los 4
  r.I2_manda = await manda('atrasado', true);
  await sleep(1500); ponHora(Date.now() + 61 * 60000);
  r.I2_ms = await hasta(() => llegados.has(id(0) + '|atrasado'), 30000);
  r.I2 = r.I2_manda === 'ok' && r.I2_ms !== null;

  // --- I3: 23:58 UTC, en vivo; sin conexión; me escriben a las 23:59; vuelvo a las 00:03 ---
  ponHora(d0 + DIA - 120000); await vuelve(net); r.I3_vivo = await quieto(net, 60000);
  const con = net._connect; net._connect = () => {}; corta(net); await hasta(() => net.openRelayUrls().length === 0, 3000);
  ponHora(d0 + DIA + 60000); r.I6_manda = await manda('adelantado'); // el reloj de quien escribe va 2 min por delante: etiqueta y hora de mañana
  ponHora(d0 + DIA - 60000); r.I3_manda = await manda('medianoche');
  ponHora(d0 + DIA + 180000); net._connect = con; net.relays.forEach((x) => { x.retryAt = 0; }); await net.tick();
  r.I3_ms = await hasta(() => llegados.has(id(0) + '|medianoche'), 30000);
  r.I3 = r.I3_vivo !== null && r.I3_manda === 'ok' && r.I3_ms !== null;
  r.I6 = r.I6_manda === 'ok' && (await hasta(() => llegados.has(id(0) + '|adelantado'), 30000)) !== null;

  // --- I4: la app se abre de nuevo ---
  await quieto(net, 40000); cierra(net); r.I4_manda = await manda('ayer guardado', true);
  net = abre(lista); await net.tick(); r.I4_ms = await hasta(() => llegados.has(id(0) + '|ayer guardado'), 15000);
  r.I4 = r.I4_manda === 'ok' && r.I4_ms !== null; await quieto(net, 40000); cierra(net); cuenta();

  // --- I5: 100 contactos; los recientes, salteados en la lista ---
  const rec = new Set(Array.from({ length: 20 }, (_, i) => id(i * 5 + 3)));
  const cien = Array.from({ length: 100 }, (_, i) => contacto(id(i), Date.now() - (rec.has(id(i)) ? i * 1000 : 30 * DIA + i * 1000)));
  net = abre(cien); await net.tick(); r.I5_ms = await quieto(net, 90000);
  const hoy = new Map(cien.map((c) => [net._tag(pares[c.nexoId], A, S._day(0)).pub, c.nexoId]));
  r.I5_firmadas = new Set([].concat(...firmas).filter((p) => hoy.has(p))).size;
  let vistos = 0; r.I5_colados = 0;
  firmas.forEach((l, i) => { const de = l.map((p) => net.inTags.get(p)).filter(Boolean); const ult = de.map((nx, j) => rec.has(nx) && hoy.has(l.filter((p) => net.inTags.get(p))[j]) ? j : -1).reduce((a, b) => Math.max(a, b), -1); r.I5_colados += de.slice(0, ult + 1).filter((nx) => !rec.has(nx)).length; void i; });
  rec.forEach((nx) => { const t = net._tag(pares[nx], A, S._day(0)).pub; if (repartoDe(t, U).every((u) => firmas[U.indexOf(u)].includes(t))) vistos++; });
  r.I5_en_su_par = vistos; r.I5 = r.I5_ms !== null && r.I5_colados === 0 && vistos === 20 && r.I5_firmadas === 100;

  // --- I7: un relé que no quiere ninguna de mis identificaciones (sin ser un límite): cada una, una sola vez por conexión ---
  cierra(net); await sleep(300); cuenta(); const val = relays[0]._valid;
  relays[0]._valid = function(ev) { return ev && ev.kind === 22242 ? 'restricted: no' : val.call(this, ev); };
  net = abre(cien); await net.tick(); await sleep(45000);
  r.I7_firmas = firmas[0].length; r.I7_distintas = new Set(firmas[0]).size; r.I7 = r.I7_firmas > 40 && r.I7_firmas === r.I7_distintas;

  clearInterval(reloj);
  r.resultado = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log = olog;
  if (r.resultado !== 'OK') console.log(logs.slice(-50).join('\n'));
  console.log('IDENTIFICAMENOS ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('IDENTIFICAMENOS {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}\n'); process.exit(1); });
