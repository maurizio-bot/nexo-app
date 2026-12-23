// F-78, lo que halló la lectura en frío (ble_borrado.js):
//  B1 se tocó «+» en la fila de A, A deja de verse y aparece B con señal parecida: el toque NO pasa a B (nunca se agrega a otra persona)
//  B2 A contestó quién es (no es un contacto borrado) y se va: B, nuevo y con señal parecida, no hereda su espera. Contraprueba: si A no contestó, sí
//  B3 borrar corta también el envío en curso de su chat (acuse pendiente y trozos), como «sin camino» (queda pendiente); lo de un grupo no
//  B4 la vigilancia del puente de un borrado no se pierde: al volver a agregarlo sigue armada
//  B5 abrir «Agregar» otra vez quita también la espera que se hereda
// Uso: node borradofrio.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'borradofrio' }, noop = () => {}, real = Date.now;
  global.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
  global.window = global; global.addEventListener = noop; global.removeEventListener = noop; global.dispatchEvent = noop;
  global.CustomEvent = global.CustomEvent || function CE(n) { this.type = n; };
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop } };
  const ol = console.log; console.log = noop;
  let t = real(); Date.now = () => t;
  try {
    const m = await importSrc('ui/ble_borrado.js'), { privacy } = { privacy: Object.values(await importSrc('ui/ble_privacy.js')).find((x) => x && typeof x._noteKxPeer === 'function') };
    const { BLE_JUMP_METHODS: J } = await importSrc('ui/ble_jump_send.js');
    let contactos = [{ nexoId: 'nxotro00001', publicKey: 'k' }], msgs = [];
    global.vaultLoadContacts = () => contactos; global.vaultLoadMessages = () => Promise.resolve(msgs);
    const A = 'AA:00:00:00:00:01', B = 'BB:00:00:00:00:02', NX = 'nxaaaaaaaa';
    const nuevo = () => Object.assign(Object.create(null), privacy, { _anonSeen: new Map(), _kxTokRefresh: noop, _newBarSoon: noop, _visibleUntil: t + 1e6, _macToNexoId: new Map() });
    const pregunta = (b) => { m.pasoVisto(b, A, -50); b._anonSeen.set('tA', { deviceId: A }); m.pasoIntento(b, A); m.pasoPreguntado(b, A); };
    const llegaB = (b) => { t += 4000; b._anonSeen.set('tB', { deviceId: B }); m.pasoVisto(b, B, -52); };
    let b = nuevo(); pregunta(b); b._addPending = { tok: 'tA', ts: t }; llegaB(b);
    r.B1_toque = b._addPending && b._addPending.tok;
    b = nuevo(); pregunta(b); try { b._noteKxPeer(A, { from: NX, pk: 'pkA', nm: 'A' }); } catch (e) { r.B2_err = String(e).slice(0, 80); } llegaB(b);
    r.B2_contesto_espera = m.pasoEspera(b, B);
    b = nuevo(); pregunta(b); llegaB(b); r.B2_mudo_espera = m.pasoEspera(b, B);
    // B3
    msgs = [{ msgId: 'm1', _own: true, status: 'sending' }, { msgId: 'm2', _own: true, status: 'sending' }];
    let rech = null, abort = 0, grupo = 0;
    b = nuevo(); b._pendingMessageQueue = new Map();
    b.ackSystem = { pendingAcks: new Map([['m1', { timer: null, reject: (e) => { rech = e.code; } }], ['g1', { timer: null, reject: () => { grupo++; } }]]), outgoingStreams: new Map([['m2', { abort: () => { abort++; } }]]), preparing: new Map(), _chatPrep: new Map() };
    await m.colaDeBorrado(b, NX);
    r.B3 = { rech, abort, quedan: b.ackSystem.pendingAcks.size + b.ackSystem.outgoingStreams.size, grupo };
    // B4
    let armada = 0;
    b = Object.assign(Object.create(null), J, { _borrados: new Set([NX]), ackSystem: {}, _relayedOut: new Map([['m1', { nx: NX, ts: t }]]), _bridgeWatch: () => { armada++; } });
    b._bridgeCheck('m1', NX, null, 1); r.B4_armada = armada;
    // B5
    b = nuevo(); pregunta(b); m.pasoYa(b); llegaB(b); r.B5_espera = m.pasoEspera(b, B);
    const ok = r.B1_toque !== 'tB' && r.B2_contesto_espera === false && r.B2_mudo_espera === true && rech === 'PEER_ABSENT' && abort === 1 && r.B3.quedan === 1 && grupo === 0 && r.B4_armada === 1 && r.B5_espera === false;
    r.resultado = ok ? 'OK' : 'FALLA';
  } catch (e) { r.error = String(e && e.stack || e).slice(0, 400); r.resultado = 'FALLA'; }
  Date.now = real; console.log = ol;
  console.log('BORRADOFRIO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})();
