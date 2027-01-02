// F-210 (dueño 27-12), las piezas del freno de llamada (ble_freno.js) y lo que sobra siempre, sobre los módulos de verdad (unidad):
//  P  en llamada, lo guardado para otro cuya app duerme no se repite; el primer envío de un mensaje sí sale; despierta → sale ya; al colgar → sale;
//  R  igual con el rescate directo de lo que salió por un puente (el recién escrito no espera);
//  B  en llamada no se busca camino para lo viejo ni para otros; sí para lo escrito en la llamada y para aquel con quien hablo; a quien pregunta se le
//     contesta lo que ya se sabe y se pasa la pregunta a los conectados, sin escanear;
//  V  el freno no se queda puesto: se pierde el aviso de colgar, o la llamada se queda muerta sin cerrarse → sale solo; vale la segunda y la de grupo;
//  Q  los avisos de CALIDAD no van a una app dormida; al despertar se le dice cómo está ahora, una vez;
//  M  lo mío que otro puente me devuelve no se guarda ni se reenvía; se confirma solo si lo sigo teniendo; ni vuelve a su dueño con otra dirección;
//  X  al mismo desconocido por dos direcciones, una sola conexión; si esa falla, la otra sigue valiendo;
//  W  el barrido Wi-Fi espera, salvo que la llamada se quede sin camino.  G  el registro entero, cada 2 min en llamada.
// Uso: node llamadafreno_unit.js
'use strict';
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) { /* */ } }
try { if (!(dom.window.crypto && dom.window.crypto.subtle)) Object.defineProperty(dom.window, 'crypto', { value: global.crypto || require('crypto').webcrypto, configurable: true }); } catch (e) { /* */ }
const nada = () => {}; console.warn = nada; const di = console.log; console.log = nada;
const M = (n) => ('0' + n.toString(16)).slice(-2).repeat(6), YO = 'nxmeme0001', B = 'nxbbbb0001', C = 'nxcccc0001', D = 'nxdddd0001', O = 'nxoooo0001';
const tic = (ms) => new Promise((r) => setTimeout(r, ms || 5)), viejo = (n) => 'msg_' + (Date.now() - 3600000 + (n || 0)) + '_v', nuevo = () => 'msg_' + Date.now() + '_n';
(async () => {
  const opc = (p, d) => importSrc(p).catch(() => d); // la versión de antes no lo tiene: las cuentas salen > 0
  const { createRelay } = await importSrc('ui/ble_relay.js'), { BLE_JUMP_METHODS } = await importSrc('ui/ble_jump_send.js'), { CalidadLive } = await importSrc('ui/calidad_live.js'), { BLE_CALLROUTE_METHODS } = await importSrc('ui/ble_callroute.js');
  const F = (await opc('ui/ble_freno.js', {})).BLE_FRENO_METHODS || {}, { createLan } = await importSrc('ui/lan.js'), dg = await opc('ui/diag_guarda.js', {});
  const hablo = (nx, o) => ({ call: Object.assign({ nx, state: 'active', createdAt: Date.now() - 60000, startedAt: Date.now() - 50000, lastRx: Date.now() }, o), _link: () => 'lan:' + nx });
  const mk = (o) => {
    const est = new Map(), ble = Object.assign({ localNexoId: YO, _macToNexoId: new Map(), _nexoIdToMac: new Map(), _deviceStates: est, _pendingMessageQueue: new Map(), sale: [], envia: [], scans: 0, pasos: [], _visibleUntil: 0, _sxHops: new Set(), _relayedOut: new Map(), _roLoaded: true, nativePlugin: {}, awake: {},
      getBLEContacts: () => [B, C, D].map((n) => ({ nexoId: n, publicKey: 'PK' + n })), _getDeviceState: (d) => est.get(d) || {}, _isVisible: () => false, _sealKeyFor: () => 'PK',
      _sendMessageNative(d, s) { this.sale.push({ d, p: JSON.parse(s) }); return Promise.resolve({}); }, _linkPassWant(d) { this.pasos.push(d); }, linkPassVivo: () => false, _linkPassDrop: nada, _wantLink: nada, _avisar: nada, _processPendingMessages: nada,
      _resolveDeviceIdForNexoId(n) { let r = null; this._macToNexoId.forEach((v, m) => { if (v === n && est.get(m)) r = m; }); return r; }, _bleReadyFor(n) { return this._resolveDeviceIdForNexoId(n); },
      btAwake(n) { return n in this.awake ? this.awake[n] : null; }, _pendingAgeOf: () => Promise.resolve(1000), _callUsesBle: () => false, _isMsgInFlight: () => false }, BLE_JUMP_METHODS, { _relayedOutMap() { return this._relayedOut; }, _relayedOutSave: nada }, { _callBusy: BLE_CALLROUTE_METHODS._callBusy, _afterCallRadio: BLE_CALLROUTE_METHODS._afterCallRadio }, F, o || {});
    ble.ackSystem = { pendingAcks: new Map(), isDone: () => false, resolveHopQuiet: nada, handleCustody: nada, sendRawWithRetry: (d, s, id) => { ble.envia.push(id); return ble.falla ? Promise.reject(new Error('sin confirmar')) : Promise.resolve(); }, forwardStream: (d, id) => { ble.envia.push(id); return ble.falla ? Promise.reject(new Error('sin confirmar')) : Promise.resolve(); } };
    const rel = createRelay(ble); ble.relay = rel; rel._saveQueue = () => Promise.resolve(true); rel._scan = () => { ble.scans++; return Promise.resolve(true); }; rel._dstTokens = () => Promise.resolve([]);
    return { ble, rel, liga: (n, i) => { est.set(M(i), { state: 'ready_to_chat' }); ble._macToNexoId.set(M(i), n); ble._nexoIdToMac.set(n, M(i)); rel.neighbors = rel._computeNeighbors(); rel.capable.add(n); }, busca: () => ble.sale.filter((x) => x.p.type === 'rq').length };
  };
  const cuelga = (t) => { t.ble.calls.call = null; t.ble._afterCallRadio(); return tic(1600); };
  const r = { prueba: 'llamadafreno_unit' }, item = (o) => Object.assign({ id: viejo(), kind: 'pkt', reliable: true, dst: C, origin: O, data: '{}', h: 'h', prev: M(9), ts: Date.now(), tries: 0 }, o);
  // P: C enlazado con la app dormida y sin contestar
  { const t = mk({ calls: hablo(B) }); t.liga(C, 3); t.ble.awake[C] = false; t.ble.falla = true; t.rel._enqueue(item({ id: 'a1' })); await tic(); r.P_primero_sale = t.ble.envia.length === 1;
    const otra = async () => { if (t.rel._hopFail) t.rel._hopFail.forEach((f) => { f.until = 0; }); t.rel._flushQueue(); await tic(); };
    for (let i = 0; i < 10; i++) await otra(); r.P_n_reenvios_en_llamada = t.ble.envia.length - 1; r.P_no_se_repite = r.P_n_reenvios_en_llamada === 0;
    t.ble.falla = false; t.ble._sendMessageNative = (d, s) => { t.ble.sale.push(s); return Promise.resolve(); }; t.rel._hopFail = null; const e0 = t.ble.envia.length;
    t.ble.awake[C] = true; if (t.ble._appOida) t.ble._appOida(M(3), '{"v":1,"type":"kx"}'); await tic(); r.P_despierta_sale = t.ble.envia.length === e0 + 1 && !t.rel.queue.length; }
  { const t = mk({ calls: hablo(B) }); t.liga(C, 3); t.ble.awake[C] = false; t.rel.queue.push(item({ id: 'a2', tries: 3 })); t.rel._flushQueue(); await tic(); const antes = t.ble.envia.length; await cuelga(t); r.P_al_colgar_sale = antes === 0 && t.ble.envia.length === 1; }
  { const t = mk({ calls: hablo(B) }); t.liga(C, 3); t.ble.awake[C] = true; t.rel.queue.push(item({ id: 'a3', tries: 1 })); t.rel._flushQueue(); await tic(); r.P_despierto_no_espera = t.ble.envia.length === 1; }
  // R: el rescate del puente
  { const t = mk({ calls: hablo(B) }), v = viejo(), n = nuevo(); let dir = 0; t.liga(C, 3); t.ble.awake[C] = false; t.ble._resendRelayedDirect = () => { dir++; }; t.ble._bridgeWatch = nada; [v, n].forEach((x) => t.ble._relayedOut.set(x, { nx: C, ts: Date.now() }));
    t.ble._bridgeCheck(v, C, D, 2); t.ble._bridgeCheck(v, C, D, 3); r.R_n_rescates_en_llamada = dir; r.R_viejo_espera = dir === 0; t.ble._bridgeCheck(n, C, D, 2); r.R_nuevo_no_espera = dir === r.R_n_rescates_en_llamada + 1; const d0 = dir; await cuelga(t); r.R_al_colgar = dir === d0 + 1; }
  // B: buscar camino
  { const t = mk({ calls: hablo(B) }); t.liga(D, 4); t.rel.discover(C); await tic(); t.rel.discover(O, false, true); await tic(); r.B_n_busquedas = t.ble.scans; r.B_viejo_y_ajeno_esperan = t.ble.scans === 0 && t.busca() === 0;
    t.rel._handleRq({ v: 1, type: 'rq', id: 'q9', from: D, dst: 'nxlejo0001', ttl: 7, path: [] }, M(4)); await tic(); r.B_preguntan_no_escanea = t.ble.scans === r.B_n_busquedas; t.liga('nxeeee0001', 5);
    t.rel._handleRq({ v: 1, type: 'rq', id: 'q8', from: D, dst: 'nxlejo0002', ttl: 7, path: [] }, M(4)); await tic(); r.B_pregunta_a_conectados = t.ble.sale.some((x) => x.p.type === 'rq' && x.p.id === 'q8' && x.d === M(5));
    t.rel._handleRq({ v: 1, type: 'rq', id: 'q7', from: D, dst: 'nxeeee0001', ttl: 7, path: [] }, M(4)); await tic(); r.B_contesta_lo_que_sabe = t.ble.sale.some((x) => x.p.type === 'rp' && x.p.id === 'q7');
    const s0 = t.ble.scans; await cuelga(t); await tic(); r.B_al_colgar_busca = t.ble.scans > s0; }
  { const t = mk({ calls: hablo(B) }); if (t.ble._frenoNuevo) t.ble._frenoNuevo(C, nuevo()); t.rel.discover(C); await tic(); r.B_nuevo_no_espera = t.ble.scans === 1; t.rel.discover(B); await tic(); r.B_con_quien_hablo_no_espera = t.ble.scans === 2; if (t.ble._frenoNuevo) t.ble._frenoNuevo(D, viejo()); const s0 = t.ble.scans; t.rel.discover(D); await tic(); r.B_reenviar_lo_viejo_espera = t.ble.scans === s0; }
  { const t = mk(); t.rel.discover(C); await tic(); t.ble.calls = hablo(B); const s0 = t.ble.scans; if (t.ble._frenoNuevo) t.ble._frenoNuevo(C, nuevo()); t.rel.discover(C); await tic(); const s1 = t.ble.scans; if (t.ble._frenoNuevo) t.ble._frenoNuevo(C, nuevo()); t.rel.discover(C); await tic(); r.B_nuevo_no_hereda_la_espera = s1 === s0 + 1; r.B_y_no_se_repite_por_cada_mensaje = t.ble.scans === s1;
    const pasan = (ms) => { t.rel._discoverAt.get(C).ts -= ms; }; pasan(26000); t.rel.discover(C); await tic(); pasan(26000); t.rel.discover(C); await tic(); r.B_nuevo_se_repite_a_los_30_s = t.ble.scans === s1 + 2; const ahora = Date.now; Date.now = () => ahora() + 301000; t.ble.calls.call.lastRx = Date.now(); pasan(-301000 + 26000); t.rel.discover(C); await tic(); r.B_a_los_5_min_la_espera_de_siempre = t.ble.scans === s1 + 2 && t.ble._frenoPara(C) === false; if (t.ble._frenoNuevo) t.ble._frenoNuevo(C, nuevo()); t.rel.discover(C); await tic(); r.B_otro_mensaje_vuelve_a_dar_5_min = t.ble.scans === s1 + 3; Date.now = ahora; t.ble.calls.call.lastRx = Date.now(); pasan(301000);
    t.ble.calls.call = null; pasan(26000); t.rel.discover(C); await tic(); r.B_sin_llamada_la_espera_de_siempre = t.ble.scans === s1 + 3; }
  // F-267 (S24 1-01 18:13, videollamada de 25 min): al empezar salieron 16 acciones ocultas y cada 30 s se buscó camino a 10 ausentes, preguntando a todos los vecinos
  { const t = mk({ calls: hablo(B) }), act = JSON.stringify({ type: 'nexo_act', act: 'x' }); for (const c of [act, JSON.stringify({ type: 'nexo_grp', g: 'gr00000001', c: act })]) { if (t.ble._frenoNuevo) t.ble._frenoNuevo(C, nuevo(), c); t.rel.discover(C); await tic(); } r.B_lo_interno_espera_a_colgar = t.ble.scans === 0;
    t.ble._frenoNuevo(C, nuevo(), 'hola'); t.rel.discover(C); await tic(); r.B_y_un_texto_no = t.ble.scans === 1; }
  // V: nunca se queda puesto
  const mira = global.setInterval; const relojes = []; global.setInterval = (f, ms) => { relojes.push({ f, ms }); return mira(nada, 1e6); };
  { const t = mk({ calls: hablo(B) }); t.rel.discover(C); await tic(); const s0 = t.ble.scans; t.ble.calls.call = null; relojes.filter((x) => x.ms === 15000).forEach((x) => x.f()); await tic(); r.V_sin_aviso_de_colgar = s0 === 0 && t.ble.scans === 1; }
  { const t = mk({ calls: hablo(B, { lastRx: Date.now() - 181000, startedAt: Date.now() - 900000, createdAt: Date.now() - 900000 }) }); t.rel.discover(C); await tic(); r.V_llamada_muerta_no_frena = t.ble.scans === 1; }
  { const t = mk({ calls: hablo(B, { lastRx: 0, held: true, startedAt: Date.now() - 900000 }) }); t.rel.discover(C); await tic(); r.V_en_espera_si = t.ble.scans === 0; }
  { const t = mk({ calls: { call: null }, calls2: hablo(B) }); t.rel.discover(C); await tic(); r.V_segunda = t.ble.scans === 0; }
  { const t = mk({ gcall: { gc: { state: 'active', createdAt: Date.now() - 900000, startedAt: Date.now() - 900000, roster: new Set([YO, B, D]), legs: new Map([[B, { state: 'active', lastRx: Date.now() }]]) }, _link: () => 'lan:x' } }); t.rel.discover(C); await tic(); const s0 = t.ble.scans; t.rel.discover(D); await tic(); r.V_grupo = s0 === 0 && t.ble.scans === 1; }
  { const t = mk({ calls: hablo(B) }); t.ble.calls2 = hablo(D); t.rel.discover(C); await tic(); await cuelga(t); r.V_queda_la_segunda = t.ble.scans === 0; t.ble.calls2.call = null; t.ble._afterCallRadio(); await tic(1600); r.V_se_cuelga_la_segunda = t.ble.scans === 1; }
  // Q: calidad
  { const t = mk(); t.liga(C, 3); t.ble.awake[C] = false; const q = new CalidadLive(t.ble); t.ble.calidad = q; q.misCaminos = () => []; const cq = () => t.ble.sale.filter((x) => x.p.type === 'cq').length;
    for (let i = 0; i < 6; i++) q._avisar(C, 'ble', i % 2 ? 'b' : 'm', Date.now(), false); r.Q_n_a_dormida = cq(); r.Q_dormida_no = cq() === 0; const c0 = cq(); if (t.ble._appOida) t.ble._appOida(M(3), '{"v":1,"type":"rt"}'); r.Q_al_despertar_una = cq() === c0 + 1; q._avisar(C, 'ble', 'm', Date.now(), false); r.Q_despierta_si = cq() === c0 + 2; clearInterval(q._timer); }
  global.setInterval = mira;
  // M: lo mío
  { const t = mk(), mid = viejo(); t.liga(D, 4); t.ble._bridgeCheck = nada; t.ble._relayedOut.set(mid, { nx: C, ts: Date.now() }); t.rel.discover = nada; const rk = (id) => t.ble.sale.some((x) => x.p.type === 'rk' && x.p.msgId === id);
    t.rel.intercept({ v: 1, type: 'chat', msgId: mid, from: YO, to: C, hp: 1 }, '', M(4)); await tic(); r.M_no_se_guarda = t.rel.queue.length === 0; r.M_se_confirma = rk(mid);
    t.rel.intercept({ v: 1, type: 'chat', msgId: 'msg_x', from: YO, to: C, hp: 1 }, '', M(4)); await tic(); r.M_si_no_lo_tengo_no_se_confirma = !rk('msg_x') && !t.rel.queue.some((q) => q.id === 'msg_x');
    let ok = null; t.rel.queue.length = 0; t.rel.onStreamComplete('text', mid, 'datos', { dst: C, fr: YO, hp: 1 }, M(4), (v) => { ok = v; }); await tic(); r.M_historial = t.rel.queue.length === 0 && ok === true;
    t.rel.queue.length = 0; t.rel.intercept({ v: 1, type: 'chat', msgId: 'de_otro', from: O, to: C, hp: 1 }, '', M(4)); await tic(); r.M_lo_de_otro_si = t.rel.queue.length === 1; }
  { const t = mk(); t.liga(O, 7); t.rel.routes.set(C, { via: O, hops: 1, ts: Date.now() }); t.rel._enqueue(item({ id: 'm1', origin: O, prev: M(8) })); await tic(); r.M_no_vuelve_a_su_dueno = t.ble.envia.length === 0; }
  // X: dos direcciones del mismo
  { const t = mk(), ve = () => { t.rel.noteAnon(M(20), 'Rabcdefghi', -50); t.rel.noteAnon(M(21), 'Rabcdefghi', -60); t.rel.noteAnon(M(22), 'Rzzzzzzzzz', -65); }; ve(); t.rel.discover(C); await tic(20); r.X_n_conexiones_a_dos_desconocidos = t.ble.pasos.length; r.X_una_por_telefono = t.ble.pasos.length === 2 && t.ble.pasos.indexOf(M(21)) < 0;
    t.ble._deviceStates.set(M(20), { state: 'ready_to_chat' }); r.X_enlazado_no_otra = t.rel._connectAnon(M(21), true) === false; r.X_agregar_si = t.rel._connectAnon(M(21)) === true;
    const u = mk(); u.rel.noteAnon(M(20), 'Rabcdefghi', -50); u.rel.noteAnon(M(21), 'Rabcdefghi', -60); u.rel._connectAnon(M(20), true); u.rel.transient.forEach((x) => { x.since -= 30000; }); r.X_si_falla_la_otra = u.rel._connectAnon(M(21), true) === true; }
  // W: barrido
  { const pide = []; dom.window.Capacitor = global.Capacitor = { Plugins: { NexoBLE: { loadFromFile: () => Promise.resolve({ exists: false }), saveToFile: () => Promise.resolve({}), lanStart: (a) => { pide.push(a.espera === true); return Promise.resolve({ wifi: true }); }, addListener: nada, lanStatus: () => Promise.resolve({ supported: true }) } } };
    const { initE2E } = await importSrc('vault/e2e_crypto.js'); await initE2E(); const t = mk({ calls: hablo(B) }); const l = t.ble.lan = createLan(t.ble); await l.start(); r.W_n_barridos_pedidos = pide.filter((x) => !x).length; r.W_espera = pide.pop() === true; t.ble.calls._link = () => null; await l.start(); r.W_sin_camino_no = pide.pop() === false; t.ble.calls._link = () => 'lan:' + B; await l.start(); pide.length = 0; await cuelga(t); await tic(50); r.W_al_colgar = pide.length === 1 && pide[0] === false; }
  // G: registro
  { const a = Date.now(); dom.window.bleInterface = mk({ calls: hablo(B) }).ble; if (dg.diagGuarda) dg.diagGuarda(); let n = 0; for (let s = 20; s <= 600; s += 20) if (!dg.diagTocaGuardar || dg.diagTocaGuardar(a + s * 1000 + 50)) { n++; if (dg.diagGuarda) { const f = Date.now; Date.now = () => a + s * 1000 + 50; dg.diagGuarda(); Date.now = f; } } r.G_n_en_10_min = n; r.G_cada_2_min = n === 5; dom.window.bleInterface.calls.call = null; r.G_sin_llamada_igual = !dg.diagTocaGuardar || dg.diagTocaGuardar(Date.now()); }
  r.fallos = Object.keys(r).filter((k) => /^[PRBVQMXWG]_/.test(k) && !/_n_/.test(k) && r[k] !== true); r.resultado = r.fallos.length ? 'FALLO' : 'OK';
  di('LLAMADAFRENO ' + JSON.stringify(r)); require('fs').writeFileSync(__dirname + '/last_logs_llamadafreno.txt', 'LLAMADAFRENO ' + JSON.stringify(r)); process.exit(r.fallos.length ? 1 : 0);
})().catch((e) => { di('LLAMADAFRENO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
