// F-143 y F-85 (paso 2): relés que van y vienen, y un relé que limita la identificación. NetLink de verdad con relés de prueba locales.
//  Q1  20 minutos con relés que se caen y vuelven: como mucho un aviso de «dónde leo» a todos los contactos;
//  Q2  asentado con uno menos, el contacto se entera (una vez);
//  Q3  se caen los dos donde un contacto me escribe: se le dice pronto (no a los 5 minutos) y lo que manda después llega;
//  I1  pasado un límite de identificación, el relé que la limita vuelve a servir (antes, todas de golpe y otra vez en pausa);
//  I2  no se le mandan todas las etiquetas de golpe;   I3  lo que guardaba para mí llega.
// El reloj de la app va adelantado (Date.now): 20 minutos en segundos. Uso: node lecturasquietas.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const hasta = async (fn, ms) => { for (let i = 0; i < ms / 50; i++) { if (await fn()) return i * 50; await sleep(50); } return null; };
const real = Date.now.bind(Date); let adelanto = 0; Date.now = () => real() + adelanto;

(async () => {
  const r = { prueba: 'lecturasquietas' }, logs = [], olog = console.log;
  console.log = console.warn = (...a) => { logs.push(((Date.now() - T0) / 1000).toFixed(1) + ' ' + a.join(' ').slice(0, 200)); }; const T0 = Date.now();
  global.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const relays = [0, 1, 2, 3].map(() => new NostrRelay({})), U = []; for (const x of relays) U.push(await x.start());
  const lento = new NostrRelay({ authRequired: true, authLimit: { max: 14, winMs: 8000, castigoMs: 9000 } }), L = await lento.start();
  global.window = { NEXO_NET_RELAYS: U, NEXO_SPARE_RELAYS: [], addEventListener() {}, removeEventListener() {} };
  const { NetLink } = await importSrc('net/net_link.js');
  const S = await importSrc('net/net_link_shared.js');
  const { repartoDe } = await importSrc('core/ruta/reparto.js');
  const A = 'nxa0000001', pares = {};
  const otros = Array.from({ length: 12 }, (_, i) => 'nxc0000' + String(100 + i));
  for (const nx of otros) { const kraw = crypto.getRandomValues(new Uint8Array(32)); pares[nx] = { pub: 'clave-' + nx, kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) }; }
  const contacto = (nx, pub) => ({ nexoId: nx, nt: 1, publicKey: pub, lastSeen: Date.now() });
  const mk = (id, lista, claves, llegados) => { const n = new NetLink({ localNexoId: id, getBLEContacts: () => lista, _onNetPayload: (nx, p) => llegados && llegados.add(nx + '|' + p) }); claves(n); n._saveState = () => {}; n._bgConfig = () => {}; n._probeRelays = () => {}; return n; };

  const llegados = new Set(), avisos = [];
  const net = mk(A, otros.map((nx) => contacto(nx, pares[nx].pub)), (n) => otros.forEach((nx) => n.pairs.set(nx, pares[nx])), llegados);
  net.state.peerTk = {}; otros.forEach((nx) => { net.state.peerTk[nx] = net._repH(); });
  net._hello = () => {}; net._presPublish = (v, why) => { if (why === 'al volver o actualizar') avisos.push(net.myReads().length); return Promise.resolve(true); }; // (el latido de siempre, aparte)
  // un relé «caído»: se cierra y no vuelve a abrir hasta que se levante
  const caidos = new Set(), conecta = net._connect; net._connect = function (u) { if (!caidos.has(u)) return conecta.apply(this, arguments); };
  const cae = (i) => { caidos.add(U[i]); Array.from(relays[i].wss.clients).forEach((w) => { if (w.tag !== '/?emi') w.terminate(); }); };
  const par = (nx) => repartoDe(net._tag(pares[nx], A, S._day(0)).pub, U);
  const vuelta = async (n) => { for (let i = 0; i < n; i++) { adelanto += 15000; await net.tick(); await sleep(60); } };
  await net.tick(); await hasta(() => net.openRelayUrls().length === 4, 5000); await vuelta(3); avisos.length = 0;
  // de uno en uno: 60 s caído, 45 s bien (como mucho uno a la vez: nadie se queda sin donde escribirme)
  for (let k = 0; k < 12; k++) { cae(k % 4); await vuelta(4); caidos.clear(); await vuelta(3); }
  r.Q1_n = avisos.length; r.Q1 = r.Q1_n <= 1;
  cae(0); avisos.length = 0; await vuelta(30); r.Q2_n = avisos.slice(); r.Q2 = avisos.join() === '3';
  caidos.clear(); await vuelta(30); avisos.length = 0;
  const B = otros[0], p = par(B); U.forEach((u, i) => { if (p.indexOf(u) >= 0) cae(i); }); await vuelta(6);
  r.Q3_n = avisos.slice(); 
  const emi = mk(B, [contacto(A, pares[B].pub)], (n) => n.pairs.set(A, pares[B])); emi._hello = () => {}; emi._presPublish = () => Promise.resolve(false);
  emi.state.peerTs = { [A]: emi._repH() }; emi.state.peerLee = { [A]: { lee: net.myReads(), at: Date.now() } };
  U.forEach((u) => emi._connect(u)); await hasta(() => emi.openRelayUrls().length === 4, 5000);
  await emi.send(A, 'despues', { solo: true, noWake: true }).catch(() => {});
  r.Q3 = avisos.join() === '2' && (await hasta(() => llegados.has(B + '|despues'), 5000)) !== null;

  // un relé que limita la identificación, con lo mío guardado
  [net, emi].forEach((n) => { n._closeAll(); n._connect = () => {}; n.tick = () => Promise.resolve(); }); // que un reintento suyo no abra también el nuevo
  global.window.NEXO_NET_RELAYS = [L];
  const emi2 = mk(B, [contacto(A, pares[B].pub)], (n) => n.pairs.set(A, pares[B])); emi2._hello = () => {}; emi2._presPublish = () => Promise.resolve(false);
  emi2._connect(L); await hasta(() => emi2.openRelayUrls().length === 1, 5000);
  await emi2.send(A, 'guardado', { solo: true, noWake: true }).catch(() => {}); emi2._closeAll();
  const veces = []; lento.opts.onAuth = () => veces.push(real());
  const otra = new Set(), n2 = mk(A, otros.map((nx) => contacto(nx, pares[nx].pub)), (n) => otros.forEach((nx) => n.pairs.set(nx, pares[nx])), otra); n2._hello = () => {}; n2._presPublish = () => Promise.resolve(false);
  await n2.tick(); r.tocan = (await hasta(() => { const x = n2.relays.get(L); return x && x.open; }, 5000)) !== null ? n2._tagsOn(n2.relays.get(L)).p.length : 0;
  const t1 = real(), re = () => n2.relays.get(L), todas = () => { const x = re(); return !!(x && x.open && x.authOk && x.authOk.size >= r.tocan); };
  r.I0_limito = (await hasta(() => lento.stats.authLimited > 0, 5000)) !== null;
  const reloj = setInterval(() => n2.tick(), 1000);
  r.I1_ms = await hasta(todas, 100000); r.I1 = r.I0_limito && r.I1_ms !== null;
  const despues = veces.filter((t) => t > t1 + 8000), junto = despues.map((t) => despues.filter((x) => x >= t && x < t + 5000).length);
  r.I2_max = Math.max.apply(null, junto.concat(0)); r.I2 = r.I2_max > 0 && r.I2_max <= 8;
  r.I3 = (await hasta(() => otra.has(B + '|guardado'), 8000)) !== null; clearInterval(reloj);

  r.veces = veces.map((t) => Math.round((t - t1) / 1000)).join(' '); r.guardados = lento.events.length;
  r.limites = lento.stats.authLimited;
  r.resultado = ['Q1', 'Q2', 'Q3', 'I1', 'I2', 'I3'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log = olog; if (r.resultado !== 'OK') console.log(logs.slice(-30).join('\n'));
  console.log('LECTURASQUIETAS ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('LECTURASQUIETAS {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}\n'); process.exit(1); });
