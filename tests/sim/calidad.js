// E1 del cambio de caminos por calidad (docs/CAMBIO_CAMINOS_PLAN.md §1–§2): de las señales de cada camino sale un rango
// bueno/intermedio/malo con anti-brincos. Q1 alejarse por Bluetooth (RSSI que baja y pendiente negativa) pasa a intermedio tras 3
// lecturas, no a la primera; Q2 un pico suelto no cambia nada; Q3 caído = malo al momento; Q4 subir pide 8 buenas; Q5 Wi-Fi local con
// latidos perdidos; Q6 llamada con hueco; Q7 en vivo (calidad_live.js): el evento nativo `onLinkRssi` + la foto de enlaces dan
// `[CALIDAD] … ble b→i` y al cerrarse el enlace `i→m (caído)`; Q8 llamada por conexión directa (WebRTC): rango por su ida y vuelta;
// Q9 (E1b) pérdida del Bluetooth al recibir y calidad por internet por contacto (el mejor OK entre los relés donde él lee);
// Q10 (E2) aviso «cq» entre los dos teléfonos y la MISMA alternativa en los dos (o ninguna), sin aceptar remitentes falsos ni viejos.
// Q11 (E3) preparar y cambiar: Bluetooth en intermedio → prepara internet (saludo); en malo → el resolvedor deja el Bluetooth y lo que
// iba por él pasa a internet (relink); todos malos → el de siempre; vuelve a bueno → otra vez Bluetooth; Wi-Fi flojo con él cerca →
// el Bluetooth se pide con prisa («preparar»); el otro me dice «malo» por «cq» → también cambio yo.
// Q12 (P1) el estado compacto «est» (internet, enlaces, puente, Wi-Fi Direct) entre los dos: al saludar el enlace y en el «cq».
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
  const sube = []; for (let i = 0; i < 8; i++) sube.push(c2.anotar('nxb', 'ble', { rssi: -60, rtt: 100 }, t += 5000).cambio); // F-17 S3: al ritmo real (de malo, además 30 s)
  r.Q4_subir_8 = sube.indexOf(true) === 7 && c2.rango('nxb', 'ble') === 'b';
  // Q4b/Q4c (revisión de F-17 S3): el reloj del sistema retrocede 2 min en plena racha. La espera (30 s para subir de MALO, 8 s para
  // bajar a MALO) se cuenta desde la lectura del retroceso: no se alarga con lo que retrocedió el reloj.
  const c4 = new Calidad(); let t4 = 1000000; c4.anotar('nxr', 'lan', { rtt: 50, idle: 1000 }, t4); c4.anotar('nxr', 'lan', { caido: true }, t4 += 5000);
  for (let i = 0; i < 3; i++) c4.anotar('nxr', 'lan', { rtt: 50, idle: 1000 }, t4 += 5000);
  t4 -= 120000; const sube4 = []; for (let i = 0; i < 12; i++) sube4.push(c4.anotar('nxr', 'lan', { rtt: 50, idle: 1000 }, t4 += 5000).cambio);
  r.Q4b_reloj_atras_sube_en_30_s = sube4.indexOf(true) >= 0 && sube4.indexOf(true) <= 7 && c4.rango('nxr', 'lan') === 'b';
  if (!r.Q4b_reloj_atras_sube_en_30_s) r.q4b_lecturas_hasta_subir = sube4.indexOf(true);
  const c5 = new Calidad(); let t5 = 1000000; c5.anotar('nxs', 'lan', { rtt: 50, idle: 1000 }, t5);
  c5.anotar('nxs', 'lan', { rtt: -1, idle: 13000 }, t5 += 5000);
  t5 -= 120000; const baja5 = []; for (let i = 0; i < 6; i++) baja5.push(c5.anotar('nxs', 'lan', { rtt: -1, idle: 13000 }, t5 += 5000).cambio);
  r.Q4c_reloj_atras_baja_en_8_s = baja5.indexOf(true) >= 0 && baja5.indexOf(true) <= 2 && c5.rango('nxs', 'lan') === 'm';
  if (!r.Q4c_reloj_atras_baja_en_8_s) r.q4c_lecturas_hasta_bajar = baja5.indexOf(true);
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
  const q = logs.filter((l) => /^\[CALIDAD\] nxc ble [bim]→/.test(l));
  r.Q7_vivo = q.length === 2 && /ble b→i \(-87 dBm, -4 dB\/10s, lp 150 ms\)/.test(q[0]) && /ble i→m \(caído\)/.test(q[1]);
  if (!r.Q7_vivo) r.q7_logs = q;
  // Q7b (diagnóstico 03-12 09:00): un enlace de PASO anónimo del puente («a:<mac>») no se califica: al soltarlo no sale «caído»
  const lvA = new Map([['a:43bda292aada', { state: 'LISTO', rttMs: 90 }]]); const LA = new CalidadLive({ _linkView: lvA, _macToNexoId: new Map(), lan: null });
  const nLog = logs.length; console.log = (...a) => logs.push(a.join(' ')); LA.tick(now += 5000); lvA.clear(); LA.tick(now += 5000); console.log = orig;
  r.Q7b_paso_anonimo = !logs.slice(nLog).some((l) => /a:43bda292aada/.test(l)) && !LA.diagLineas().some((l) => /a:/.test(l));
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
  r.Q10_avisa_y_contesta = bA.sent.length >= 1 && bB.sent.length >= 1 && QB.pistaDe('nxaaaaaaaa', 'ble') === 'i';
  r.Q10_misma_alternativa = !!(aA && aA.alt === 'net' && aA.carril === 'ble') && aB === null; // F5: quien mide bien no repite el aviso (solo pista)
  netOk = false; QA._recalc('nxbbbbbbbb'); QB._recalc('nxaaaaaaaa');
  const zA = QA.aviso('nxbbbbbbbb'), zB = QB.aviso('nxaaaaaaaa');
  r.Q10_sin_alternativa = !!(zA && zA.alt === null) && zB === null;
  r.Q10_falso_remitente = QB.onPeer({ type: 'cq', from: 'nxcccccccc', c: 'ble', r: 'm', alt: [] }, 'net:nxaaaaaaaa') === true && QB.pistaDe('nxaaaaaaaa', 'ble') === 'i';
  r.Q10_viejo = (QB.onPeer({ type: 'cq', ts: Date.now() - 600000, from: 'nxaaaaaaaa', c: 'ble', r: 'm', alt: [] }, 'net:nxaaaaaaaa'), QB.pistaDe('nxaaaaaaaa', 'ble') === 'i');
  // P7e (10-12, diag. 3278): el MISMO aviso (mismo ts) llega por Wi-Fi y por internet: se atiende una vez
  { const L = [], l0 = console.log; console.log = (m) => L.push(String(m)); const tsR = Date.now() - 1000;
    QB.onPeer({ type: 'cq', ts: tsR, from: 'nxaaaaaaaa', c: 'lan', r: 'i', alt: [], re: 1 }, 'net:nxaaaaaaaa');
    QB.onPeer({ type: 'cq', ts: tsR, from: 'nxaaaaaaaa', c: 'lan', r: 'i', alt: [], re: 1 }, 'lan:nxaaaaaaaa');
    QB.onPeer({ type: 'cq', ts: tsR + 5, from: 'nxaaaaaaaa', c: 'lan', r: 'b', alt: [], re: 1 }, 'net:nxaaaaaaaa');
    console.log = l0;
    const dice = L.filter((x) => /me dice: lan=/.test(x));
    r.Q10_P7e_copia_repetida_una_vez = dice.length === 2 && /lan=i/.test(dice[0]) && /lan=b/.test(dice[1]); }
  // Q11 (E3)
  const { bleStartup } = await importSrc('ui/ble_startup.js');
  const { BLE_LINK_VIEW_METHODS } = await importSrc('ui/ble_link_view.js');
  logs.length = 0;
  const NX = 'nxbbbbbbbb', MAC = 'aa0000000001';
  let netUp = false, lanUp = false;
  const probes = [], relinks = [], resends = [];
  const b3 = { localNexoId: 'nxaaaaaaaa', _linkView: new Map([[NX, { state: 'LISTO', rttMs: 120 }]]), _macToNexoId: new Map([[MAC, NX]]),
    _nexoIdToMac: new Map(), connectedDevices: new Map(), foundDevices: new Map(), _macOfOther: () => false,
    lan: { canReach: () => lanUp, links: new Map(), quality: () => null },
    net: { canReach: () => netUp, online: () => true, gwOnly: () => false, peers: new Map(), probe: (nx, why) => { probes.push(nx); return true; } },
    _bleReadyFor: (nx) => nx === NX ? MAC : null, btNear: () => true,
    ackSystem: { relink: (a, b) => relinks.push(a + '>' + b), upgradeLinks: () => 0 }, _resendPendingMessages: (nx) => resends.push(nx),
    _sendMessageNative: () => Promise.resolve() };
  ['_resolveDeviceIdForNexoId', '_resolveFallback', '_rutaHechos', '_internetCuenta', '_netLlego', '_rutaElegir', '_rutaCamb'].forEach((k) => { if (bleStartup[k]) b3[k] = bleStartup[k]; }); // M11c: el resolvedor pide a elegir()
  const Q3 = new CalidadLive(b3); b3.calidad = Q3; let n4 = 4e6;
  const rs = (m) => { Q3.rssi.set(NX, { media: m, pend: 0, at: Date.now() }); Q3.tick(n4 += 5000); };
  rs(-70);
  r.Q11_texto_por_bt = b3._resolveDeviceIdForNexoId(NX, false, 'text') === MAC;
  for (let i = 0; i < 3; i++) rs(-86);
  r.Q11_intermedio_prepara = Q3.c.rango(NX, 'ble') === 'i' && probes.length === 1 && relinks.length === 0 && logs.some((l) => /nxbbbbbbbb ble flojo: preparo net/.test(l));
  netUp = true; // el saludo trajo internet: ya está preparado
  for (let i = 0; i < 2; i++) rs(-95);
  r.Q11_malo_cambia = Q3.c.rango(NX, 'ble') === 'm' && relinks.indexOf(MAC + '>net:' + NX) >= 0 && resends.indexOf(NX) >= 0 &&
    b3._resolveDeviceIdForNexoId(NX, false, 'text') === 'net:' + NX && logs.some((l) => /ble MALO: cambio a net/.test(l));
  // internet también malo → no hay a dónde: el de siempre (Bluetooth)
  Q3.c.anotar(NX, 'net', { sinOk: 20000 }, n4 += 1);
  r.Q11_todos_malos = b3._resolveDeviceIdForNexoId(NX, false, 'text') === MAC;
  Q3.c.olvidar(NX, 'net');
  for (let i = 0; i < 8; i++) rs(-65);
  r.Q11_vuelve = Q3.c.rango(NX, 'ble') === 'b' && b3._resolveDeviceIdForNexoId(NX, false, 'text') === MAC;
  // Wi-Fi flojo, Bluetooth aún no listo pero cerca → se pide el enlace con prisa («preparar»)
  b3._bleReadyFor = () => null; b3._linkPrepUntil = null; b3._linkManualAt = new Map(); b3._linkAliveAt = new Map(); b3._linkExtra = new Map();
  b3._linkWantsSoon = () => {}; b3._linkPrepare = BLE_LINK_VIEW_METHODS._linkPrepare; b3._linkWantOf = BLE_LINK_VIEW_METHODS._linkWantOf;
  b3.getBLEContacts = () => [{ nexoId: NX }]; b3._linkPending = () => false; b3._hasActiveFileTransfer = () => false; b3._linkPass = new Map(); b3._linkMacs = () => new Set();
  Q3.preparar(NX, 'lan', n4 += 1);
  const w = BLE_LINK_VIEW_METHODS._linkWants.call(b3).filter((x) => x.nx === NX)[0];
  r.Q11_prepara_bt = !!(w && w.why === 'preparar' && w.prio === 3);
  // el otro me dice que el Wi-Fi está MALO (él lo mide): yo también dejo el Wi-Fi
  lanUp = true; b3._bleReadyFor = (nx) => nx === NX ? MAC : null; relinks.length = 0;
  b3._resolveDeviceIdForNexoId(NX);
  Q3.onPeer({ type: 'cq', from: NX, c: 'lan', r: 'm', alt: ['net', 'ble'] }, 'net:' + NX);
  // F5: ya NO (la pista del par solo acelera mi sonda; decide mi medida): con mi Wi-Fi bueno sigo por el Wi-Fi y no hay relink a internet
  r.Q11_el_otro_dice_malo = b3._resolveDeviceIdForNexoId(NX) !== 'net:' + NX && relinks.indexOf('lan:' + NX + '>net:' + NX) < 0;
  // Q12 (P1, COORDINACION_CAMINOS §11): el estado compacto «est». A tiene internet SOLO prestado y 5 enlaces listos; al saludar el
  // enlace (avisarEst) B lo sabe (estDe) y le contesta una vez con el suyo; tope de uno cada 10 s; un remitente falso o un est raro se
  // ignoran; a los 5 min ya no vale; el «cq» de rango también lo lleva; el diagnóstico lo dice («él: internet prestado · 5 enlaces BT»).
  const { estValido, estTxt } = await importSrc('ui/calidad_live.js');
  const five = { all: ['c:AA|LISTO|247|1', 's:BB|LISTO|185|1', 'c:CC|CONECTANDO|0|1'] }, two = { all: ['c:DD|LISTO|247|1', 'c:EE|LISTO|23|1', 's:FF|LISTO|185|1'] };
  const pA = mk('nxaaaaaaaa', 'nxbbbbbbbb', () => true), pB = mk('nxbbbbbbbb', 'nxaaaaaaaa', () => true);
  pA._linkView = new Map([['nxbbbbbbbb', five], ['nxdddddddd', two]]);
  pA.net = { canReach: () => true, peers: new Map(), gwOnly: () => true, _realOpenCount: () => 0 };
  pB.net = { canReach: () => true, peers: new Map(), gwOnly: () => false, _realOpenCount: () => 2, wifi: true, gw: { wdAny: () => false } };
  const EA = new CalidadLive(pA), EB = new CalidadLive(pB);
  wire(pA, pB, EB); wire(pB, pA, EA);
  r.Q12_saludo = EA.avisarEst('nxbbbbbbbb', false) === true && (EB.estDe('nxaaaaaaaa') || {}).i === 'p' && EB.estDe('nxaaaaaaaa').l === 5 &&
    EB.estDe('nxaaaaaaaa').g === 0 && (EA.estDe('nxbbbbbbbb') || {}).i === 'w' && EA.estDe('nxbbbbbbbb').g === 1 && pB.sent.length === 1;
  r.Q12_tope = EA.avisarEst('nxbbbbbbbb', false) === false && pA.sent.length === 1;
  EB.onPeer({ type: 'cq', from: 'nxcccccccc', ts: Date.now(), e: { v: 1, i: '-', l: 0, t: Date.now() } }, 'net:nxaaaaaaaa');
  EB.onPeer({ type: 'cq', from: 'nxaaaaaaaa', ts: Date.now(), e: { v: 1, i: 'x', l: 0, t: Date.now() } }, 'net:nxaaaaaaaa');
  r.Q12_falso_o_raro = EB.estDe('nxcccccccc') === null && EB.estDe('nxaaaaaaaa').i === 'p';
  const now12 = Date.now();
  r.Q12_valida = !estValido({ v: 1, i: 'w', l: 7, L: 6, t: now12 }, now12) && !estValido({ v: 1, i: 'w', l: 1, t: now12 - 400000 }, now12) &&
    !estValido({ v: 1, i: 'w', l: 1, b: 2, t: now12 }, now12) && !!estValido({ v: 1, i: 'd', l: 1, L: 6, b: 1, z: 0, t: now12 }, now12);
  pA.net.gwOnly = () => false; // A pierde el internet prestado: el «cq» de rango lleva el estado nuevo
  EA._avisar('nxbbbbbbbb', 'ble', 'i', Date.now(), false);
  r.Q12_en_cq = EB.estDe('nxaaaaaaaa').i === '-' && EB.pistaDe('nxaaaaaaaa', 'ble') === 'i';
  r.Q12_diag = EB.diagLineas().some((l) => /él: sin internet · 5 enlaces BT/.test(l)) && estTxt({ v: 1, i: 'p', l: 5, L: 6, g: 1, b: 1 }) === 'internet prestado · 5/6 enlaces BT · puede ser puente · batería baja';
  EA._bat = { level: 0.1, charging: false }; pB.sent.length = 0; EA._estAt = {};
  EA.avisarEst('nxbbbbbbbb', false);
  const eb = EB.estDe('nxaaaaaaaa'); EA._bat = { level: 0.1, charging: true };
  r.Q12_bateria = !!eb && eb.b === 1 && eb.z === 0 && EA.miEst().b === 0 && EA.miEst().z === 1 && new CalidadLive(pA).miEst().b === undefined;
  // Q12_wd_ocupado (06-12): con el WifiDirect REAL, un turno en curso (envío o recepción) sale en mi estado como «Wi-Fi Direct ocupado»
  // y al soltarlo se quita. Antes miEst preguntaba typeof busy === 'function', pero busy es un booleano (getter): nunca se marcaba.
  {
    global.CustomEvent = global.CustomEvent || function CustomEvent(n, o) { this.type = n; this.detail = o && o.detail; };
    const W = await importSrc('ui/wifi_direct.js');
    const wd = new W.WifiDirect({ localNexoId: 'nxwwwwwwww', _macToNexoId: new Map() });
    const pW = mk('nxwwwwwwww', 'nxbbbbbbbb', () => true); pW.wifiDirect = wd;
    const EW = new CalidadLive(pW);
    const libre = EW.miEst().wd;
    const tomo = wd._tomar('in', 'f1'); const ocupado = EW.miEst().wd;
    wd._soltar('in', 'f1'); const despues = EW.miEst().wd;
    r.Q12_wd_ocupado = tomo === true && !libre && ocupado === 1 && !despues;
    if (!r.Q12_wd_ocupado) r.q12_wd = { tomo, libre, ocupado, despues };
  }
  // P2: A recupera internet (Wi-Fi) → antes de 10 s espera el tope; pasado, en el siguiente paso del reloj B lo sabe; sin cambio no sale nada; A se
  // queda sin internet → urgente, sale aunque acabe de mandar.
  EA._bat = null; pA.net._realOpenCount = () => 1; pA.net.wifi = true; const s0 = pA.sent.length;
  EA.tick(Date.now()); const t0x = pA.sent.length; EA._estAt.nxbbbbbbbb -= 11000; EA.tick(Date.now()); const tr1 = EB.estDe('nxaaaaaaaa');
  EA.tick(Date.now()); const s1 = pA.sent.length;
  pA.net._realOpenCount = () => 0; EA.tick(Date.now()); const tr2 = EB.estDe('nxaaaaaaaa');
  r.Q12_cambio_al_momento = s0 > 0 && t0x === s0 && !!tr1 && tr1.i === 'w' && s1 === s0 + 1 && !!tr2 && tr2.i === '-' && pA.sent.length === s0 + 2;
  EB._est.get('nxaaaaaaaa').at -= 301000;
  r.Q12_caduca = EB.estDe('nxaaaaaaaa') === null;
  // Q13 (03-12, diag. S24 3211 09:18): al volver a la app, un contacto que «se cae» de internet (ya no se le oía antes de volver) y
  // vuelve 5 s después NO es un cambio de camino (ni «net→ninguno» ni «ninguno→net», sin diagnóstico); uno de verdad (sin volver a la
  // app), sí.
  {
    const lg = []; console.log = (...a) => lg.push(a.join(' '));
    let diags = 0; global.window = global.window || {}; const w = global.window;
    const oldAd = w.__nexoAutoDiag, oldEs = w.NEXO_CAMINO_ESPERA_MS;
    w.__nexoAutoDiag = { report: () => { diags++; return 'enviado'; } }; w.NEXO_CAMINO_ESPERA_MS = 20;
    Object.defineProperty(w, '__nexoDiagCosto', { configurable: true, get: () => () => ({ sin: 1, lentos: 0 }), set: () => {} }); // F-287: aquí cada cambio dejó un mensaje sin llegar (sin costo no se manda: caminotarde.js C14)
    let up = true; const t0 = Date.now();
    const nt = { peers: new Map([['nxjjjjjjjj', { lastRx: t0 - 200000 }]]), canReach: () => up, _backAt: 0, gwOnly: () => false };
    const bj = { _linkView: new Map(), _macToNexoId: new Map(), lan: null, net: nt, _bleReadyFor: () => null, _resolveDeviceIdForNexoId: () => (up ? 'net:nxjjjjjjjj' : null) };
    const LJ = new CalidadLive(bj);
    LJ._vigilarCamino(t0);                                  // primera vista: net
    nt._backAt = t0 + 1000; up = false; LJ._vigilarCamino(t0 + 25000); // 24 s tras volver: «se cae» (no se le oía desde antes)
    up = true; LJ._vigilarCamino(t0 + 30000);               // 5 s después contesta
    await new Promise((ok) => setTimeout(ok, 60));
    const sinCambio = diags === 0 && !lg.some((l) => /\[CAMINO\] nxjjjjjjjj (net|ninguno)→(net|ninguno)$/.test(l));
    up = false; nt.peers.get('nxjjjjjjjj').lastRx = t0 + 300000; LJ._vigilarCamino(t0 + 200000); // caída de verdad (lejos de volver; se le sigue oyendo: no se fue)
    await new Promise((ok) => setTimeout(ok, 60));
    // Q13b (03-12, diag. S24 10:52, Zhelowsky): ya «ninguno» desde ANTES de volver y aparece 20 s después de volver → sin diagnóstico
    const d0 = diags; up = false; const LK = new CalidadLive(bj); nt._backAt = 0; bj._linkView.set('nxjjjjjjjj', {}); // a la vista (como ya conocido)
    LK._vigilarCamino(t0 + 300000);                          // con la app detrás: sin camino
    nt._backAt = t0 + 400000; up = true; nt.peers.get('nxjjjjjjjj').lastRx = t0 + 420000; LK._vigilarCamino(t0 + 420000); // vuelve la app; 20 s después ya se le oye
    await new Promise((ok) => setTimeout(ok, 60));
    r.Q13b_ninguno_de_antes_no_cuenta = diags === d0 && lg.some((l) => /nxjjjjjjjj ninguno→net: ya estaba sin camino/.test(l));
    up = false; LK._vigilarCamino(t0 + 430000); up = true; LK._vigilarCamino(t0 + 440000); // caída y vuelta DESPUÉS de volver: sí cuenta
    await new Promise((ok) => setTimeout(ok, 60));
    r.Q13b_caida_tras_volver_si = diags === d0 + 1;
    r.Q13_volver_no_es_cambio = sinCambio;
    r.Q13_caida_real_si = d0 === 1;
    if (!(r.Q13_volver_no_es_cambio && r.Q13_caida_real_si && r.Q13b_ninguno_de_antes_no_cuenta && r.Q13b_caida_tras_volver_si)) r.q13_logs = lg.filter((l) => /CAMINO/.test(l));
    // Q13d (12-12, diag. automático 3311 21:27, c95d «ninguno→net»): su «net→ninguno» no contó (ya no se le oía antes de volver) y
    // contestó al saludo 58 s después; el tick lo vio a los 60,000 s justos (12 ticks de 5 s) y el «< 60 s» lo dejó pasar. Su caída no
    // contó → su vuelta tampoco, se tarde lo que se tarde (hecho, no tiempo): ni a los 60 s justos ni a los 17 min
    {
      const d1 = diags;
      for (const [nx, tras] of [['nxdddddddd', 60000], ['nxeeeeeeee', 1020000]]) {
        let u2 = true; const n2 = { peers: new Map([[nx, { lastRx: t0 - 200000 }]]), canReach: () => u2, _backAt: 0, gwOnly: () => false };
        const b2 = { _linkView: new Map(), _macToNexoId: new Map(), lan: null, net: n2, _bleReadyFor: () => null, _resolveDeviceIdForNexoId: () => (u2 ? 'net:' + nx : null) };
        const L2 = new CalidadLive(b2);
        L2._vigilarCamino(t0);
        n2._backAt = t0 + 1000; u2 = false; L2._vigilarCamino(t0 + 25000);   // no contó: ya no se le oía antes de volver
        u2 = true; n2.peers.get(nx).lastRx = t0 + 25000 + tras - 1600; L2._vigilarCamino(t0 + 25000 + tras); // contesta al saludo
      }
      await new Promise((ok) => setTimeout(ok, 60));
      r.Q13d_vuelta_tardia_no_cuenta = diags === d1;
    }
    // Q14 (03-12, diag. S24 09:31/09:41): MI red cambia (Wi-Fi → datos) y todos «se caen» unos segundos: ni «net→ninguno» ni el regreso
    // cuentan como cambio de camino (sin diagnóstico)
    up = true; nt._backAt = 0; LJ._vigilarCamino(t0 + 400000); await new Promise((ok) => setTimeout(ok, 60)); // vuelve a net y se asienta
    diags = 0; lg.length = 0;
    nt._ownNetAt = t0 + 500000; up = false; LJ._vigilarCamino(t0 + 501000);
    up = true; LJ._vigilarCamino(t0 + 511000);
    await new Promise((ok) => setTimeout(ok, 60));
    r.Q14_mi_red_no_es_cambio = diags === 0 && !lg.some((l) => /\[CAMINO\] nxjjjjjjjj (net|ninguno)→(net|ninguno)$/.test(l));
    if (!r.Q14_mi_red_no_es_cambio) r.q14_logs = lg.filter((l) => /CAMINO/.test(l));
    // Q14b (06-12, diag. automático 3226 05-12 16:33: 5 contactos «net→ninguno→net» con la app DETRÁS): con la app oculta, que se le
    // deje de oír no es cambio de camino (sin diagnóstico); la misma caída con la app a la vista, sí
    {
      const oldDoc = global.document; global.document = { visibilityState: 'hidden' };
      nt._ownNetAt = 0; nt._backAt = 0; up = true; LJ._vigilarCamino(t0 + 600000); await new Promise((ok) => setTimeout(ok, 60));
      diags = 0; lg.length = 0;
      up = false; LJ._vigilarCamino(t0 + 601000); global.document = { visibilityState: 'visible' }; up = true; LJ._vigilarCamino(t0 + 602000);
      await new Promise((ok) => setTimeout(ok, 60));
      r.Q14b_oculta_no_es_cambio = diags === 0 && lg.some((l) => /nxjjjjjjjj net→ninguno: con la app detrás/.test(l));
      up = false; LJ._vigilarCamino(t0 + 800000); up = true; LJ._vigilarCamino(t0 + 806000);
      await new Promise((ok) => setTimeout(ok, 60));
      r.Q14b_a_la_vista_si = diags === 1;
      if (oldDoc === undefined) delete global.document; else global.document = oldDoc;
      if (!(r.Q14b_oculta_no_es_cambio && r.Q14b_a_la_vista_si)) r.q14b_logs = lg.filter((l) => /CAMINO/.test(l));
    }
    // Q13c (03-12, diag. Motorola 11:07, Zhelowsky «ble→net→ble»): 2 s tras volver el enlace BT medio muerto se corta y 6 s después
    // vuelve → sin diagnóstico; la misma ida y vuelta lejos de volver, sí
    {
      let bt = true; const nc = { peers: new Map(), canReach: () => true, _backAt: 0, gwOnly: () => false };
      const bc = { _linkView: new Map([['nxkkkkkkkk', {}]]), _macToNexoId: new Map(), lan: null, net: nc, _bleReadyFor: () => bt,
        _resolveDeviceIdForNexoId: () => (bt ? 'AA:BB:CC:DD:EE:FF' : 'net:nxkkkkkkkk') };
      const LC = new CalidadLive(bc); const c0 = 0; diags = 0; lg.length = 0;
      LC._vigilarCamino(t0); r.Q13c_carril_ble = LC.caminoAhora('nxkkkkkkkk') === 'ble';
      nc._backAt = t0 + 100000; bt = false; LC._vigilarCamino(t0 + 102000); bt = true; LC._vigilarCamino(t0 + 108000);
      await new Promise((ok) => setTimeout(ok, 60));
      r.Q13c_rehecho_al_volver_no = diags === c0 && lg.some((l) => /nxkkkkkkkk ble→net→ble: se rehízo/.test(l));
      bt = false; LC._vigilarCamino(t0 + 300000); bt = true; LC._vigilarCamino(t0 + 306000);
      await new Promise((ok) => setTimeout(ok, 60));
      r.Q13c_lejos_de_volver_si = diags === c0 + 1;
      if (!(r.Q13c_carril_ble && r.Q13c_rehecho_al_volver_no && r.Q13c_lejos_de_volver_si)) r.q13c_logs = lg.filter((l) => /CAMINO/.test(l));
    }
    w.__nexoAutoDiag = oldAd; w.NEXO_CAMINO_ESPERA_MS = oldEs; console.log = orig;
  }
  // Q15 (P3, COORDINACION_CAMINOS §5): la regla común con los «est». Él lleno (6 enlaces, sin enlace conmigo) + internet → no se le pide
  // enlace Bluetooth (sin internet, sí); batería baja de cualquiera + internet → no Wi-Fi Direct; sin datos («no sé») no cambia nada.
  {
    const { reglaP3, estLleno } = await importSrc('ui/calidad_live.js');
    const { BLE_LINK_VIEW_METHODS } = await importSrc('ui/ble_link_view.js');
    const n = Date.now(), lleno = { v: 1, i: 'd', l: 6, t: n }, libre = { v: 1, i: 'd', l: 2, t: n }, baja = { v: 1, i: 'd', l: 1, b: 1, t: n };
    r.Q15_regla = estLleno(lleno) && !estLleno(libre) && estLleno({ v: 1, i: 'd', l: 3, L: 3, t: n }) &&
      reglaP3(null, lleno, { netOk: true }).pedirBt === false && reglaP3(null, lleno, { netOk: false }).pedirBt === true &&
      reglaP3(null, lleno, { netOk: true, enlace: true }).pedirBt === true && reglaP3(null, null, { netOk: true }).pedirBt === true &&
      reglaP3(baja, null, { netOk: true }).wd === false && reglaP3(null, baja, { netOk: true }).wd === false && reglaP3(baja, baja, { netOk: false }).wd === true &&
      reglaP3(libre, libre, { netOk: true }).wd === true;
    const ests = { nxllllllll: lleno, nxffffffff: libre };
    let netOk = true;
    const fake = Object.assign({}, BLE_LINK_VIEW_METHODS, { _cameraBlePaused: false, isDummyMode: false, _activeChatDeviceId: null, calls: null,
      getBLEContacts: () => [{ nexoId: 'nxllllllll' }, { nexoId: 'nxffffffff' }], _bleReadyFor: () => null, _hasActiveFileTransfer: () => false,
      _linkPending: () => true, _linkManualAt: new Map(), _linkAliveAt: new Map(), _linkExtra: new Map(), _linkPass: new Map(), _linkMacs: () => new Map(),
      calidad: { estDe: (x) => ests[x] || null }, net: { canReach: () => netOk } });
    const quien = () => fake._linkWants().map((w) => w.nx).join(',');
    const conNet = quien(); netOk = false; const sinNet = quien();
    netOk = true; fake._linkManualAt.set('nxllllllll', Date.now()); const aMano = quien();
    r.Q15_no_pedir_al_lleno = conNet === 'nxffffffff' && sinNet === 'nxllllllll,nxffffffff' && aMano === 'nxllllllll,nxffffffff';
    if (!r.Q15_no_pedir_al_lleno) r.q15 = { conNet, sinNet, aMano };
  }
  // Q16 (diag. S24 3224 05-12 09:53): el Vivo dijo «ble=m» justo al reconectar y el S24 mandó todo por internet 2 min, aunque por ese
  // mismo Bluetooth el texto se entregó en 209 ms. Un acuse rápido por el enlace DESPUÉS de su aviso es medida mía y vale más que su «malo».
  {
    const NQ = 'nxqqqqqqqq', MQ = '11:22:33:44:55:66';
    const lvq = new Map([[NQ, { state: 'LISTO', rttMs: 80 }]]);
    const bq = { _linkView: lvq, _macToNexoId: new Map([['112233445566', NQ]]), lan: null, net: null, localNexoId: 'nxmmmmmmmm',
      _bleReadyFor: () => MQ, _deviceStates: new Map([['112233445566', { since: Date.now() - 30000 }], [MQ, { since: Date.now() - 30000 }]]), _sendMessageNative: () => Promise.resolve() };
    const QQ = new CalidadLive(bq); QQ.tick(Date.now());
    QQ.onPeer({ type: 'cq', from: NQ, ts: Date.now(), c: 'ble', r: 'm', alt: ['net'] }, MQ);
    const antes = QQ.pistaDe(NQ, 'ble'), mioAntes = QQ.rangoDe(NQ, 'ble');
    await new Promise((res) => setTimeout(res, 5));
    if (typeof QQ.okBle === 'function') QQ.okBle(NQ);
    const despues = QQ.pistaDe(NQ, 'ble');
    QQ.onPeer({ type: 'cq', from: NQ, ts: Date.now() + 10, c: 'ble', r: 'm', alt: ['net'] }, MQ); // un «malo» NUEVO, después del acuse, sí cuenta
    r.Q16_acuse_rapido_gana = antes === 'm' && despues === null && QQ.pistaDe(NQ, 'ble') === 'm';
    // F5 (roja): el «m» del par con mi medida buena NO cambia mi rango (decide solo mi medida); queda de pista
    r.F5_pista_m_no_decide = mioAntes === 'b' && QQ.rangoDe(NQ, 'ble') === 'b' && QQ.rangoVisible(NQ, 'ble') === 'm';
    // F5 e2 (roja): 100 «m» del par = UNA ráfaga (tope 1/60 s por par+camino); pasados 60 s, una 2.ª; la pista no cambia mi rango
    for (let i = 0; i < 100; i++) QQ.onPeer({ type: 'cq', from: NQ, ts: Date.now() + 100 + i, c: 'ble', r: 'm', alt: ['net'] }, MQ);
    const una = QQ._rafagas === 1;
    QQ._rafaga.set(NQ + '|ble', Date.now() - 61000);
    QQ.onPeer({ type: 'cq', from: NQ, ts: Date.now() + 500, c: 'ble', r: 'm', alt: ['net'] }, MQ);
    r.F5_rafaga_tope = una && QQ._rafagas === 2 && QQ.rangoDe(NQ, 'ble') === 'b';
    if (!r.F5_rafaga_tope) r.f5raf = { n: QQ._rafagas };
    clearInterval(QQ._rafTimer);
    // F5 e2 (roja revisora): 30 pares con «m» a la vez = UN solo temporizador (no 30) y ≤10 ticks extra en 10 s
    {
      const QM = new CalidadLive(bq); let ids = new Set();
      for (let i = 0; i < 30; i++) { QM.onPeer({ type: 'cq', from: NQ, ts: Date.now() + 2000 + i, c: 'ble', r: 'm', alt: [] }, MQ); QM._rafaga.set('x' + i + '|ble', 1); }
      for (let i = 0; i < 30; i++) QM._acelerar('nxp' + i, 'lan', Date.now());
      const t1 = QM._rafTimer; QM._acelerar('nxpzzz', 'lan', Date.now());
      r.F5_rafaga_global = !!t1 && QM._rafTimer === t1 && QM._rafagas >= 30 && QM._rafFin - Date.now() <= 10000 + 50;
      if (!r.F5_rafaga_global) r.f5glob = { t: !!t1, n: QM._rafagas, fin: QM._rafFin - Date.now() };
      clearInterval(QM._rafTimer);
    }
    // F5 e1 (roja revisora): yo «b» + él «m» → NO se marca malo ni intermedio sostenido (no se cambia de camino por su aviso)
    r.F5_yo_b_el_m_no_cambia = QQ.malo(NQ, 'ble', { sinPrueba: true }) === false && QQ.interSostenido(NQ, 'ble', Date.now() + 60000) === false;
    // F5 e3 (roja): MI intermedio sostenido 15 s (5 s con su pista i/m del mismo camino); la pista sola no basta
    {
      const QI = new CalidadLive(bq), T = Date.now(), pI = (k) => QI.c.anotar(NQ, 'ble', { rssi: -85, pend: -4 }, T + k);
      QI.c.anotar(NQ, 'ble', { rssi: -65, pend: 0, rtt: 200 }, T); pI(5000); pI(10000); pI(15000);
      const esI = QI.c.rango(NQ, 'ble') === 'i';
      const sinPista = [QI.interSostenido(NQ, 'ble', T + 15000 + 14000), QI.interSostenido(NQ, 'ble', T + 15000 + 15000)];
      QI.onPeer({ type: 'cq', from: NQ, ts: Date.now() + 3000, c: 'ble', r: 'i', alt: [] }, MQ);
      const conPista = [QI.interSostenido(NQ, 'ble', T + 15000 + 4000), QI.interSostenido(NQ, 'ble', T + 15000 + 5000)];
      clearInterval(QI._rafTimer);
      const QJ = new CalidadLive(bq); QJ.onPeer({ type: 'cq', from: NQ, ts: Date.now() + 4000, c: 'ble', r: 'm', alt: [] }, MQ); clearInterval(QJ._rafTimer);
      const soloPista = QJ.interSostenido(NQ, 'ble', Date.now() + 60000);
      r.F5_inter_sostenido = esI && !sinPista[0] && sinPista[1] && !conPista[0] && conPista[1] && !soloPista;
      if (!r.F5_inter_sostenido) r.f5int = { esI, sinPista, conPista, soloPista };
    }
    // F5 e3 (cableado): _caminoListo suelta el camino con mi intermedio sostenido SOLO si hay alternativa Wi-Fi/Bluetooth buena
    {
      const cl = (h, c) => bleStartup._caminoListo.call({ _rutaHechos: () => h, _caminoViejo: () => true }, NQ, c);
      const base = { lan: true, ble: true, net: false, gw: false, malo: {}, inter: { lan: true }, bueno: { ble: true } };
      r.F5_cablea_suelta = cl(base, 'lan') === false                                          // lan intermedio sostenido + ble bueno: se suelta
        && cl({ ...base, inter: {} }, 'lan') === true                                         // sin sostenido: se queda
        && cl({ ...base, inter: { lan: true, ble: true } }, 'lan') === true                   // la alternativa también intermedia: se queda
        && cl({ ...base, bueno: {} }, 'lan') === true                                         // alternativa SIN medida mía (no 'b'): no suelta (APR a0b36db)
        && cl({ lan: true, ble: false, net: true, gw: false, malo: {}, inter: { lan: true } }, 'lan') === true; // solo internet (puede ser de pago): no se suelta
    }
    // F5 e3 o1 (roja del validador): lan alterna intermedio/bueno cada 10 s durante 10 min con ble bueno → ≤4 cambios de decisión y ≤4
    // avisos «Conexión lenta»; y si la alternativa deja de servir, se vuelve al instante aunque no haya pasado la permanencia
    {
      const { viaCambioLento } = await importSrc('ui/via_calidad.js'), W = { wifi: 'Wi-Fi', bluetooth: 'Bluetooth' };
      const ctx = { _rutaHechos: null, _caminoViejo: () => true }, real = Date.now, T0 = real.call(Date);
      let cambios = 0, avisos = 0, prev = null, ult = null, vuelta = null;
      try {
        for (let k = 0; k < 60; k++) {
          const ahora = T0 + k * 10000; Date.now = () => ahora;
          const iL = k % 2 === 0; // lan intermedio sostenido en los pares, bueno en los impares
          const h = { lan: true, ble: true, net: false, gw: false, malo: {}, inter: iL ? { lan: true } : {}, bueno: { ble: true, lan: !iL } };
          ctx._rutaHechos = () => h;
          const lanListo = bleStartup._caminoListo.call(ctx, NQ, 'lan');
          if (ult !== null && lanListo !== ult) cambios++;
          const via = lanListo ? 'wifi' : 'bluetooth', q = iL ? 'i' : 'b';
          if (prev && viaCambioLento({ cid: NQ, via: prev.via, q: prev.q }, NQ, via, W)) avisos++;
          prev = { via, q }; ult = lanListo;
        }
        // la alternativa deja de servir (ble malo) con lan suelto: vuelve al instante
        const ah2 = T0 + 600000 + 1000; Date.now = () => ah2;
        vuelta = bleStartup._caminoListo.call(ctx, NQ, 'lan') === false; // todavía suelto o no: se mide abajo
        ctx._rutaHechos = () => ({ lan: true, ble: true, net: false, gw: false, malo: { ble: true }, inter: { lan: true }, bueno: {} });
        vuelta = bleStartup._caminoListo.call(ctx, NQ, 'lan') === true;
      } finally { Date.now = real; }
      r.F5_o1_oscila = cambios <= 4 && avisos <= 4 && cambios > 0 && vuelta === true;
      if (!r.F5_o1_oscila) r.f5o1 = { cambios, avisos, vuelta };
    }
    // F8 v3 (roja del validador 22:28): lan cae y vuelve cada 10 s durante 10 min con ble bueno → la vuelta pasa por puedeCambiar: ≤4 cambios
    // VOLUNTARIOS (vueltas), el camino no se cierra en las caídas (lan caído = false al instante), y si ble deja de servir lan vuelve al instante
    {
      const ctx = { _rutaHechos: null, _caminoViejo: () => true, _lanCaidoNota: bleStartup._lanCaidoNota }, real = Date.now, T0 = real.call(Date);
      let trans = 0, ult = null, vol = 0, caidaOk = true, instante = null, solo = null, sinProbar = null;
      try {
        for (let k = 0; k < 60; k++) {
          const ahora = T0 + k * 10000; Date.now = () => ahora;
          const lanArriba = k % 2 === 0; // cae en los impares, vuelve en los pares
          if (!lanArriba && k > 0) ctx._lanCaidoNota(NQ);
          ctx._rutaHechos = () => ({ lan: lanArriba, ble: true, net: false, gw: false, malo: {}, inter: {}, bueno: { ble: true } });
          const l = bleStartup._caminoListo.call(ctx, NQ, 'lan');
          if (!lanArriba && l !== false) caidaOk = false;
          if (ult !== null && l !== ult) trans++;
          ult = l;
        }
        vol = (ctx._rutaCr.get(NQ).cambios || []).filter(c => c.voluntario).length;
        // ble malo: la vuelta es inmediata aunque no haya pasado la permanencia
        const t2 = T0 + 600000 + 1000; Date.now = () => t2; ctx._lanCaidoNota(NQ);
        ctx._rutaHechos = () => ({ lan: true, ble: true, net: false, gw: false, malo: { ble: true }, inter: {}, bueno: {} });
        instante = bleStartup._caminoListo.call(ctx, NQ, 'lan') === true;
        // lan es el único camino: vuelve siempre
        ctx._lanCaidoNota(NQ); ctx._rutaHechos = () => ({ lan: true, ble: false, net: false, gw: false, malo: {}, inter: {}, bueno: {} });
        solo = bleStartup._caminoListo.call(ctx, NQ, 'lan') === true;
        // ble con clave sin probar (sinProbar) no cuenta como «otro camino listo» (E2 cond. 5): lan vuelve al instante, sin retención
        ctx._lanCaidoNota(NQ); ctx._rutaHechos = () => ({ lan: true, ble: true, net: false, gw: false, malo: {}, inter: {}, bueno: { ble: true }, sinProbar: { ble: true } });
        sinProbar = bleStartup._caminoListo.call(ctx, NQ, 'lan') === true;
      } finally { Date.now = real; }
      r.F8_v3_vuelta = vol <= 4 && vol > 0 && trans <= 8 && caidaOk && instante === true && solo === true && sinProbar === true;
      if (!r.F8_v3_vuelta) r.f8v3 = { vol, trans, caidaOk, instante, solo, sinProbar };
    }
    // F5 e2 (roja pedida): par «m» y YO SIN MEDIDA de ese enlace → mi sonda lee en ≤10 s (la 1.ª lectura cae en ~1 s)
    {
      const QS = new CalidadLive(bq);
      const sin = QS.rangoDe(NQ, 'ble');
      QS.onPeer({ type: 'cq', from: NQ, ts: Date.now() + 900, c: 'ble', r: 'm', alt: ['net'] }, MQ);
      await new Promise((res) => setTimeout(res, 1300));
      const con = QS.rangoDe(NQ, 'ble');
      clearInterval(QS._rafTimer);
      r.F5_sonda_sin_medida = (sin == null || sin === '') && con === 'b';
      if (!r.F5_sonda_sin_medida) r.f5son = { sin, con };
    }
    // F5 e4 (roja, diag 3224): yo «b» pero lo enviado por Bluetooth sigue sin ✓ pasado sinAckMs (8 s) = INTERMEDIO propio; con su «m» de pista
    // basta 5 s para dejarlo (interSostenido). Con ✓ a tiempo (2 s) sigue «b».
    {
      let sa = 2000; const be = { ...bq, _linkView: new Map([[NQ, { state: 'LISTO', rttMs: 80 }]]), _bleSinAvanceMs: () => sa };
      const QE = new CalidadLive(be); const T0 = Date.now();
      QE.tick(T0); const b1 = QE.rangoDe(NQ, 'ble');
      sa = 9000; QE.tick(T0 + 1000); const i1 = QE.rangoDe(NQ, 'ble');
      QE.onPeer({ type: 'cq', from: NQ, ts: Date.now() + 2000, c: 'ble', r: 'm', alt: [] }, MQ);
      QE.tick(T0 + 2000); const sost = [QE.interSostenido(NQ, 'ble', T0 + 1000 + 4000), QE.interSostenido(NQ, 'ble', T0 + 1000 + 5000)];
      clearInterval(QE._rafTimer);
      r.F5_acuse_asimetrico = b1 === 'b' && i1 === 'i' && !sost[0] && sost[1];
      if (!r.F5_acuse_asimetrico) r.f5ac = { b1, i1, sost };
    }
    // F5 e5 (roja): la cabecera colorea el camino con rangoVisible y avisa SOLO si el anterior iba lento (i/m) y el camino cambia
    {
      const { viaRango, viaCambioLento } = await importSrc('ui/via_calidad.js');
      const W = { wifi: 'Wi-Fi', internet: 'Internet', bluetooth: 'Bluetooth' }, cal = { rangoVisible: (n, c) => (c === 'ble' ? 'i' : c === 'lan' ? 'b' : null) };
      const ok1 = viaRango('bluetooth', NQ, cal) === 'i' && viaRango('wifi', NQ, cal) === 'b' && viaRango('internet', NQ, cal) === '' && viaRango('jump', NQ, cal) === '' && viaRango('wifi', NQ, null) === '';
      const c1 = viaCambioLento({ cid: NQ, via: 'bluetooth', q: 'i' }, NQ, 'wifi', W), c2 = viaCambioLento({ cid: NQ, via: 'bluetooth', q: 'b' }, NQ, 'wifi', W);
      const c3 = viaCambioLento({ cid: 'otro', via: 'bluetooth', q: 'm' }, NQ, 'wifi', W), c4 = viaCambioLento({ cid: NQ, via: 'bluetooth', q: 'm' }, NQ, 'none', W);
      r.F5_cabecera_aviso = ok1 && !!c1 && c1.a === 'Bluetooth' && c1.b === 'Wi-Fi' && c2 === null && c3 === null && c4 === null && viaCambioLento(null, NQ, 'wifi', W) === null;
      if (!r.F5_cabecera_aviso) r.f5cab = { ok1, c1, c2, c3, c4 };
    }
    if (!r.Q16_acuse_rapido_gana) r.q16 = { antes, despues, luego: QQ.pistaDe(NQ, 'ble') };
  }
  // Q17 (diag. automático S24 3232 06-12 13:14, Vivo «ble→net→ble→net» en 46 s): el enlace se cae (13:13:54, ble→net), vuelve a los
  // 19 s y, SIN ninguna señal medida (el RSSI se borró al caer; la 1.ª lectura solo trae el `lp`), el camino vuelve a Bluetooth
  // (13:14:17); 16 s después la primera señal es −98 dBm → MALO → otra vez internet. Tras una caída, el enlace nuevo no se usa
  // mientras haya otro camino listo hasta tener su primera señal (RSSI, o lo que mida el otro con «cq»; sin RSSI, 30 s: servidor GATT).
  {
    const NX = 'nxvvvvvvvv', MAC = '5D:93:65:C9:46:6C', MK = '5d9365c9466c';
    const lv = new Map([[NX, { state: 'LISTO', rttMs: 80 }]]);
    const bv = { localNexoId: 'nxssssssss', _linkView: lv, _macToNexoId: new Map([[MK, NX]]), lan: null, _sendMessageNative: () => Promise.resolve(),
      net: { peers: new Map([[NX, {}]]), canReach: () => true, relayUrls: () => [], _puntos: {} },
      _bleReadyFor: (nx) => (lv.has(nx) ? MAC : null) };
    const QV = new CalidadLive(bv);
    bv._resolveDeviceIdForNexoId = (nx) => (lv.has(nx) && !QV.malo(nx, 'ble') ? MAC : 'net:' + nx);
    const cam = () => QV.caminoAhora(NX); let nv = 7e6; const sec = [];
    QV.bleRssi({ deviceId: MAC, media: -88, pend10: 0 }); QV.tick(nv += 5000); sec.push(cam());          // ble (flojo pero vivo)
    lv.delete(NX); QV.tick(nv += 5000); sec.push(cam());                                                  // se cae → net
    lv.set(NX, { state: 'LISTO', rttMs: 78 }); sec.push(cam());                                           // vuelve, sin tick aún
    QV.tick(nv += 5000); sec.push(cam()); QV.tick(nv += 5000); sec.push(cam());                           // sin RSSI: sigue net
    QV.bleRssi({ deviceId: MAC, media: -98, pend10: 0 }); QV.tick(nv += 5000); sec.push(cam());           // −98: MALO, sigue net
    QV.tick(nv += 5000); sec.push(cam());
    r.Q17_sin_vaiven_tras_caida = sec.join(',') === 'ble,net,net,net,net,net,net' && QV.c.rango(NX, 'ble') === 'm';
    if (!r.Q17_sin_vaiven_tras_caida) r.q17 = { sec, rango: QV.c.rango(NX, 'ble') };
    // Contraprueba 1: cerca (señal buena) → vuelve a Bluetooth con su primera señal, sin esperar las 8 lecturas de subir
    const s2 = [];
    lv.delete(NX); QV.tick(nv += 5000); lv.set(NX, { state: 'LISTO', rttMs: 60 }); QV.tick(nv += 5000); s2.push(cam());
    QV.bleRssi({ deviceId: MAC, media: -62, pend10: 0 }); QV.tick(nv += 5000); s2.push(cam());
    // Contraprueba 2: servidor GATT (sin RSSI nunca) → a los 30 s de listo se usa con lo que haya (el `lp`)
    lv.delete(NX); QV.rssi.clear(); QV.tick(nv += 5000); lv.set(NX, { state: 'LISTO', rttMs: 60 });
    QV.tick(nv += 5000); s2.push(cam()); QV.tick(nv += 25000); s2.push(cam()); QV.tick(nv += 5000); s2.push(cam());
    // Contraprueba 3: lo que mide el otro («cq» con su rango del enlace nuevo) también termina la espera
    lv.delete(NX); QV.tick(nv += 5000); lv.set(NX, { state: 'LISTO', rttMs: 60 }); QV.tick(nv += 5000); s2.push(cam());
    QV.onPeer({ type: 'cq', from: NX, ts: Date.now(), c: 'ble', r: 'b', alt: ['net'] }, MAC); s2.push(cam());
    // Contraprueba 4: sin otro camino, el Bluetooth recién vuelto se usa al momento (la espera nunca deja sin camino)
    lv.delete(NX); QV.tick(nv += 5000); bv.net.canReach = () => false; lv.set(NX, { state: 'LISTO', rttMs: 60 });
    bv._resolveDeviceIdForNexoId = (nx) => (lv.has(nx) && (!QV.malo(nx, 'ble') || !bv.net.canReach(nx)) ? MAC : 'net:' + nx);
    s2.push(cam());
    r.Q17b_contrapruebas = s2.join(',') === 'net,ble,net,net,ble,net,ble,ble';
    if (!r.Q17b_contrapruebas) r.q17b = s2;
  }
  // Q18 (F-17b): la gracia de «recién vuelto» del Wi-Fi local. a) lecturas lentas sostenidas con la app detrás y vuelve a la vista SIN que
  // llegue el aviso de visibilidad: la primera lectura (rtt −1, el dato de antes de irse) no cuenta. b) detrás, lentas y rápidas mezcladas
  // (temporizadores frenados y una ráfaga): una gracia, no una por tanda; el Wi-Fi mudo tiene que contar.
  {
    const docAntes = global.document, NX = 'nxqqqqqqqq';
    const mesa = () => { const q = new CalidadLive({ _linkView: new Map(), _macToNexoId: new Map(), net: { peers: new Map(), canReach: () => false, _backAt: 0 }, lan: { links: new Map([[NX, {}]]), quality: () => ({ up: true, rtt: -1, idle: 13000 }) } });
      q.n = 0; q._anotar = (nx, k) => { if (k === 'lan') q.n++; }; return q; };
    let t = 5e6; const pasa = (q, ms) => { const a = q.n; q.tick(t += ms); return q.n - a; };
    global.document = { visibilityState: 'hidden' };
    const a = mesa(); pasa(a, 5000); for (let i = 0; i < 5; i++) pasa(a, 60000);
    global.document.visibilityState = 'visible'; const alVolver = pasa(a, 60000), luego = (pasa(a, 5000), pasa(a, 5000), pasa(a, 5000), pasa(a, 5000));
    r.Q18a_vuelve_sin_aviso = alVolver === 0 && luego === 1;
    global.document.visibilityState = 'hidden';
    const b = mesa(); pasa(b, 5000); let cuentan = 0; for (let i = 0; i < 5; i++) cuentan += pasa(b, 60000) + pasa(b, 1000);
    r.Q18b_detras_una_gracia = cuentan === 8;
    if (!r.Q18a_vuelve_sin_aviso || !r.Q18b_detras_una_gracia) r.q18 = { alVolver, luego, cuentan };
    global.document = docAntes;
  }
  if (!Object.keys(r).filter((k) => /^Q11/.test(k)).every((k) => r[k])) r.q11_logs = logs.filter((l) => /CALIDAD/.test(l)).slice(-12);
  console.log = orig;
  r.resultado = Object.keys(r).filter((k) => /^Q\d/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CALIDAD ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('CALIDAD ' + JSON.stringify({ prueba: 'calidad', resultado: 'FALLO', error: String(e && e.stack || e) }) + '\n'); process.exit(1); });
