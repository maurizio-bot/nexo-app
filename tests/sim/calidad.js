// E1 del cambio de caminos por calidad (docs/CAMBIO_CAMINOS_PLAN.md §1–§2): de las señales de cada camino sale un rango
// bueno/intermedio/malo con anti-brincos. Q1 alejarse por Bluetooth (RSSI que baja y pendiente negativa) pasa a intermedio tras 3
// lecturas, no a la primera; Q2 un pico suelto no cambia nada; Q3 caído = malo al momento; Q4 subir pide 8 buenas; Q5 Wi-Fi local con
// latidos perdidos; Q6 llamada con hueco; Q7 en vivo (calidad_live.js): el evento nativo `onLinkRssi` + la foto de enlaces dan
// `[CALIDAD] … ble b→i` y al cerrarse el enlace `i→m (caído)`; Q8 llamada por conexión directa (WebRTC): rango por su ida y vuelta;
// Q9 (E1b) pérdida del Bluetooth al recibir y calidad por internet por contacto (el mejor OK entre los relés donde él lee);
// Q10 (E2) aviso «cq» entre los dos teléfonos y la MISMA alternativa en los dos (o ninguna), sin aceptar remitentes falsos ni viejos.
// Uso: node calidad.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  global.window = global;
  const { rangoLectura, Calidad } = await importSrc('core/ruta/calidad.js');
  const r = { prueba: 'calidad' };
  const c = new Calidad(); let t = 0; const paso = (nx, k, s) => c.anotar(nx, k, s, t += 10000);
  paso('nxa', 'ble', { rssi: -65, pend: 0, rtt: 200 });
  const q1 = [paso('nxa', 'ble', { rssi: -78, pend: -3.5 }), paso('nxa', 'ble', { rssi: -82, pend: -4 }), paso('nxa', 'ble', { rssi: -85, pend: -4 })];
  r.Q1_alejarse = q1.map((x) => x.rango + (x.cambio ? '!' : '')).join(',') === 'b,b,i!';
  const c2 = new Calidad(); t = 0;
  c2.anotar('nxb', 'ble', { rssi: -70 }, t += 1); const p = c2.anotar('nxb', 'ble', { rssi: -95 }, t += 1); const p2 = c2.anotar('nxb', 'ble', { rssi: -70 }, t += 1);
  r.Q2_pico_suelto = !p.cambio && !p2.cambio && c2.rango('nxb', 'ble') === 'b';
  const q3 = c2.anotar('nxb', 'ble', { caido: true }, t += 1); r.Q3_caido_al_momento = q3.cambio && q3.rango === 'm';
  const sube = []; for (let i = 0; i < 8; i++) sube.push(c2.anotar('nxb', 'ble', { rssi: -60, rtt: 100 }, t += 1).cambio);
  r.Q4_subir_8 = sube.indexOf(true) === 7 && c2.rango('nxb', 'ble') === 'b';
  r.Q5_lan = [rangoLectura('lan', { rtt: 50, idle: 1000 }), rangoLectura('lan', { rtt: 50, idle: 6000 }), rangoLectura('lan', { rtt: 50, idle: 13000 })].join('') === 'bim';
  r.Q6_llamada = [rangoLectura('llamada', { hueco: 300 }), rangoLectura('llamada', { hueco: 2000 }), rangoLectura('llamada', { hueco: 5000 })].join('') === 'bim'
    && rangoLectura('ble', {}) === null;
  // Q7 en vivo, sin temporizador (tick a mano)
  const logs = []; const orig = console.log; console.log = (...a) => logs.push(a.join(' '));
  global.setInterval = () => 0;
  const { CalidadLive } = await importSrc('ui/calidad_live.js');
  const linkView = new Map([['nxc', { state: 'LISTO', rttMs: 150 }]]);
  const ble = { _linkView: linkView, _macToNexoId: new Map([['aabbccddeeff', 'nxc']]), lan: null };
  const L = new CalidadLive(ble); let now = 1e6;
  L.bleRssi({ deviceId: 'AA:BB:CC:DD:EE:FF', media: -66, pend10: 0 }); L.tick(now += 5000);
  for (const [m, pd] of [[-80, -40], [-84, -40], [-87, -40]]) { L.bleRssi({ deviceId: 'AA:BB:CC:DD:EE:FF', media: m, pend10: pd }); L.tick(now += 5000); }
  linkView.delete('nxc'); L.tick(now += 5000);
  console.log = orig;
  const q = logs.filter((l) => l.startsWith('[CALIDAD] nxc ble'));
  r.Q7_vivo = q.length === 2 && /ble b→i \(-87 dBm, -4 dB\/10s, lp 150 ms\)/.test(q[0]) && /ble i→m \(caído\)/.test(q[1]);
  if (!r.Q7_vivo) r.q7_logs = q;
  // Q8 conexión directa (WebRTC): ida y vuelta del par de candidatos → rango «p2p»; como mucho una lectura cada 5 s
  r.Q8_p2p_rangos = [rangoLectura('p2p', { rtt: 80 }), rangoLectura('p2p', { rtt: 500 }), rangoLectura('p2p', { rtt: 1500 })].join('') === 'bim';
  let pide = 0; const p2p = { rtt: () => { pide++; return Promise.resolve(120); } };
  L.p2p('nxd', p2p, 1000); L.p2p('nxd', p2p, 3000); L.p2p('nxd', p2p, 7000); await new Promise((ok) => setImmediate(ok));
  r.Q8_p2p_lee = pide === 2 && L.c.rango('nxd', 'p2p') === 'b';
  // Q9 (E1b) pérdida del Bluetooth al recibir y calidad por internet POR CONTACTO (el mejor OK donde él lee)
  logs.length = 0; console.log = (...a) => logs.push(a.join(' '));
  const lv2 = new Map([['nxe', { state: 'LISTO', rttMs: 100 }]]);
  const pts = { 'wss://r1': { ok: 5, tOk: 9000 }, 'wss://r2': { ok: 3, tOk: 600 }, 'wss://r3': { ok: 4, tOk: 300 } };
  const net2 = { peers: new Map([['nxf', { up: true }], ['nxg', { up: true }]]), canReach: (nx) => nx !== 'nxg', peerReads: (nx) => nx === 'nxf' ? ['wss://r1', 'wss://r2'] : null, relayUrls: () => ['wss://r3'], _puntos: pts };
  const L2 = new CalidadLive({ _linkView: lv2, _macToNexoId: new Map(), lan: null, net: net2 }); let n2 = 2e6;
  L2.tick(n2 += 5000);
  r.Q9_net_donde_lee = L2.c.rango('nxf', 'net') === 'b' && L2.c.rango('nxg', 'net') === null;   // r2 (600 ms) y no r3: él no lee en r3
  pts['wss://r2'].tOk = 5000; for (let i = 0; i < 3; i++) L2.tick(n2 += 5000);
  r.Q9_net_lento_intermedio = L2.c.rango('nxf', 'net') === 'i';
  for (let i = 0; i < 3; i++) { L2.perdidaBle('nxe', 0.25); L2.tick(n2 += 5000); }
  r.Q9_perdida_bt = L2.c.rango('nxe', 'ble') === 'i' && logs.some((l) => /nxe ble b→i \(lp 100 ms, pérdida 25 %\)/.test(l));
  // Q10 (E2) aviso «cq» entre los dos: A ve el Bluetooth bajar a intermedio → se lo dice a B (que no mide RSSI: servidor GATT) → B lo
  // toma y contesta con sus caminos → los dos eligen la MISMA alternativa (internet). Sin internet: sin alternativa en los dos.
  const mk = (me, other, netOk) => {
    const b = { localNexoId: me, _linkView: new Map(), _macToNexoId: new Map(), lan: null, sent: [],
      _bleReadyFor: (nx) => nx === other ? 'AA:00:00:00:00:0' + (me === 'nxaaaaaaaa' ? '1' : '2') : null,
      net: { canReach: () => netOk(), peers: new Map(), gwOnly: () => false } };
    return b;
  };
  let netOk = true;
  const bA = mk('nxaaaaaaaa', 'nxbbbbbbbb', () => netOk), bB = mk('nxbbbbbbbb', 'nxaaaaaaaa', () => netOk);
  const QA = new CalidadLive(bA), QB = new CalidadLive(bB);
  const wire = (from, to, Q) => { from._sendMessageNative = (dev, obj) => { from.sent.push(dev); Q.onPeer(JSON.parse(obj), 'net:' + from.localNexoId); return Promise.resolve(); }; };
  wire(bA, bB, QB); wire(bB, bA, QA);
  bA._linkView.set('nxbbbbbbbb', { state: 'LISTO', rttMs: 120 });
  let n3 = 3e6;
  QA.bleRssi({ deviceId: 'x', media: -70 }); // sin mapa: no cuenta
  QA.rssi.set('nxbbbbbbbb', { media: -70, pend: 0, at: Date.now() }); QA.tick(n3 += 5000);
  r.Q10_bueno_sin_aviso = QA.aviso('nxbbbbbbbb') === null && bA.sent.length === 0;
  for (let i = 0; i < 3; i++) { QA.rssi.set('nxbbbbbbbb', { media: -86, pend: -1, at: Date.now() }); QA.tick(n3 += 5000); }
  const aA = QA.aviso('nxbbbbbbbb'), aB = QB.aviso('nxaaaaaaaa');
  r.Q10_avisa_y_contesta = bA.sent.length >= 1 && bB.sent.length >= 1 && QB.rangoDe('nxaaaaaaaa', 'ble') === 'i';
  r.Q10_misma_alternativa = !!(aA && aB && aA.alt === 'net' && aB.alt === 'net' && aA.carril === 'ble');
  netOk = false; QA._recalc('nxbbbbbbbb'); QB._recalc('nxaaaaaaaa');
  const zA = QA.aviso('nxbbbbbbbb'), zB = QB.aviso('nxaaaaaaaa');
  r.Q10_sin_alternativa = !!(zA && zB && zA.alt === null && zB.alt === null);
  r.Q10_falso_remitente = QB.onPeer({ type: 'cq', from: 'nxcccccccc', c: 'ble', r: 'm', alt: [] }, 'net:nxaaaaaaaa') === true && QB.rangoDe('nxaaaaaaaa', 'ble') === 'i';
  r.Q10_viejo = (QB.onPeer({ type: 'cq', ts: Date.now() - 600000, from: 'nxaaaaaaaa', c: 'ble', r: 'm', alt: [] }, 'net:nxaaaaaaaa'), QB.rangoDe('nxaaaaaaaa', 'ble') === 'i');
  console.log = orig;
  r.resultado = Object.keys(r).filter((k) => /^Q\d/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CALIDAD ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CALIDAD ' + JSON.stringify({ prueba: 'calidad', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
