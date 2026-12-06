// 3209 (diagnóstico del Motorola nx0g6ef54e, 02-12 16:02, build 3205): 41 pendientes de ~240 KB para un contacto salían UNO POR UNO por
// un puente Bluetooth que no confirmaba (2 ventanas sin ACK, ~8 s, «lo suelto y va por otro camino» → «Contacto no disponible» → el
// siguiente) aunque el contacto ya estaba EN LÍNEA por internet; y los textos nuevos a otros contactos esperaban > 3 min «mientras otro
// envío avanza por la radio» (ese «avance» era cada flujo recién arrancado de la cola, sin un solo ACK). Arreglos:
//  (1) _otherProgressing cuenta solo ACKs de verdad (_ackAt) y en el MISMO camino (Bluetooth / Wi-Fi local / internet).
//  (2) en la vuelta de pendientes, antes de cada mensaje por un puente: si ya hay camino directo se rehace la vuelta por él.
//  (3) un texto troceado no vuelve a salir por un puente que no confirmó hace poco: espera ⏳ (lo corto sigue con su custodia).
//  (4) (auditoría 06-12, hallazgo 4) un Bluetooth que soltó un mensaje: el nativo dice si sigue VIVO (lo del otro llega: contrapresión) o
//      no. Vivo → la 1.ª soltada no lo marca muerto ni mueve nada (sea o no el puente); muerto → se marca y lo que iba sigue por internet,
//      AUNQUE sea el vecino-puente (antes una excepción por identidad lo eximía siempre); vivo pero 2.ª soltada seguida → muerto (a medias).
// Uso: node puentecola.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'puentecola' };
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  global.CustomEvent = global.CustomEvent || function (t, o) { this.type = t; this.detail = o && o.detail; };
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible' };
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const logs = [];
  const oLog = console.log, oWarn = console.warn;
  console.log = (...a) => logs.push(a.join(' ')); console.warn = (...a) => logs.push(a.join(' '));

  // (1) _otherProgressing
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const ack = Object.create(BleAckSystem.prototype);
  ack.outgoingStreams = new Map();
  const now = Date.now();
  ack.outgoingStreams.set('recien', { deviceId: 'AA:BB:CC:DD:EE:01', lastAckAt: now, startTime: now }); // recién arrancado, sin ACK
  r.arrancado_no_cuenta = ack._otherProgressing('texto', 'AA:BB:CC:DD:EE:02') === false;
  ack.outgoingStreams.set('pornet', { deviceId: 'net:nxb0000001', lastAckAt: now, _ackAt: now });
  r.otro_camino_no_cuenta = ack._otherProgressing('texto', 'AA:BB:CC:DD:EE:02') === false;
  ack.outgoingStreams.set('porbt', { deviceId: 'AA:BB:CC:DD:EE:03', lastAckAt: now, _ackAt: now });
  r.mismo_camino_cuenta = ack._otherProgressing('texto', 'AA:BB:CC:DD:EE:02') === true;

  // (2) y (3) la vuelta de pendientes por un puente
  const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
  const DST = 'nxdddddddd', VIA = 'nxpppppppp', PUENTE = 'AA:00:00:00:00:09';
  const largo = (i) => 'x'.repeat(2000) + i;
  const caso = async (opts) => {
    const pend = [];
    for (let i = 0; i < 5; i++) pend.push({ msgId: 'msg_l' + i, _own: true, status: 'pending', content: largo(i) });
    if (opts.corto) pend.push({ msgId: 'msg_corto', _own: true, status: 'pending', content: 'hola' });
    const estados = {}, envios = [];
    let netUp = false, stalled = false;
    window.vaultGetPendingMessages = () => Promise.resolve(pend.filter((m) => !(estados[m.msgId] === 'sent')));
    window.vaultUpdateMessageStatus = (nx, id, s) => { estados[id] = s; return Promise.resolve(); };
    window.vaultBigSendBlockedIds = () => Promise.resolve(new Set());
    const bi = Object.assign(Object.create(null), BLE_MESSAGE_METHODS, {
      localNexoId: 'nxcccccccc',
      _callRadioHold: () => false, _isMsgInFlight: () => false, _markHiddenQuiet: noop, _noteRelayedOut: noop, _noteWakePending: noop,
      _resolveDeviceIdForNexoId: () => (netUp ? 'net:' + DST : null),
      _getDeviceState: (d) => ({ state: String(d).indexOf('net:') === 0 && netUp ? 'ready_to_chat' : 'disconnected' }),
      relay: { relayHop: () => ({ deviceId: PUENTE, via: VIA, hops: 2 }), isBridgeStalled: () => stalled, discover: noop },
      net: { canReach: () => netUp, mailboxOk: () => netUp, mailboxFilesOk: () => false, gwOnly: () => false, viaBridge: () => false },
      lan: { canReach: () => false },
      ackSystem: {
        flushReceipts: noop, isDone: () => false, resumeOutgoingTransfers: noop,
        sendChunkedMessage: (dev, txt, meta, mid) => {
          envios.push({ dev, mid });
          if (dev === PUENTE) { // el puente no confirma: a los «8 s» lo suelta, lo marca y (como el CI real) el internet aparece
            if (opts.netTrasPrimero) netUp = true;
            stalled = true;
            return Promise.reject(Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' }));
          }
          return Promise.resolve();
        },
        sendWithRetry: (dev, txt, mid) => { envios.push({ dev, mid }); return Promise.resolve(); },
      },
    });
    bi._resendPendingMessages(DST);
    await sleep(opts.esperar || 1500);
    return { envios, estados };
  };

  // (2) EL CASO: el primero se suelta por el puente y el contacto ya está en línea por internet → el resto sale por internet
  const a = await caso({ netTrasPrimero: true });
  r.c2_por_puente = a.envios.filter((e) => e.dev === PUENTE).length;
  r.c2_por_internet = a.envios.filter((e) => String(e.dev).indexOf('net:') === 0).length;
  r.c2_ok = r.c2_por_puente === 1 && r.c2_por_internet === 5;

  // (3) sin otro camino: tras soltarse el puente, los demás textos largos NO se prueban uno por uno por él; el corto sí sigue (custodia)
  const b = await caso({ corto: true });
  r.c3_largos_por_puente = b.envios.filter((e) => e.dev === PUENTE && e.mid !== 'msg_corto').length;
  r.c3_corto_sale = b.envios.some((e) => e.mid === 'msg_corto');
  r.c3_esperan = ['msg_l1', 'msg_l2', 'msg_l3', 'msg_l4'].every((id) => b.estados[id] === 'pending');
  r.c3_ok = r.c3_largos_por_puente === 1 && r.c3_corto_sale && r.c3_esperan;

  // (4) 03-12 (Roberto 09:03, 3211): Bluetooth DIRECTO que el nativo suelta tras el primero (_bleCongested): los demás largos esperan
  {
    const BT = 'AA:00:00:00:00:0b', pend = [], estados = {}, envios = [];
    let muerto = false;
    for (let i = 0; i < 5; i++) pend.push({ msgId: 'msg_d' + i, _own: true, status: 'pending', content: largo(i) });
    pend.push({ msgId: 'msg_dcorto', _own: true, status: 'pending', content: 'hola' });
    window.vaultGetPendingMessages = () => Promise.resolve(pend.filter((m) => !(estados[m.msgId] === 'sent')));
    window.vaultUpdateMessageStatus = (nx, id, s) => { estados[id] = s; return Promise.resolve(); };
    const bi = Object.assign(Object.create(null), BLE_MESSAGE_METHODS, {
      localNexoId: 'nxcccccccc',
      _callRadioHold: () => false, _isMsgInFlight: () => false, _markHiddenQuiet: noop, _noteRelayedOut: noop, _noteWakePending: noop,
      _resolveDeviceIdForNexoId: () => BT, _getDeviceState: () => ({ state: 'ready_to_chat' }), _bleCongested: (d) => muerto && d === BT,
      relay: { relayHop: () => null, isBridgeStalled: () => false, discover: noop },
      net: { canReach: () => false, mailboxOk: () => false, mailboxFilesOk: () => false, gwOnly: () => false, viaBridge: () => false },
      lan: { canReach: () => false },
      ackSystem: {
        flushReceipts: noop, isDone: () => false, resumeOutgoingTransfers: noop,
        sendChunkedMessage: (dev, txt, meta, mid) => { envios.push({ dev, mid }); muerto = true; return Promise.reject(Object.assign(new Error('Contacto no disponible: queda pendiente'), { code: 'PEER_ABSENT' })); },
        sendWithRetry: (dev, txt, mid) => { envios.push({ dev, mid }); return Promise.resolve(); },
      },
    });
    bi._resendPendingMessages('nxeeeeeeee');
    await sleep(1500);
    r.c4_largos_por_bt = envios.filter((e) => e.mid !== 'msg_dcorto').length;
    r.c4_ok = r.c4_largos_por_bt === 1 && envios.some((e) => e.mid === 'msg_dcorto') && ['msg_d1', 'msg_d2', 'msg_d3', 'msg_d4'].every((id) => estados[id] === 'pending');
  }

  // (4)
  {
    const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
    const { bleStartup } = await importSrc('ui/ble_startup.js');
    const MAC = 'aabbccddee01', NX = 'nxffffffff';
    const mk = (bridge) => {
      const rel = [];
      const bi = Object.assign({}, bleStartup, BLE_LINK_METHODS, {
        _deviceStates: new Map([[MAC, { state: 'ready_to_chat' }]]), _macToNexoId: new Map([[MAC, NX]]), _nexoIdToMac: new Map(), _mtuByDevice: new Map(),
        _bleDeadUntil: new Map(), connectedDevices: new Map(), foundDevices: new Map(), _macOfOther: () => false, calidad: null, lan: null,
        net: { canReach: () => true, gw: { isBridge: () => bridge } }, _resendPendingMessages: () => {},
        ackSystem: { relink: (from, next) => rel.push({ from, next }) },
      });
      return { bi, rel };
    };
    const a = mk(false); a.bi._markBleDead(MAC, { alive: true, rxAgoMs: 300 });
    r.d1_vivo_no_muerto = !a.bi._bleCongested(MAC) && a.rel.length === 0 && a.bi._bleReadyFor(NX) === MAC;
    a.bi._markBleDead(MAC, { alive: true, rxAgoMs: 300 });
    r.d2_vivo_2a_seguida_muerto = a.bi._bleCongested(MAC) && a.rel.some((x) => x.next === 'net:' + NX);
    const b = mk(true); b.bi._markBleDead(MAC);
    r.d3_puente_muerto_si_se_marca = b.bi._bleCongested(MAC) && b.rel.some((x) => x.next === 'net:' + NX);
    const c = mk(true); c.bi._markBleDead(MAC, { alive: true, rxAgoMs: 100 });
    r.d4_puente_vivo_no_muerto = !c.bi._bleCongested(MAC) && c.rel.length === 0;
    r.d_ok = r.d1_vivo_no_muerto && r.d2_vivo_2a_seguida_muerto && r.d3_puente_muerto_si_se_marca && r.d4_puente_vivo_no_muerto;
  }

  console.log = oLog; console.warn = oWarn;
  const ok = r.arrancado_no_cuenta && r.otro_camino_no_cuenta && r.mismo_camino_cuenta && r.c2_ok && r.c3_ok && r.c4_ok && r.d_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  if (!ok) console.log(logs.filter((l) => /JUMP|BLEInterface/.test(l)).slice(-30).join('\n'));
  console.log('PUENTECOLA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PUENTECOLA ' + JSON.stringify({ prueba: 'puentecola', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
