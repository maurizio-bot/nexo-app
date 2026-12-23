// F-120, lo que halló la lectura en frío (23-12): el enlace de paso no estorba a los demás caminos (unidad, sobre el módulo de verdad).
//  U1  a quien le estoy preguntando quién es (Fénix, «Agregar») se le puede decir quién soy por un enlace de paso;
//  U2  un enlace que se está identificando no pasa a ser de paso;
//  U3  la respuesta de un puente que sí es contacto vale aunque se identifique entre la pregunta y ella;
//  U4  sin con qué sellar para ese contacto, una ruta por un desconocido no se guarda (tapaba la buena);
//  U5  un enlace de paso sella aunque su dirección ya tenga nombre;
//  U6  un vecino que pregunta sin parar no gasta el cupo de los demás; una búsqueda cuenta una vez;
//  U7  otro sobre con el mismo id no se lleva la confirmación de vuelta.
// Uso: node paso_unit.js
'use strict';
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) { /* */ } }
const nada = () => {}; console.warn = nada; const di = console.log; console.log = nada;
const M = (n) => ('0' + n.toString(16)).slice(-2).repeat(6), YO = 'nxmeme0001', C = 'nxcccc0001', K = 'nxkkkk0001';
(async () => {
  const { createRelay } = await importSrc('ui/ble_relay.js'), { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js');
  const r = { prueba: 'paso_unit' }, mk = (o) => {
    const ble = Object.assign({ localNexoId: YO, _macToNexoId: new Map(), _deviceStates: new Map(), sale: [], contactos: [{ nexoId: C, publicKey: 'PK' }, { nexoId: K, publicKey: 'PK2' }], _visibleUntil: 0, _sxHops: new Set(),
      getBLEContacts() { return this.contactos; }, _getDeviceState(d) { return this._deviceStates.get(d) || {}; }, _isVisible() { return Date.now() < this._visibleUntil; },
      _sendMessageNative(d, s) { this.sale.push({ d, p: JSON.parse(s) }); return Promise.resolve({}); }, _sealKeyFor() { return 'PK'; }, _resolveDeviceIdForNexoId() { return null; } }, o || {});
    const rel = createRelay(ble); ble.relay = rel; rel._scan = () => new Promise(nada); return { ble, rel, listo: (d) => ble._deviceStates.set(d, { state: 'ready_to_chat' }) };
  };
  const kx = JSON.stringify({ v: 1, type: 'kx', from: YO, pk: 'x' });
  { const t = mk(); t.listo(M(1)); t.rel.pasoMarca(M(1)); const antes = t.rel.pasoSale(M(1), kx); t.ble._whoAsked = new Map([[M(1), { ts: Date.now(), n: 1 }]]);
    r.U1_sin_preguntar_no = antes === null; r.U1_preguntando_si = t.rel.pasoSale(M(1), kx) === kx; }
  { const t = mk(); t.listo(M(1)); t.ble._whoIsAt = new Map([[M(1), Date.now()]]); r.U2_identificandose = t.rel.pasoMarca(M(1)) === null; t.ble._whoIsAt.set(M(1), Date.now() - 60000); r.U2_despues_si = !!t.rel.pasoMarca(M(1)); }
  { const t = mk(); t.listo(M(1)); t.rel.pasoMarca(M(1)); t.rel.discoveries.set('q1', { dst: C, ts: Date.now(), sent: new Set(), ttl: 7, path: [] }); t.rel._spreadRq('q1', t.rel.discoveries.get('q1'), true);
    t.ble._macToNexoId.set(M(1), K); t.rel.identify(M(1), K); t.rel._handleRp({ v: 1, type: 'rp', id: 'q1', from: 'nxazar0001', dst: C, hops: 1, pa: 1 }, M(1)); r.U3_ruta_por_el_contacto = (t.rel.routes.get(C) || {}).via === K; }
  for (const clave of [true, false]) { const t = mk({ _sealKeyFor: () => (clave ? 'PK' : null) }); t.listo(M(1)); t.rel.pasoMarca(M(1)); t.rel.discoveries.set('q1', { dst: C, ts: Date.now(), sent: new Set(), ttl: 7, path: [] }); t.rel._spreadRq('q1', t.rel.discoveries.get('q1'), true);
    t.rel._handleRp({ v: 1, type: 'rp', id: 'q1', from: 'nxazar0001', dst: C, hops: 1, pa: 1 }, M(1)); r[clave ? 'U4_con_clave_si' : 'U4_sin_clave_no'] = t.rel.routes.has(C) === clave; }
  { const t = mk(); t.listo(M(1)); t.rel.pasoMarca(M(1)); t.ble._macToNexoId.set(M(1), 'nxotro0001'); r.U5_sella = BLE_KEY_METHODS.hopSeals.call(t.ble, M(1)) === true; }
  { const t = mk(); for (let i = 1; i <= 5; i++) { t.listo(M(i)); t.rel.pasoMarca(M(i)); }
    const rq = (id, de) => { t.rel._rqRate = new Map(); t.rel._rqTot = null; t.ble.sale.length = 0; t.rel._handleRq({ v: 1, type: 'rq', id, from: 'nxpreg0001', dst: 'nxlejo' + id.slice(-4), ttl: 7, path: [], pa: 1 }, M(de)); return t.ble.sale.filter((x) => x.p.type === 'rq').length; };
    r.U6_primera_a_todos = rq('a0000', 1) === 4; let n = 1; for (let i = 1; i < 300; i++) if (rq('a' + String(i).padStart(4, '0'), 1)) n++;
    r.U6_pasadas_de_uno = n; r.U6_uno_tiene_tope = n > 5 && n <= 40; r.U6_otro_sigue = rq('b0001', 2) === 4; }
  { const t = mk(); [1, 2, 3].forEach((i) => t.listo(M(i))); t.rel.pasoMarca(M(1)); t.rel._pasoTrajo('sx1', M(1)); t.rel._pasoTrajo('sx1', M(2)); r.U7_al_primero = (t.rel._pasoVuelta({ re: 'sx1' }) || {}).deviceId === M(1);
    t.ble._deviceStates.delete(M(1)); t.rel._pasoTrajo('sx1', M(3)); r.U7_si_cayo_al_nuevo = (t.rel._pasoVuelta({ re: 'sx1' }) || {}).deviceId === M(3); }
  r.fallos = Object.keys(r).filter((k) => /^U/.test(k) && k !== 'U6_pasadas_de_uno' && r[k] !== true); r.resultado = r.fallos.length ? 'FALLO' : 'OK';
  di('PASOUNIT ' + JSON.stringify(r)); process.exit(r.fallos.length ? 1 : 0);
})().catch((e) => { di('PASOUNIT ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
