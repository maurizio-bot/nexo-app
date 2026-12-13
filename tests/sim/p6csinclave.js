// P6c (diag. 3323 del S24, privado diagnosticos.json: «Sin clave pública… Pending fallo» cada 5 s para 31cb, dbfe, f0d0 y a362; kx ×35
// en la hora; y al volver a la app un falso «pendiente_viejo»). El freno P6 (_e1Wait) solo vale si _e1Of(c) da algo (clave aceptada en
// el protocolo 1); a un contacto SIN clave pública cada vuelta de reenvío pide la clave (kx) y espera 5 s → NO_KEY, que no cuenta como
// espera (_resendWaitErr) → sin pausa, y cualquier aviso de camino en esos 5 s repite la vuelta a 300 ms: bucle cada ~5 s sin tope.
//  C1 contacto sin clave con un texto ⏳ y avisos de camino cada 1 s durante 60 s → kx ≤ 4 (antes ~12)
//  C1b lo mismo con un miembro de grupo en el protocolo 2 SIN sesión (clave guardada, sin su paquete: _target y _e1Of dan null)
//  C2 nunca «!» (queda ⏳)
//  C3 al llegar su clave (hecho real: kx → _noteSenderKey) el texto sale en ≤ 1 s, sin esperar la pausa ni que nadie llame al reenvío
//  C4 el diagnóstico automático no lo cuenta como «pendiente viejo» mientras espera su clave
// Uso: node p6csinclave.js [dir_build]   (roja antes: node p6csinclave.js builds/<anterior>)
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const DUR = Number(process.env.P6C_SEG || 60) * 1000;

(async () => {
  const r = { prueba: 'p6csinclave' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const NX = 'nx1k1431cb';
  global.window = { NEXO_E1_SEND_CUTOFF: 1, crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const NX2 = 'nx9f00dbfe';
  const contactos = [{ nexoId: NX, name: 'Ivan' }, { nexoId: NX2, name: 'Grupo', publicKey: 'pk-dbfe', proto: 2 }]; // sin publicKey (31cb) · proto 2 sin sesión (dbfe)
  window.vaultLoadContacts = () => contactos;
  const msg = { msgId: 'msg_p6c', nexoId: NX, content: 'hola', text: 'hola', status: 'pending', timestamp: Date.now() - 3 * 3600e3, direction: 'out', isOwn: true };
  const store = [msg, Object.assign({}, msg, { msgId: 'msg_p6c2', nexoId: NX2 })];
  window.vaultGetPendingMessages = (nx) => Promise.resolve(store.filter((m) => m.nexoId === nx && (m.status === 'pending' || m.status === 'sending')));
  window.vaultLoadMessages = (nx) => Promise.resolve(store.filter((m) => m.nexoId === nx));
  window.vaultUpdateMessageStatus = (nx, id, st) => { const m = store.find((x) => x.msgId === id); if (m) m.status = st; return Promise.resolve(); };
  const estados = [];
  window.NEXO_updateMessageStatus = (id, st) => estados.push(st);
  const warn0 = console.warn, log0 = console.log; if (!process.env.DBG) { console.warn = () => {}; console.log = () => {}; }
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js');
  const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
  const { BLE_STATES } = await importSrc('ui/ble_helpers.js').catch(() => ({ BLE_STATES: { READY_TO_CHAT: 'READY_TO_CHAT' } }));
  const kx = [], salidos = [];
  const b = Object.assign({}, BLE_KEY_METHODS, BLE_MESSAGE_METHODS, {
    localNexoId: 'nxa0000001', getBLEContacts: () => contactos, _macToNexoId: new Map(), _nexoIdToMac: new Map(),
    _sendKx: (d) => { kx.push(String(d).replace(/^net:/, '')); }, _sendKxRouted: (d) => { kx.push(String(d)); },
    _noteWakePending: () => {}, _outboxNote: () => {}, _callRadioHold: () => false, _isMsgInFlight: () => false,
    _resolveDeviceIdForNexoId: (nx) => 'net:' + nx, _getDeviceState: () => ({ state: (BLE_STATES && BLE_STATES.READY_TO_CHAT) || 'READY_TO_CHAT' }),
    _markHiddenQuiet: () => {}, relay: null, net: null, lan: null, linkOf: () => 'internet',
  });
  const ack = new BleAckSystem(b);
  b.ackSystem = ack;
  // «sale» = ya tiene a quién cifrar (la clave falsa no sella: lo que se mide es el pedido de clave, no el cifrado)
  // su clave llega ya con sesión del protocolo 2 lista (lo que hace _target cuando la tiene)
  const tg = ack._target.bind(ack);
  ack._target = (d, dst) => (contactos[0].publicKey && String(dst || d).indexOf(NX) >= 0 ? { nx: NX, key: contactos[0].publicKey, proto: 2 } : tg(d, dst));
  const epk = ack._ensurePeerKey.bind(ack);
  ack._ensurePeerKey = (...a) => epk(...a).then((t) => { salidos.push({ at: Date.now() }); return t; });
  ack._sendWithRetryRaw = () => Promise.resolve({});
  window.bleInterface = b;
  // avisos de camino cada 1 s (enlace, relés, vuelta al frente…: en el teléfono llegan sin parar)
  const t0 = Date.now();
  const tick = setInterval(() => { [NX, NX2].forEach((nx) => { try { b._resendPendingMessages(nx); } catch (e) {} }); }, 1000);
  await sleep(DUR);
  clearInterval(tick);
  const k1 = kx.filter((x) => x === NX).length, k2 = kx.filter((x) => x === NX2).length;
  r.kx = k1; r.kx_grupo = k2; r.seg = Math.round((Date.now() - t0) / 1000);
  ok('C1_kx_con_tope', k1 <= 4, 'kx=' + k1 + ' en ' + r.seg + ' s');
  ok('C1b_miembro_proto2_sin_sesion_con_tope', k2 <= 4, 'kx=' + k2 + ' en ' + r.seg + ' s');
  ok('C2_nunca_falla', !estados.includes('failed'), estados.join(','));
  // C4: el diagnóstico automático, mientras espera su clave
  const { autoDiagScanPending } = await importSrc('ui/autodiag.js').catch(() => ({}));
  if (autoDiagScanPending) {
    window.NEXO_AUTODIAG_OLD_MS = 60000;
    const f = await autoDiagScanPending().catch((e) => ({ error: String(e) }));
    ok('C4_no_es_pendiente_viejo', !f, JSON.stringify(f));
  } else ok('C4_no_es_pendiente_viejo', false, 'sin autodiag');
  // C3: llega su clave (kx aceptado): el texto sale ya
  await sleep(12000); // sin avisos: que no quede ninguna vuelta en marcha (su sondeo de 5 s vería la clave sin el hecho)
  // por el camino real del hecho: su kx llega y se guarda su clave (_noteSenderKey); nadie llama a mano al reenvío
  const tc = Date.now(), s0 = salidos.length;
  b._noteSenderKey(NX, 'pk-ivan');
  for (let i = 0; i < 20 && salidos.length === s0; i++) await sleep(50);
  ok('C3_sale_al_llegar_la_clave', salidos.length > s0 && salidos[s0].at - tc <= 1000, 'salidos=' + (salidos.length - s0) + ' clave=' + contactos[0].publicKey);
  console.warn = warn0; console.log = log0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('P6CSINCLAVE ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('P6CSINCLAVE ' + JSON.stringify({ prueba: 'p6csinclave', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
