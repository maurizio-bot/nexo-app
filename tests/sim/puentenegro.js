// Prueba destructiva 3248 (F2-V1, grave): un puente Jump que da la custodia («lo guardo yo») y luego tira el mensaje. El emisor lo dejaba en
// ✓ para siempre sin internet: la custodia resolvía el envío, la vuelta de pendientes ya no manda los ✓ y la red de seguridad exige
// internet; el rescate de lo que salió por un puente solo era DIRECTO (al volver a ver al contacto), nunca por otra ruta.
//  N1  sin ✓✓ del destino en su plazo tras la custodia: la ruta por ese puente queda castigada y el mensaje sale otra vez por OTRA ruta
//      (mismo id: el destino lo cuenta una vez); el ✓ que ya se ve no cambia.
//  N2  sin ninguna ruta en ese momento: se vuelve a mirar más tarde (plazo creciente), no se olvida.
//  N3  contraprueba: con su ✓✓ a tiempo no se castiga ni se reenvía nada.
// Base (NEXOCHAT 85d1eff): N1 y N2 en rojo.
// Uso: node puentenegro.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const r = { prueba: 'puentenegro' };
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  const files = new Map();
  global.Capacitor = { Plugins: { NexoBLE: {
    saveToFile: async (o) => { files.set(o.filename, o.content); return {}; },
    loadFromFile: async (o) => (files.has(o.filename) ? { exists: true, content: files.get(o.filename) } : { exists: false }),
  } } };
  window.NEXO_BRIDGE_E2E_MS = 60; // el plazo del ✓✓ tras la custodia, corto para la prueba
  const msgs = { nxdestino1: [] };
  window.vaultLoadMessages = async (nx) => (msgs[nx] || []).map((m) => Object.assign({}, m));
  const { BLE_JUMP_METHODS } = await importSrc('ui/ble_jump_send.js');

  const MALO = { deviceId: 'EE:EE:EE:EE:EE:09', direct: false, via: 'nxmalo0009', hops: 2 };
  const BUENO = { deviceId: 'BB:BB:BB:BB:BB:02', direct: false, via: 'nxbueno002', hops: 3 };
  function nuevo() {
    const s = Object.assign({}, BLE_JUMP_METHODS);
    s.envios = []; s.castigos = []; s.oks = []; s.hecho = new Set(); s.hops = [MALO];
    s.relay = {
      relayHop: () => s.hops[0] || null,
      routeFailed: (d, v) => { s.castigos.push(d + '|' + v); s.hops = s.hops.filter((h) => h.via !== v); },
      routeOk: (d, v) => s.oks.push(d + '|' + v),
    };
    s.ackSystem = {
      sendWithRetry: (dev, txt, id) => { s.envios.push({ dev, txt, id }); return Promise.resolve(); }, // custodia del puente
      sendChunkedMessage: (dev, txt, o, id) => { s.envios.push({ dev, txt, id }); return Promise.resolve(); },
      isDone: (id) => s.hecho.has(id),
    };
    s._bleReadyFor = () => null; s._isMsgInFlight = () => false;
    return s;
  }
  // N1
  msgs.nxdestino1 = [{ msgId: 'mneg0001', content: 'hola por el puente', status: 'sent', _own: true, seq: 1 }];
  const a = nuevo();
  await a._sendViaRelay('nxdestino1', 'hola por el puente', 'mneg0001', 1);
  a.hops.push(BUENO); // aparece otra ruta (otro puente)
  await sleep(400);
  r.N1_castiga_puente = a.castigos.indexOf('nxdestino1|nxmalo0009') >= 0;
  r.N1_sale_por_otra = a.envios.some((e) => e.dev === BUENO.deviceId && e.id === 'mneg0001' && e.txt === 'hola por el puente');
  // N2: sin ninguna ruta; aparece más tarde
  msgs.nxdestino1 = [{ msgId: 'mneg0002', content: 'sin ruta', status: 'sent', _own: true, seq: 2 }];
  const b = nuevo();
  await b._sendViaRelay('nxdestino1', 'sin ruta', 'mneg0002', 2);
  await sleep(150); // vence el plazo: castigo y sin ruta
  const antes = b.envios.length;
  b.hops.push(BUENO);
  await sleep(800);
  r.N2_sin_ruta_espera = antes === 1;
  r.N2_sale_luego = b.envios.some((e) => e.dev === BUENO.deviceId && e.id === 'mneg0002');
  // N3: con su ✓✓ a tiempo
  msgs.nxdestino1 = [{ msgId: 'mneg0003', content: 'llega', status: 'sent', _own: true, seq: 3 }];
  const c = nuevo(); c.hops.push(BUENO);
  await c._sendViaRelay('nxdestino1', 'llega', 'mneg0003', 3);
  c.hecho.add('mneg0003'); if (typeof c._relayedOutDone === 'function') c._relayedOutDone('mneg0003');
  await sleep(400);
  r.N3_sin_castigo = c.castigos.length === 0 && c.envios.length === 1;
  [a, b, c].forEach((s) => { if (s._brTimers) s._brTimers.forEach((t) => clearTimeout(t)); });

  const ok = Object.keys(r).filter((k) => typeof r[k] === 'boolean').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PUENTENEGRO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PUENTENEGRO ' + JSON.stringify({ prueba: 'puentenegro', error: String(e && e.stack || e).slice(0, 600), resultado: 'FALLO' })); process.exit(1); });
