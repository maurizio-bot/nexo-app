// P8·S13 (P-4, 15-12) — PRUEBA DE UNIDAD «roja antes»: un 'rp' solo vale como respuesta a un 'rq' PENDIENTE (mío o reenviado: también intermedios),
// para ese mismo destino y de un vecino al que se le preguntó, una vez por vecino; si no, NO guarda ruta. Antes: _handleRp guardaba la ruta y
// la alternativa ANTES de mirar si había búsqueda (un vecino enlazado inventaba rp con cualquier id/dst y se llevaba la ruta de menos saltos).
// Uso: node rprq_unit.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) { /* */ } }
(async () => {
  const M = await importSrc('ui/ble_relay.js');
  const fallos = [], chk = (c, m) => { if (!c) fallos.push(m); };
  const ME = 'nxmeme0001', B = 'nxvecinob1', C = 'nxvecinoc1', D = 'nxdestino1', E = 'nxdestino2';
  const MB = 'AA:00:00:00:00:0B', MC = 'AA:00:00:00:00:0C';
  const st = new Map([[MB, { state: 'ready_to_chat' }], [MC, { state: 'ready_to_chat' }]]);
  const ble = { _deviceStates: st, _macToNexoId: new Map([['aa000000000b', B], ['aa000000000c', C]]), _sendMessageNative: () => Promise.resolve(), _linkIdFail: new Map() };
  const rel = M.createRelay(ble);
  rel.me = () => ME;
  const rp = (id, from, dst, hops, mac) => rel._handleRp({ type: 'rp', id, from, dst, hops: hops === undefined ? 0 : hops }, mac);
  // 1) sin búsqueda pendiente: no guarda ruta ni alternativa (antes sí)
  rp('qinventado', B, D, 0, MB);
  chk(!rel.routes.has(D), 'rp sin rq pendiente NO guarda ruta');
  // 2) búsqueda propia hacia D preguntada a B: rp legítimo de B sí; con dst distinto no; de C (no consultado) no
  rel.discoveries.set('q1', { dst: D, ts: Date.now(), sent: new Set([B]), ttl: 4, path: [] });
  rp('q1', C, D, 0, MC);
  chk(!rel.routes.has(D), 'rp de un vecino al que NO se preguntó no guarda ruta');
  rp('q1', B, E, 0, MB);
  chk(!rel.routes.has(E) && !rel.routes.has(D), 'rp con dst distinto al buscado no guarda ruta');
  rp('q1', B, D, 0, MB);
  chk(rel.routes.has(D) && rel.routes.get(D).via === B && rel.routes.get(D).hops === 1, 'rp legítimo sigue guardando la ruta');
  // 3) repetido del mismo vecino: no cambia la ruta (ni baja los saltos)
  rp('q1', B, D, 0, MB); rel.routes.set(D, { via: B, hops: 5, ts: Date.now() });
  rp('q1', B, D, 0, MB);
  chk(rel.routes.get(D).hops === 5, 'rp repetido del mismo vecino no cambia la ruta');
  // 4) el segundo vecino consultado, tras contestar el primero, sigue sirviendo de alternativa (no se cierra ningún camino)
  rel.discoveries.set('q2', { dst: E, ts: Date.now(), sent: new Set([B, C]), ttl: 4, path: [] });
  rp('q2', B, E, 1, MB); rp('q2', C, E, 0, MC);
  chk(rel.routes.has(E), 'rp válido guarda ruta');
  chk(rel.rpSeen.has('q2') && rel.rpSeen.get('q2').got.has(C), 'el segundo vecino consultado también cuenta (alternativa)');
  // 5) intermedio (d1): reenvió el rq de otro (rqFrom + discoveries): un rp inventado de un vecino no consultado no se reenvía; el válido sí
  const enviados = [];
  rel._sendRp = (id, d, hops, dev) => enviados.push([id, d, hops, dev]);
  rel.rqFrom.set('q3', { deviceId: 'dev-origen', ts: Date.now() });
  rel.discoveries.set('q3', { dst: D, ts: Date.now(), sent: new Set([B]), ttl: 3, path: [] });
  rp('q3', C, D, 0, MC);
  chk(enviados.length === 0, 'd1: el intermedio NO reenvía un rp de un vecino al que no preguntó');
  rp('q3', B, D, 0, MB);
  chk(enviados.length === 1 && enviados[0][3] === 'dev-origen', 'd1: el intermedio sí reenvía el rp válido hacia quien preguntó');
  // 6) rt: un anuncio que nombra MI id, o trae h=0 (nadie está a 0 saltos de su vecino), no mete ruta (el código ya lo rechaza: _handleRouteAd)
  const rel2 = M.createRelay(ble); rel2.me = () => ME;
  rel2._handleRouteAd({ type: 'rt', from: B, r: { [ME]: 0, nxcero0001: 0, nxdosalto1: 1 }, d: [] }, MB);
  chk(!rel2.routes.has(ME), 'rt con mi propio id no mete ruta');
  chk(!rel2.routes.has('nxcero0001'), 'rt con h=0 no mete ruta');
  chk(rel2.routes.has('nxdosalto1') && rel2.routes.get('nxdosalto1').hops === 2, 'rt legítimo (h=1 → 2 saltos) sigue valiendo');
  // 7) P-4 d3 (A20, 16-12): un rp NO pisa la ruta «a la vista» (nearby) mientras el destino se sigue viendo; el vecino queda de alternativa.
  //    Si el destino ya no se ve (> NEARBY_FRESH_MS), el rp sí la reemplaza (que el mensaje llegue). Antes: `cur.nearby ||` la pisaba siempre.
  const rel3 = M.createRelay(ble); rel3.me = () => ME;
  rel3.nearby.set(D, { deviceId: 'AA:00:00:00:00:0D', ts: Date.now(), rssi: -60 });
  rel3.routes.set(D, { via: D, hops: 1, ts: Date.now(), nearby: true });
  rel3.discoveries.set('q4', { dst: D, ts: Date.now(), sent: new Set([B]), ttl: 3, path: [] });
  rel3._handleRp({ type: 'rp', id: 'q4', from: B, dst: D, hops: 0 }, MB);
  chk(rel3.routes.get(D) && rel3.routes.get(D).nearby === true && rel3.routes.get(D).via === D, 'd3: rp no pisa la ruta nearby con el destino a la vista');
  chk(rel3._rtAlts && rel3._rtAlts.get(D) && rel3._rtAlts.get(D).has(B), 'd3: el vecino que contestó queda de alternativa');
  rel3.nearby.set(E, { deviceId: 'AA:00:00:00:00:0E', ts: Date.now() - 60000, rssi: -90 });
  rel3.routes.set(E, { via: E, hops: 1, ts: Date.now(), nearby: true });
  rel3.discoveries.set('q5', { dst: E, ts: Date.now(), sent: new Set([B]), ttl: 3, path: [] });
  rel3._handleRp({ type: 'rp', id: 'q5', from: B, dst: E, hops: 0 }, MB);
  chk(rel3.routes.get(E) && !rel3.routes.get(E).nearby && rel3.routes.get(E).via === B, 'd3: destino que ya no se ve → el rp sí reemplaza la ruta nearby');
  // 7c) P-4 d3 (revisora 06:41): D a la vista pero el connect directo falla (D nunca queda listo) → el mantenimiento borra la ruta nearby
  //     (su «via» no es vecino) → el siguiente rp de B SÍ entra aunque D se siga viendo
  const rel4 = M.createRelay(ble); rel4.me = () => ME;
  rel4._refreshPower = () => {}; rel4._closeIdleTransient = () => {}; rel4._advertise = () => {}; rel4._flushQueue = () => {};
  let intentos = 0; rel4._connect = () => { intentos++; return false; };
  rel4.nearby.set(D, { deviceId: 'AA:00:00:00:00:0D', ts: Date.now(), rssi: -60 });
  rel4.routes.set(D, { via: D, hops: 1, ts: Date.now(), nearby: true });
  rel4._connectNearby(D);
  rel4._periodic();
  chk(intentos === 1 && !rel4.routes.has(D), 'd3: connect directo fallido → el mantenimiento borra la ruta nearby');
  rel4.discoveries.set('q6', { dst: D, ts: Date.now(), sent: new Set([B]), ttl: 3, path: [] });
  rel4._handleRp({ type: 'rp', id: 'q6', from: B, dst: D, hops: 0 }, MB);
  chk(rel4.routes.get(D) && !rel4.routes.get(D).nearby && rel4.routes.get(D).via === B, 'd3: tras borrar la nearby, el siguiente rp entra con D aún a la vista');
  if (rel4._tick) clearInterval(rel4._tick);
  // 8) 25-12 (roja de la junta F-182 + F-184): B me pregunta por D y mi único camino hacia D es el propio B (o alguien por quien la búsqueda ya
  //    pasó): contestar «yo, a 2 saltos» lo deja mandándome lo que yo solo puedo devolverle, y el archivo se queda aquí. No se contesta; a otro sí.
  const tag = (id, nx) => { let h = 0x811c9dc5; for (const c of id + '|' + nx) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return 'h' + h.toString(36); };
  const contesta = (from, mac, path) => { const x = M.createRelay(Object.assign({ _getDeviceState: (d) => st.get(d) }, ble)), rps = []; x.me = () => ME; x.canRelay = () => true; x._scan = () => new Promise(() => {}); x._sendRp = (id, d, hops, dev) => rps.push(dev);
    x.neighbors = new Map([[B, MB], [C, MC]]); x.routes.set(D, { via: B, hops: 2, ts: Date.now() }); x._handleRq({ type: 'rq', id: 'q8', from, dst: D, ttl: 5, path }, mac); return rps.length; };
  chk(contesta(B, MB, [tag('q8', B)]) === 0, 'circular: a quien es mi único camino hacia D no le contesto que llego');
  chk(contesta(C, MC, [tag('q8', B), tag('q8', C)]) === 0, 'circular: tampoco si la búsqueda ya pasó por él');
  chk(contesta(C, MC, [tag('q8', C)]) === 1, 'a otro que pregunta sí le contesto por ese camino');
  // 9) F-186 (5): mi camino hacia D pasa a ser el propio B, a quien yo le decía «llego»: se le retira enseguida, sin esperar al anuncio de cada 30 s
  { const sale = [], x = M.createRelay(Object.assign({}, ble, { _getDeviceState: (d) => st.get(d), _sendMessageNative: (d, s) => { sale.push([d, JSON.parse(s)]); return Promise.resolve(); } }));
    x.me = () => ME; x.canRelay = () => true; x._computeNeighbors = () => new Map([[B, MB], [C, MC]]); x.neighbors = x._computeNeighbors(); x._sinRoaming = (r) => r; x._onReachChanged = () => {}; x.capable.add(B); x.capable.add(C);
    const aB = () => sale.filter((y) => y[0] === MB && y[1].type === 'rt').pop(); let plazo = null; x._scheduleAdvertise = (ms) => { plazo = ms; };
    x.routes.set(D, { via: C, hops: 3, ts: Date.now() }); x._advertise(); chk(aB() && aB()[1].r[D] === 3, 'retirada: antes se lo decía a B');
    x._handleRouteAd({ type: 'rt', from: B, r: { [D]: 1 } }, MB); chk((x.routes.get(D) || {}).via === B && plazo !== null && plazo <= 1000, 'retirada: al cambiar el camino se vuelve a anunciar en 1 s');
    x._advertise(); chk(aB()[1].r[D] === undefined, 'retirada: a B ya no se le dice'); }
  console.log('RPRQ ' + JSON.stringify({ prueba: 'rprq_unit', resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('RPRQ ' + JSON.stringify({ prueba: 'rprq_unit', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
