// F-104, paso 2: contactos en común, solo el número y solo a quien recibe. Tres teléfonos (A pide a B; V, W y X, contactos), sin servicio.
//  C1 B cuenta los que tienen los dos · C2 «B ve 0»: V quita a A y su llave nueva llega a B → deja de contar al momento, en la solicitud ya guardada
//  C3 B sin saber nada de V: a los 3 días, 0 · C4 marcas copiadas de otra solicitud (otra persona, otra hora): 0 · C5 con menos de 3 contactos, no se dice
//  C6 sin sellar (la abre quien sepa el ID) no van; sellada sí · C7 siempre el mismo tamaño, sin decir cuántos tiene · C8 a los bloqueados no se les cuenta
//  C9 nada vuelve a quien pide · C10 sin marcas (versión de antes) no se dice nada · C11 de cerca van selladas con la clave que dijo de cerca
'use strict';
const { importSrc } = require('./srcmod');
const LOG = console.log;
(async () => {
  const r = { prueba: 'senalcomun' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const ls = {}, disk = {}; let libreta = [];
  const plug = { loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return {}; } };
  global.localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
  global.window = { crypto: globalThis.crypto, Capacitor: { Plugins: { NexoBLE: plug } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, vaultLoadContacts: () => libreta, vaultSaveContacts: (c) => { libreta = c; } };
  const w0 = console.warn; if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  const real = Date.now; let skew = 0; Date.now = () => real() + skew; const DIA = 86400000;
  try {
    const C = await importSrc('vault/e2e_crypto.js'); await C.initE2E(); const PK = C.e2eMyPublicKey();
    const H = await importSrc('ui/ble_helpers.js'), M = await importSrc('net/net_req.js'), P = await importSrc('net/net_pres.js'), BK = await importSrc('ui/bloqueo.js');
    const BL = await importSrc('ui/ble_links.js'), BN = await importSrc('ui/ble_near_req.js');
    const A = String(await H.nexoIdFromPk(PK)).toLowerCase(), B = 'nx5r0000aa', ids = ['nxvvvvvvv1', 'nxwwwwwww1', 'nxxxxxxxx1'], [V, W, X] = ids, SOLO = 'nxaaaaaaa9';
    const llave = (n) => Buffer.alloc(32, n).toString('base64'), cs = (l) => l.map((n) => ({ nexoId: n, deviceUUID: n, name: n, publicKey: PK, addedAt: 1 }));
    const tel = (yo, extra) => Object.assign({}, M.netReq, P.netPres, { state: {}, _oidaAun: () => false /* F-212: en la app viene de net_oida */, me: () => yo, online: () => true, _saveState() {}, _tagSig: '' }, extra);
    const pub = [], ta = tel(A, { _sealKeyFor: async () => null, _publish: async (ev) => { pub.push(ev); return true; } }), entradas = [];
    const bi = Object.assign(Object.create(Object.assign({}, BL.BLE_LINK_METHODS, BN.BLE_NEARREQ_METHODS)), { localNexoId: B, net: null, _macToNexoId: new Map(), _kxPeers: new Map(), _nearAuto: async () => false });
    const tb = tel(B, { ble: bi }), llega = (t, de, n) => t._presRx(de, { pv: 1, hp: t._presKey().kid, pk: llave(n) });
    [[V, 1], [W, 2], [SOLO, 9]].forEach(([q, n]) => llega(ta, q, n)); [[V, 1], [W, 2], [X, 3]].forEach(([q, n]) => llega(tb, q, n));
    const pide = async (x, dest) => { pub.length = 0; libreta = cs([V, W, SOLO]); await ta.sendRequest(dest || B, 'req', 'Ana', x); return pub[0].content; };
    const recibe = async (c) => { libreta = cs(ids); M._sgReset(); bi._reqSeen = new Map(); bi._reqSave('nexo_req_in', []); await tb._onReq(c); return bi._reqStore('nexo_req_in')[0]; };
    const num = (e) => (tb.comunDe ? tb.comunDe(e) : 'no hay');
    const e1 = await recibe(await pide({ sealTo: PK })); ok('C1_cuenta_los_dos', num(e1) === 2, num(e1));
    const c6 = await recibe(await pide({})); ok('C6_sin_sellar_no_van', !!e1.mc && !c6.mc && num(c6) === null, num(c6));
    ta.state.peerPres = { [V]: llave(1) }; const e7 = await recibe(await pide({ sealTo: PK })); ok('C7_mismo_tamano', !!e1.mc && e7.mc.d.length === e1.mc.d.length && Buffer.from(e7.mc.d, 'base64').length === 1024 && num(e7) === 1);
    llega(tb, V, 77); ok('C2_V_lo_quita_y_B_ve_uno_menos', num(e1) === 1 && num(e7) === 0, [num(e1), num(e7)]); llega(tb, V, 1);
    skew = 2.9 * DIA; const antes3 = num(e1); skew = 3.05 * DIA; ok('C3_a_los_3_dias_sin_saber', antes3 === 2 && num(e1) === 0, [antes3, num(e1)]);
    skew = 0; ok('C3b_un_aviso_suyo_abierto_con_esa_llave_la_renueva', (tb.state.peerPresT = { [V]: real() + 2 * DIA }, skew = 4 * DIA, num(e1) === 1), num(e1)); skew = 0;
    ok('C4_copiada_de_otra', num(Object.assign({}, e1, { id: 'nxbbbbbbb5' })) === 0 && num(Object.assign({}, e1, { mc: { d: (e1.mc || {}).d, ts: 5 } })) === 0);
    libreta = cs([V, W]); ok('C5_con_menos_de_3_no_se_dice', num(e1) === null, num(e1)); libreta = cs(ids);
    libreta = cs(ids.concat('nxyyyyyyy1')); BK.setBlocked(V, true); ok('C8_bloqueado_no_cuenta', num(e1) === 1, num(e1)); BK.setBlocked(V, false);
    ok('C10_sin_marcas_nada', num({ id: A, pk: PK }) === null, num({ id: A }));
    // de cerca
    const cable = [], dePide = Object.assign(Object.create(BN.BLE_NEARREQ_METHODS), { localNexoId: A, localDeviceName: 'Ana', net: ta, _kxPeers: new Map(), _sendMessageNative: async (d, t) => { cable.push(t); } });
    ta.state.peerPres[W] = llave(2); libreta = cs([V, W, SOLO]); await dePide._sendNear(B, 'req', 'AA:BB'); dePide._kxPeers.set(B, { pk: PK }); await dePide._sendNear(B, 'req', 'AA:BB');
    const [n1, n2] = cable.map((t) => JSON.parse(t)); r.bytes_cerca = [cable[0].length, cable[1].length];
    const mira = async (q) => { libreta = cs(ids); bi._reqSeen = new Map(); bi._reqSave('nexo_req_in', []); const f = new Promise((res) => { bi._onNetRequest = function(e) { BL.BLE_LINK_METHODS._onNetRequest.call(this, e); res(); }; }); bi._onNearReq('AA:BB', q); await f; delete bi._onNetRequest; return bi._reqStore('nexo_req_in')[0]; };
    const f1 = await mira(n1), f2 = await mira(n2);
    ok('C11_de_cerca_selladas', f1.id === A && !f1.va && !f1.mc && !JSON.stringify(n1).includes('"mc') && /^S1:/.test(n2.x4) && !!f2.va && num(f2) === 2, JSON.stringify([!!f1.va, !!f1.mc, String(n2.x4).slice(0, 9), num(f2)]));
    // lo que B le contesta no lleva nada de esto
    pub.length = 0; const tr = tel(B, { _publish: async (ev) => { pub.push(ev); return true; } }); await tr.sendRequest(A, 'acc', 'Beto', { sealTo: PK });
    const resp = JSON.parse(await C.e2eOpenAnon(pub[0].content)); ok('C9_quien_pide_no_recibe_nada', !('x4' in resp) && !/mc|comun/.test(Object.keys(resp).join()), Object.keys(resp).join());
  } catch (e) { ok('sin_excepcion', false, (e && e.stack) || e); }
  Date.now = real; console.warn = w0; console.log = LOG;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('SENALCOMUN ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
