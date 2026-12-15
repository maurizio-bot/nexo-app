// P-1 (prueba roja): la vigilancia de la custodia de un puente (_bridgeWatch, 3248) vive solo en memoria (setTimeout). La lista
// _relayedOut sí está en disco, pero al REINICIAR la app nadie vuelve a armar la vigilancia: si el puente confirmó la custodia y tiró el
// mensaje, tras reiniciar queda en ✓ para siempre aunque haya otra ruta.
//  R1  tras reiniciar (disco conservado, temporizadores perdidos) el mensaje vuelve a salir, MISMO id, por la ruta que haya.
//  R2  el destino lo recibe UNA sola vez (mismo id) y A llega a ✓✓ (su ✓✓ cierra la vigilancia: nada más sale).
//  R3  (c4) la vigilancia rearmada no se duplica: tras provocar el rearme dos veces, un único reenvío por vuelta.
//  R4  (p1) un solo dueño de la espera por id: si la reoferta de palomitas ya lo mandó (_syncResent nx|id), la vigilancia no lo repite;
//      y lo que manda la vigilancia queda en esa misma entrada (la sincronía no lo repite).
//  R5  (c5) el ✓✓ tardío cierra la vigilancia (y el destino deduplica por id: R2).
// Sin enlace directo A–C en ningún momento. Uso: node jumpreinicio.js
'use strict';
const { importSrc } = require('./srcmod');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const r = { prueba: 'jumpreinicio' };
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  const files = new Map(); // el «disco»: sobrevive al reinicio
  global.Capacitor = { Plugins: { NexoBLE: {
    saveToFile: async (o) => { files.set(o.filename, o.content); return {}; },
    loadFromFile: async (o) => (files.has(o.filename) ? { exists: true, content: files.get(o.filename) } : { exists: false }),
  } } };
  window.NEXO_BRIDGE_E2E_MS = 200;
  const warns = [];
  const w0 = console.warn; console.warn = (...a) => { warns.push(a.join(' ')); };
  const msgs = { nxdestino1: [{ msgId: 'mrei0001', content: 'hola tras reiniciar', status: 'sent', _own: true, seq: 1 }] };
  window.vaultLoadMessages = async (nx) => (msgs[nx] || []).map((m) => Object.assign({}, m));
  const { BLE_JUMP_METHODS } = await importSrc('ui/ble_jump_send.js');

  const MALO = { deviceId: 'EE:EE:EE:EE:EE:09', direct: false, via: 'nxmalo0009', hops: 2 };
  const BUENO = { deviceId: 'BB:BB:BB:BB:BB:02', direct: false, via: 'nxbueno002', hops: 3 };
  const recibido = []; // lo que le llega a C (cuenta por id: el destino deduplica)
  function nuevo(hops) { // una «app» recién arrancada: memoria vacía, mismo disco
    const s = Object.assign({}, BLE_JUMP_METHODS);
    s.envios = []; s.hecho = new Set(); s.hops = hops.slice();
    s.relay = {
      relayHop: () => s.hops[0] || null,
      routeFailed: (d, v) => { s.hops = s.hops.filter((h) => h.via !== v); },
      routeOk: noop,
    };
    const sal = (dev, txt, id) => { s.envios.push({ dev, txt, id }); if (dev === BUENO.deviceId && !recibido.includes(id)) recibido.push(id); return Promise.resolve(); };
    s.ackSystem = { sendWithRetry: sal, sendChunkedMessage: (dev, txt, o, id) => sal(dev, txt, id), isDone: (id) => s.hecho.has(id) };
    s._bleReadyFor = () => null; s._isMsgInFlight = () => false; // nunca hay enlace directo A–C
    return s;
  }
  const cuenta = () => warns.filter((l) => l.indexOf('mrei0001') >= 0 && l.indexOf('sale otra vez por') >= 0).length;

  // Antes del reinicio: B da la custodia y tira el mensaje
  const a1 = nuevo([MALO]);
  await a1._sendViaRelay('nxdestino1', 'hola tras reiniciar', 'mrei0001', 1);
  await sleep(60);
  r.R0_guardado_en_disco = /mrei0001/.test(files.get('nexo_relayed_out.json') || '');
  if (a1._brTimers) { a1._brTimers.forEach((t) => clearTimeout(t)); a1._brTimers.clear(); } // la app muere: los temporizadores no sobreviven
  // Reinicio: app nueva, mismo disco; ahora hay otra ruta (otro puente D honesto)
  const a2 = nuevo([BUENO]);
  a2._relayedOutMap(); await a2._roLoadP; // arranque: se carga lo apuntado en disco
  a2._relayedOutMap(); a2._relayedOutMap(); // c4: el punto de arranque / cambio de ruta se provoca varias veces
  await sleep(330); // > plazo (200 ms) y < segunda vuelta (+400 ms)
  r.R1_sale_otra_vez_mismo_id = a2.envios.some((e) => e.dev === BUENO.deviceId && e.id === 'mrei0001' && e.txt === 'hola tras reiniciar');
  r.R2_destino_una_vez = recibido.filter((id) => id === 'mrei0001').length === 1 && a2.envios.every((e) => e.id === 'mrei0001');
  r.R3_un_unico_reenvio_por_vuelta = cuenta() === 1;
  r.R4_vigilancia_apunta_en_syncResent = !!(a2.ackSystem._syncResent && a2.ackSystem._syncResent.get('nxdestino1|mrei0001'));
  // R4b: otra app recién arrancada donde la sincronía ACABA de reofrecerlo: la vigilancia no sale
  const a3 = nuevo([BUENO]);
  a3.ackSystem._syncResent = new Map([['nxdestino1|mrei0001', { at: Date.now(), wait: 60000 }]]);
  a3._relayedOutMap(); await a3._roLoadP;
  await sleep(330);
  r.R4_no_repite_lo_de_la_sincronia = a3.envios.length === 0;
  if (a3._brTimers) { a3._brTimers.forEach((t) => clearTimeout(t)); a3._brTimers.clear(); }
  // ✓✓: llega el acuse; se cierra la vigilancia y no sale nada más
  const n = a2.envios.length;
  a2.hecho.add('mrei0001'); a2._relayedOutDone('mrei0001'); msgs.nxdestino1[0].status = 'delivered';
  await sleep(500);
  r.R2_llega_a_doble_check_sin_mas_envios = n >= 1 && a2.envios.length === n;
  r.R5_doble_check_cierra_vigilancia = !(a2._brTimers && a2._brTimers.has('mrei0001'));
  [a1, a2].forEach((s) => { if (s._brTimers) s._brTimers.forEach((t) => clearTimeout(t)); });
  console.warn = w0;

  const ok = Object.keys(r).filter((k) => typeof r[k] === 'boolean').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('JUMPREINICIO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('JUMPREINICIO ' + JSON.stringify({ prueba: 'jumpreinicio', error: String(e && e.stack || e).slice(0, 600), resultado: 'FALLO' })); process.exit(1); });
