// S26-mapas (A19, 16-12): los mapas de ble_relay.js que llenan vecinos o destinos inventados tienen tope (antes solo TTL o nada).
//  T1 topes sintéticos de los mapas · T4 capable (Set) ≤ tope y los contactos se quedan
//  Sobre el BleRelay REAL: R1 _discoverAt (un solo mapa ts+wait) lleno: el destino nuevo dispara su rq, el repetido no · R2 100 connects frescos: el nuevo no echa a ninguno
//  (sin doble conexión) y no llama al nativo · R3 routes inundado por anuncios reales: la ruta de un contacto sobrevive y se usa
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 's26mapas' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const Q = await importSrc('ui/ble_relay_rq.js');
  const M = Q.MAPAS_MAX, N = 5000;
  const contactos = new Set(Array.from({ length: 10 }, (_, i) => 'nxcont' + String(i).padStart(4, '0')));
  const relay = { ble: { _isKnownSender: (k) => contactos.has(k) } };
  const fal = (i) => 'nxf' + String(i).padStart(5, '0');
  let t = 1;
  const flood = (map, max, mk, prot) => { for (let i = 0; i < N; i++) Q.setTope(map, fal(i), mk(t++), max, prot, relay); };
  const da = new Map(), dw = new Map(), di = new Map(), wt = new Map();
  flood(da, M.disc, (x) => x); flood(dw, M.disc, () => 90000); flood(di, M.direct, (x) => ({ ts: x }), Q.esContacto); flood(wt, M.want, (x) => ({ ts: x }));
  ok('T1_topes', da.size <= M.disc && dw.size <= M.disc && di.size <= M.direct && wt.size <= M.want, [da.size, dw.size, di.size, wt.size]);
  // ---- sobre el BleRelay REAL (revisora 06:10: nada de mapas sintéticos solos) ----
  const noop = () => {};
  global.window = global.window || global; window.addEventListener = window.addEventListener || noop; window.dispatchEvent = window.dispatchEvent || (() => true);
  try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}
  const ow = console.warn, ol = console.log; console.warn = noop; console.log = noop;
  const { BleRelay } = await importSrc('ui/ble_relay.js');
  const mk = () => {
    const ble = { localNexoId: 'nxaaaaaaaa', nativePlugin: {}, _getDeviceState: () => ({}), _sendMessageNative: () => Promise.resolve(), _macToNexoId: new Map(), _isKnownSender: (k) => contactos.has(k), connects: 0, _wantLink() {}, _linkPassWant() {}, connectToDevice() { this.connects++; return Promise.resolve(); } };
    const R = new BleRelay(ble); R.canRelay = () => true; R._distanceTo = () => null; R._scanIfNeeded = noop; R.requestScan = noop; return R;
  };
  const nx = (i) => 'nx' + String(i).padStart(8, '0').replace(/0/g, (m, o) => 'abcdefghij'[(i + o) % 10]);
  // R1 (a): _discoverAt lleno (UN solo mapa con ts y wait): un destino nuevo SIGUE disparando su rq, el repetido dentro de su espera NO, y ninguna entrada queda sin espera
  const R1 = mk(); R1.nextHop = () => null; R1._seenRecently = () => false; R1._scan = () => Promise.resolve(); R1._dstTokens = () => Promise.resolve([]);
  let rq = 0; R1._spreadRq = (id, d, co) => { if (!co) rq++; }; // discover() reparte 2 veces (tras _scan y connectedOnly): cuenta solo la primera
  for (let i = 0; i < 400; i++) R1.discover(nx(1000 + i), true);
  await new Promise((res) => setTimeout(res, 20));
  const ultimo = nx(1399), nuevo = nx(5000);
  const a0 = rq; R1.discover(ultimo, true); const repetido = rq === a0; R1.discover(nuevo, true); await new Promise((res) => setTimeout(res, 20));
  ok('R1a_discoverAt_tope_y_alineado', R1._discoverAt.size <= M.disc && !R1._discoverWait && [...R1._discoverAt.values()].every((e) => typeof e.ts === 'number' && e.wait > 0), R1._discoverAt.size);
  ok('R1b_repetido_no_sale_y_nuevo_propio_con_mapa_en_espera_SI_con_espera_larga', repetido && rq === a0 + 1 && R1._discoverAt.has(nuevo) && R1._discoverAt.get(nuevo).wait >= 45000 && R1._discoverAt.size <= M.disc, [repetido, rq, a0]);
  const rq1 = rq; const ahora = Date.now(); R1._discoverAt.forEach((e) => { e.ts = ahora - e.wait - 1; }); R1.discover(nuevo, true); await new Promise((res) => setTimeout(res, 20));
  ok('R1c_vencidas_las_esperas_el_nuevo_si_sale', rq > rq1 && R1._discoverAt.size <= M.disc && R1._discoverAt.has(nuevo), [rq, rq1]);
  // R2 (b): 100 connects frescos y todos «en vuelo»: uno nuevo NO echa a ninguno (sin doble conexión) y no llama al nativo; uno ya en vuelo sigue deduplicado
  const R2 = mk(); R2._isReady = () => false; const t0 = Date.now(); for (let i = 0; i < M.conn; i++) R2._connecting.set(nx(2000 + i), t0);
  const rN = R2._connect(nx(9000), 'AA:BB:CC:00:00:01'), rD = R2._connect(nx(2005), 'AA:BB:CC:00:00:02');
  ok('R2_connect_lleno_de_frescos_no_expulsa', rN === false && rD === true && R2._connecting.size === M.conn && !R2._connecting.has(nx(9000)) && R2._connecting.has(nx(2000)) && R2.ble.connects === 0, [rN, rD, R2._connecting.size]);
  const R2b = mk(); R2b._isReady = () => false; for (let i = 0; i < M.conn; i++) R2b._connecting.set(nx(2000 + i), t0 - 60000); R2b._connect(nx(9000), 'AA:BB:CC:00:00:01');
  ok('R2b_con_viejos_si_entra_el_nuevo', R2b._connecting.has(nx(9000)) && R2b._connecting.size <= M.conn);
  // R3 (c): routes inundado por anuncios reales de un vecino: la ruta de un contacto sobrevive, se usa (nextHop) y routes ≤ tope
  const R3 = mk(), cont = [...contactos][0], vecs = [0, 1, 2, 3, 4].map((i) => ({ id: 'nxneighb0' + i, dev: 'AA:BB:CC:DD:EE:0' + i }));
  R3.neighbors = new Map(); vecs.forEach((v) => { R3.ble._macToNexoId.set(v.dev.toLowerCase().replace(/:/g, ''), v.id); R3.neighbors.set(v.id, v.dev); });
  R3._isReady = () => true; R3._computeNeighbors = () => R3.neighbors;
  R3._handleRouteAd({ from: vecs[0].id, r: { [cont]: 1 } }, vecs[0].dev);      // un anuncio de un vecino reemplaza lo suyo: por eso varios vecinos
  vecs.slice(1).forEach((v, k) => { const rr = {}; for (let i = 0; i < 120; i++) rr[nx(30000 + k * 120 + i)] = 1; R3._handleRouteAd({ from: v.id, r: rr }, v.dev); });
  const nh = R3.nextHop(cont);
  ok('R3_routes_tope_y_contacto_sobrevive', R3.routes.size <= M.routes && R3.routes.has(cont) && !!nh && nh.via === vecs[0].id, [R3.routes.size, R3.routes.has(cont), JSON.stringify(nh)]);
  ok('R3b_hubo_inundacion_real', R3.routes.size === M.routes, R3.routes.size);
  console.warn = ow; console.log = ol;
  const cp = new Set(); contactos.forEach((c) => Q.setAddTope(cp, c, M.capable, Q.esContacto, relay));
  for (let i = 0; i < N; i++) Q.setAddTope(cp, fal(i), M.capable, Q.esContacto, relay);
  ok('T4_capable_tope_y_contactos', cp.size <= M.capable && [...contactos].every((c) => cp.has(c)), cp.size);
  const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'ui', 'ble_relay.js'), 'utf8');
  ok('T6_ble_relay_sin_set_directo_y_<=1000', !/self\._discoverAt\.set\(|self\.direct\.set\(|self\.wantTok\.set\(|\.capable\.add\(/.test(src) && src.split('\n').length <= 1000);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('S26MAPAS ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
