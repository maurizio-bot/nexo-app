// Auditoría 06-12, hallazgo 8: con la app oculta los saludos de los contactos los contesta la parte nativa (NetBg, 3234) y NO pasan a la app,
// así que al volver su «en línea» se calculaba con la última recepción de ANTES de ocultarse (todos «fuera de internet» un momento; el margen
// BACK_GRACE_MS lo tapaba). Ahora NetBg anota cuándo oyó a cada contacto y netBgDrain lo devuelve (rx: nx → ms); la app lo usa como su última
// recepción.
//  R1 lo oído por el nativo hace 20 s cuenta: lastRx = ese instante (rojo antes: se ignoraba).
//  R2 no cuenta: un no contacto (sin pareja), algo del futuro, algo de antes de UP_MS, ni algo más viejo que lo que la app ya tenía.
//  R3 con eso, el contacto queda «en línea» por la regla de siempre (now - lastRx < UP_MS) sin el margen de vuelta.
// Uso: node netbgrx.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'netbgrx' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const now = Date.now();
  const A = 'nxa0000001', B = 'nxb0000002', C = 'nxc0000003', D = 'nxd0000004', E = 'nxe0000005', F = 'nxf0000006';
  const rx = { [B]: now - 20000, [C]: now + 3600000, [D]: now - 400000, nxz9999999: now - 1000, [E]: now - 90000, [F]: now - 30000 };
  global.window = { NEXO_NET_RELAYS: [], NEXO_SPARE_RELAYS: [], NEXO_NO_JOIN: true,
    Capacitor: { Plugins: { NexoBLE: { netBgDrain: async () => ({ events: [], gaps: {}, cool: {}, rx }) } } } };
  const { NetLink } = await importSrc('net/net_link.js');
  const net = new NetLink({ localNexoId: A, getBLEContacts: () => [], _onNetPayload: () => {} });
  net._saveState = () => {}; net.tick = async () => {};
  [B, C, D, E, F].forEach((id) => net.pairs.set(id, { pub: 'PK-' + id }));
  net._peer(E).lastRx = now - 10000; // la app ya lo oyó después
  await net._drainBg();
  const lr = (nx) => (net.peers.get(nx) || {}).lastRx || 0;
  ok('R1_lo_oido_por_el_nativo_cuenta', lr(B) === now - 20000, 'lastRx=' + (lr(B) ? now - lr(B) + ' ms' : 'nada'));
  ok('R2_futuro_no', lr(C) === 0, String(lr(C)));
  ok('R2_viejo_no', lr(D) === 0, String(lr(D)));
  ok('R2_no_contacto_no', !net.peers.has('nxz9999999'));
  ok('R2_mas_viejo_que_lo_de_la_app_no', lr(E) === now - 10000, String(now - lr(E)));
  ok('R3_en_linea_por_la_regla_de_siempre', now - lr(F) < 150000 && lr(F) > 0);
  r.fallos = fallos;
  // R4 (F-65, lectura en frío): el nativo borra TODO lo que entrega; lo que pasaba de 600 se tiraba aquí aunque ya tuviera su ✓✓
  let procesados = 0; net._onEvent = async () => { procesados++; };
  global.window.Capacitor.Plugins.NexoBLE.netBgDrain = async () => ({ events: Array.from({ length: 900 }, (_, i) => JSON.stringify({ id: 'ev' + i })), gaps: {}, cool: {}, rx: {} });
  await net._drainBg();
  ok('R4_todo_lo_recogido_entra', procesados === 900, String(procesados));
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('NETBGRX ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('NETBGRX ' + JSON.stringify({ prueba: 'netbgrx', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
