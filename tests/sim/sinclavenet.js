// «Sin clave pública» con el contacto EN LÍNEA por internet (diseño docs/diseños/sinclave_net.md 8303f74, APROBADO e0d692b + CONFIRMADO
// ebdf267; diag. nx1n36c283 build 3363 y 3380 07:36 UTC: …5928 «internet en línea, oído hace 47 s» y 4 pendientes 207 min con «Sin clave
// de cifrado del contacto» cada 5 s; igual …c8e2, …5117, …a362, …f0d0). Etapa 1 (lado de la app; el `b2` servido por el nativo es la etapa 2):
//  N1 (paso 2, toque): pendiente a un contacto del protocolo 2 sin paquete → NO_KEY tras pedir su clave → entra al toque por pendientes
//     (hoy la rama P6c no llama a _noteWakePending: su app dormida nunca despierta a contestar)
//  N2 (paso 3, hecho): durante la espera del pedido (P6c), llega el saludo de su APP por internet → se le pide la clave YA (kx forzado), una
//     vez por aparición; el saludo de su parte nativa (r) no cuenta; su clave llega después → lo pendiente sale (la espera sigue «armada»)
//  N3 (paso 3, protocolo 1): contacto esperando su paquete del 2 (P6) con el tope de 6 h ya gastado → su app aparece → se le pide ya
//  N4 (cond. 5 del validador): contacto del protocolo 2 sin paquete (p. ej. ratchetInit borró el suyo sin certificado) → al aparecer (en
//     línea por internet) se le pide la clave y entra al toque, UNA vez por contacto y arranque, aunque no haya nada pendiente
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'sinclavenet' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const disk = {};
  const plug = { loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return { success: true }; } };
  global.window = { NEXO_E1_SEND_CUTOFF: 1, crypto: globalThis.crypto, Capacitor: { Plugins: { NexoBLE: plug } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const warn0 = console.warn, log0 = console.log; if (!process.env.DBG) { console.warn = () => {}; console.log = () => {}; }
  const Rc = await importSrc('vault/e2e_crypto.js'), Rm = await importSrc('vault/e2e_ratchet.js');
  await Rc.initE2E().catch(() => null); await Rm.ratchetInit().catch(() => null);
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js');
  const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
  const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
  const { NetLink } = await importSrc('net/net_link.js');
  const P1 = 'nx0000c8e2', N4 = 'nx00005117';
  const PK = 'BNy' + 'A'.repeat(84); // clave guardada (formato de clave pública; sin su paquete del 2 no se puede cifrar)
  const contactos = [
    { nexoId: 'nx00005928', name: 'Ivan', publicKey: PK, proto: 2 },
    { nexoId: P1, name: 'Ana', publicKey: PK.replace('A', 'B'), proto: 1 },
    { nexoId: N4, name: 'Leo', publicKey: PK.replace('A', 'C'), proto: 2 },
  ];
  const NX = 'nx00005928';
  window.vaultLoadContacts = () => contactos;
  const store = [{ msgId: 'msg1797221354289uul48b02r', nexoId: NX, content: 'hola', text: 'hola', status: 'pending', timestamp: Date.now() - 207 * 60e3, direction: 'out', isOwn: true }];
  window.vaultGetPendingMessages = (nx) => Promise.resolve(store.filter((m) => m.nexoId === nx && (m.status === 'pending' || m.status === 'sending')));
  window.vaultLoadMessages = (nx) => Promise.resolve(store.filter((m) => m.nexoId === nx));
  window.vaultUpdateMessageStatus = (nx, id, st) => { const m = store.find((x) => x.msgId === id); if (m) m.status = st; return Promise.resolve(); };
  window.NEXO_updateMessageStatus = () => {};
  const kx = [], toques = [], reenvios = [];
  const b = Object.assign({}, BLE_KEY_METHODS, BLE_MESSAGE_METHODS, BLE_LINK_METHODS, {
    localNexoId: 'nxa0000001', getBLEContacts: () => contactos, _macToNexoId: new Map(), _nexoIdToMac: new Map(), _deviceStates: new Map(), _lostPeers: new Set(),
    _noteWakePending: (nx) => { toques.push(nx); }, _outboxNote: () => {}, _callRadioHold: () => false, _isMsgInFlight: () => false,
    _resolveDeviceIdForNexoId: (nx) => 'net:' + nx, _getDeviceState: () => ({ state: 'READY_TO_CHAT' }), _processPendingMessages: () => {},
    _markHiddenQuiet: () => {}, relay: null, lan: null, linkOf: () => 'internet',
  });
  b._sendKx = (d, rq, force) => { kx.push({ nx: String(d).replace(/^net:/, ''), rq: !!rq, force: !!force, at: Date.now() }); };
  const rs0 = b._resendPendingMessages.bind(b);
  b._resendPendingMessages = (nx) => { reenvios.push(nx); try { return rs0(nx); } catch (e) { return undefined; } };
  const ack = new BleAckSystem(b);
  b.ackSystem = ack;
  ack._sendWithRetryRaw = () => Promise.resolve({});
  const net = new NetLink(b);
  b.net = net;
  window.bleInterface = b;
  const cuenta = (nx, desde) => kx.filter((k) => k.nx === nx && k.at >= (desde || 0)).length;

  // N1: el pedido de clave sin respuesta (5 s) → toque
  const e1 = await ack._ensurePeerKey('net:' + NX, null, NX).then(() => null, (e) => e);
  ok('N1_no_key', !!e1 && e1.code === 'NO_KEY', e1 && e1.message);
  ok('N1_toque', toques.includes(NX), 'toques=' + toques.join(','));
  ok('N1_espera_armada', !!(b._kxWaitOf && b._kxWaitOf(NX)), 'sin _kxWait');

  // N2: saludo de su parte nativa (r) → nada; saludo de su APP → kx forzado ya; otro saludo de su app al momento → no repite
  const t2 = Date.now();
  net._deliver(NX, { h: 1, r: 1, t: Date.now() });
  await sleep(20);
  ok('N2_nativo_no_cuenta', cuenta(NX, t2) === 0, 'kx=' + cuenta(NX, t2));
  net._deliver(NX, { h: 1, t: Date.now() });
  await sleep(20);
  const k2 = kx.filter((k) => k.nx === NX && k.at >= t2);
  ok('N2_app_aparece_pide_ya', k2.length === 1 && k2[0].rq && k2[0].force, JSON.stringify(k2));
  net._deliver(NX, { h: 1, t: Date.now() + 1 });
  await sleep(20);
  ok('N2_una_vez_por_aparicion', cuenta(NX, t2) === 1, 'kx=' + cuenta(NX, t2));
  ok('N2_sin_espera_vigente', !(b._kxWaitOf && b._kxWaitOf(NX)), 'la espera P6c sigue frenando el reenvío');
  // su clave/paquete llega (hecho): lo pendiente sale ya
  const r0 = reenvios.length;
  b._kxGot(NX);
  await sleep(20);
  ok('N2_llega_su_clave_sale', reenvios.slice(r0).includes(NX), 'reenvíos=' + reenvios.slice(r0).join(','));

  // N3: protocolo 1 esperando su paquete del 2, con el tope de 6 h gastado → su app aparece → se le pide ya
  b._p2At = new Map([[P1, Date.now()]]);
  b._e1Note(P1);
  const t3 = Date.now();
  net._deliver(P1, { h: 1, t: Date.now() });
  await sleep(20);
  ok('N3_proto1_app_aparece_pide_ya', cuenta(P1, t3) === 1, 'kx=' + cuenta(P1, t3));

  // N4: protocolo 2 sin paquete, sin pendientes: al aparecer en línea por internet se le pide su clave + toque, una vez por arranque
  const t4 = Date.now(), q4 = toques.filter((x) => x === N4).length;
  b._netUp(N4);
  await sleep(50);
  ok('N4_pide_al_aparecer', cuenta(N4, t4) === 1, 'kx=' + cuenta(N4, t4));
  ok('N4_toque', toques.filter((x) => x === N4).length > q4, 'toques=' + toques.join(','));
  b._lostPeers.add(N4); b._netUp(N4);
  await sleep(50);
  ok('N4_una_vez_por_arranque', cuenta(N4, t4) === 1, 'kx=' + cuenta(N4, t4));

  console.warn = warn0; console.log = log0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SINCLAVENET ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('SINCLAVENET ' + JSON.stringify({ prueba: 'sinclavenet', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
