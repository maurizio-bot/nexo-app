// 07-12 (btcerca K4, CI a306796; revisión de la sesión «APK release delay»): lo que salió por un PUENTE Jump se reenvía DIRECTO al
// contacto en cuanto hay enlace directo con él (_resendRelayedDirect, al quedar listo). Si el enlace quedaba listo mientras el envío por
// el puente seguía en vuelo, el reenvío lo saltaba y nadie lo volvía a mirar (a306796: nunca; 0ce2ff7: un sondeo cada 4 s). Ahora, al
// terminar o fallar el envío por el puente, se mira otra vez en el acto:
//  J1  puente en vuelo cuando vuelve el directo: no se manda doble mientras va por el puente; al confirmar el puente sale directo ≤ 1 s;
//  J2  igual si el envío por el puente FALLA;
//  J3  sin enlace directo al terminar, nada directo (sigue el puente);
//  J4  dos «listo» seguidos del mismo enlace no lo repiten (marca del reenvío directo, 3 s);
//  J5  si ya tiene ✓✓ al terminar el puente, nada directo.
//  J6  (diag. S24 26-12 a 1-01: notas de voz que salieron por un puente, seis días sin llegar) por internet, una nota de voz va al buzón de archivos, como al enviarla:
//      por trozos que se confirman uno a uno solo avanzaba con las dos apps despiertas, y cada vez desde cero. No se sube otra vez en cada «listo»;
//  J7  si ese buzón no aplica, o el enlace es Bluetooth, por trozos como siempre.
// Uso: node jumpdirecto.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const r = { prueba: 'jumpdirecto' };
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop;
  const { BLE_JUMP_METHODS } = await importSrc('ui/ble_jump_send.js');
  const D = 'nxdddddddd', CDEV = 'CC:CC:CC:CC:CC:03', DDEV = 'DD:DD:DD:DD:DD:04';
  const caso = async (o) => {
    const st = { status: 'sent' }, inflight = new Set(), directos = [];
    let ready = false, fin = null;
    global.window.vaultLoadMessages = () => Promise.resolve([{ msgId: 'm1', content: 'hola', status: st.status }]);
    global.window.vaultUpdateMessageStatus = () => Promise.resolve();
    const bi = Object.assign({}, BLE_JUMP_METHODS, {
      relay: { relayHop: () => ({ via: 'nxcccccccc', deviceId: CDEV, hops: 2 }), routeOk: noop, routeFailed: noop },
      ackSystem: {
        sendWithRetry: (dev, txt, id) => {
          if (dev === CDEV) { inflight.add(id); return new Promise((res, rej) => { fin = (ok) => { inflight.delete(id); ok ? res(true) : rej(new Error('sin custodia')); }; }); }
          directos.push({ dev, id, t: Date.now() }); return Promise.resolve(true);
        },
        sendChunkedMessage: () => Promise.resolve(true),
        outgoingStreams: new Map(), pendingAcks: new Map(), // F-195: en la app son de ble_ack
      },
      _isMsgInFlight: (id) => inflight.has(id),
      _bleReadyFor: (nx) => (ready && nx === D ? DDEV : null),
    });
    bi._sendViaRelay(D, 'hola', 'm1', 1).catch(noop);
    await sleep(30);
    if (o.directo !== false) { ready = true; bi._resendRelayedDirect(D, DDEV); }
    await sleep(100);
    const durante = directos.length;
    if (o.ya) st.status = 'delivered';
    const t0 = Date.now();
    fin(o.falla ? false : true);
    await sleep(1000);
    const tras = directos.length;
    if (o.repite) { bi._resendRelayedDirect(D, DDEV); bi._resendRelayedDirect(D, DDEV); await sleep(200); }
    return { durante, tras, total: directos.length, ms: directos.length ? directos[0].t - t0 : null, dev: directos.length ? directos[0].dev : null };
  };
  const j1 = await caso({ repite: true });
  r.J1 = j1;
  r.J1_ok = j1.durante === 0 && j1.tras === 1 && j1.dev === DDEV && j1.ms !== null && j1.ms <= 1000;
  r.J4_ok = j1.total === 1;
  const j2 = await caso({ falla: true });
  r.J2 = j2;
  r.J2_ok = j2.durante === 0 && j2.tras === 1 && j2.ms !== null && j2.ms <= 1000;
  const j3 = await caso({ directo: false });
  r.J3_ok = j3.total === 0;
  const j5 = await caso({ ya: true });
  r.J5_ok = j5.total === 0;
  const voz = async (dev, hayBuzon) => {
    const buzon = [], trozos = []; global.window.vaultLoadMessages = () => Promise.resolve([{ msgId: 'a1', status: 'sent', attachmentType: 'audio', attachmentPayload: 'QUJD'.repeat(70000), attachmentMeta: { mime: 'audio/webm' } }]);
    const bi = Object.assign({}, BLE_JUMP_METHODS, { ackSystem: { sendFile: () => Promise.resolve(true), sendWithRetry: () => Promise.resolve(true), sendChunkedMessage: (d, t, m, id) => { trozos.push([d, id]); return Promise.resolve(true); }, outgoingStreams: new Map(), pendingAcks: new Map() },
      net: { canReach: () => true }, _isMsgInFlight: () => false, _bleReadyFor: () => null, _roLoaded: true, _fileToBlobMailbox: (nx, id, pl, me, on) => { if (!hayBuzon) return null; buzon.push([nx, id, me.type, me.to, on]); return Promise.resolve(true); } });
    bi._relayedOut = new Map([['a1', { nx: D, ts: Date.now() - 60000 }]]); bi._relayedOutMap = () => bi._relayedOut; bi._relayedOutSave = noop; bi._relayedOutDone = noop;
    bi._resendRelayedDirect(D, dev); await sleep(120); const ro = bi._relayedOut.get('a1'); if (ro && ro.d) ro.d -= 4000; bi._resendRelayedDirect(D, dev); await sleep(120); return { buzon, trozos: trozos.length };
  };
  const v6 = await voz('net:' + D, true); r.J6 = v6; r.J6_ok = v6.buzon.length === 1 && v6.trozos === 0 && String(v6.buzon[0]) === [D, 'a1', 'audio', D, true].join();
  const v7 = [await voz('net:' + D, false), await voz(DDEV, true)]; r.J7_ok = v7.every((x) => x.buzon.length === 0 && x.trozos >= 1);
  const fallan = ['J1_ok', 'J2_ok', 'J3_ok', 'J4_ok', 'J5_ok', 'J6_ok', 'J7_ok'].filter((k) => r[k] !== true);
  r.resultado = fallan.length ? 'FALLO' : 'OK';
  if (fallan.length) r.fallan = fallan;
  console.log('JUMPDIRECTO ' + JSON.stringify(r));
  process.exit(fallan.length ? 1 : 0);
})().catch((e) => { console.log('JUMPDIRECTO ' + JSON.stringify({ prueba: 'jumpdirecto', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
