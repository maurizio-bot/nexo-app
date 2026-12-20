// P1 S1 e2 / S-1 (validador 20-12 08:25 (3) y 08:35 e2). Unidad, sin app.
//  Guardián (_onPut): con la MISMA época, pz/gs/ros ya guardados no cambian (solo se rellena lo que faltaba); con cualquier época,
//  pz.i nunca baja y argon2id nunca pasa a pbkdf2 (el put entero se rechaza); época mayor legítima sí entra.
//  Teléfono nuevo (_recPzGs): la lista gs de trozos por internet no cuenta (no 'fq' a extraños); la de cerca sí.
'use strict';
const nodeCrypto = require('crypto');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixs1put' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = () => true; global.addEventListener = () => {};
  if (!global.crypto) global.crypto = nodeCrypto.webcrypto;
  const files = new Map();
  global.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (files.has(filename) ? { exists: true, content: files.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { files.set(filename, content); return {}; },
    deleteFile: async ({ filename }) => { files.delete(filename); return {}; },
    fxOprfBorrar: async () => ({ ok: true }),
  } } };
  const F = await importSrc('fenix/fenix.js');
  const R = await importSrc('fenix/fenix_regla.js');
  const ME = 'nxdddddddd', G1 = 'nxg1111111', G2 = 'nxg2222222', G3 = 'nxg3333333';
  const DAY = 86400000;
  const contacto = (nx) => ({ nexoId: nx, publicKey: 'pk', proto: 2, fx: 1 });
  const ble = (cs) => ({ localNexoId: ME, localDeviceName: 'Dueño', _foreground: false, getBLEContacts: () => cs, ackSystem: { sendFile: async () => {} } });


  const O = G1, A2 = 'argon2id', PB = 'pbkdf2';
  const I = R.FX_PIN_A2;
  const pz = (i, kdf, s) => ({ s: s || '11'.repeat(16), i, kdf });
  const base = (ep, extra) => Object.assign({ k: 'put', o: O, idx: 1, share: 'aa'.repeat(32), blob: 'YmxvYg==', bh: 'x', ep, n: 3, t: 2, gs: [ME, G2] }, extra || {});
  // guardián ME con lo de O guardado (época 4, Argon2id i=3, gs [ME,G2], ros {a:1})
  async function put(p, sinPz) {
    const g = F.createFenix(ble([contacto(O)])); g.roto = {}; g._saveStore = async () => {};
    g.store = { owners: {}, segs: {} };
    await g._onPut(base(4, sinPz ? { ros: { a: 1 } } : { pz: pz(I, A2), ros: { a: 1 } }), O);
    await g._onPut(p, O);
    return g.store.owners[O];
  }
  let x;
  x = await put(base(4, { pz: pz(I - 1, A2) })); ok('1_misma_ep_i_menor_no_baja', x.pz.i === I, JSON.stringify(x.pz));
  x = await put(base(4, { pz: pz(I, PB) })); ok('2_misma_ep_no_pasa_a_pbkdf2', x.pz.kdf === A2, JSON.stringify(x.pz));
  x = await put(base(4, { pz: pz(I, A2, '22'.repeat(16)), gs: [ME, G3], ros: { b: 2 } }));
  ok('3_misma_ep_no_cambia_pz_gs_ros', x.pz.s === '11'.repeat(16) && x.gs.indexOf(G3) < 0 && !!x.ros.a, JSON.stringify(x));
  x = await put(base(5, { pz: pz(I - 1, A2) })); ok('4_ep_mayor_i_menor_rechazado', x.ep === 4 && x.pz.i === I);
  x = await put(base(5, { pz: pz(I, PB) })); ok('5_ep_mayor_pbkdf2_rechazado', x.ep === 4 && x.pz.kdf === A2);
  x = await put(base(5, { pz: pz(I, A2, '33'.repeat(16)), gs: [ME, G3] })); ok('6_ep_mayor_legitimo', x.ep === 5 && x.pz.s === '33'.repeat(16) && x.gs.indexOf(G3) >= 0);
  x = await put(base(4, { pz: pz(I, A2) }), true); ok('7_misma_ep_rellena_lo_que_faltaba', !!(x.pz && x.pz.i === I));
  x = await put(base(5, {})); ok('10_ep_mayor_sin_pz_rechazado', x.ep === 4 && !!x.pz && x.pz.i === I, JSON.stringify(x.pz)); // revisora 20-12 (1): no borra el PIN
  { const KW = { i: 2, v: 'ab'.repeat(32), ep: 4 };
    x = await put(base(4, { pz: pz(I, A2), kw: KW })); ok('11_misma_ep_rellena_kw_faltante', !!(x.kw && x.kw.v === KW.v && x.kw.i === 2), JSON.stringify(x.kw)); }
  { const g = F.createFenix(ble([contacto(O)])); g.roto = {}; g._saveStore = async () => {}; g.store = { owners: {}, segs: {} };
    await g._onPut(base(4, { rv: 'net' }), O); await g._onPut(base(4, { rv: 'bt' }), O);
    ok('12_misma_ep_actualiza_rv_cercano_o_internet', g.store.owners[O].rv === 'bt', String(g.store.owners[O].rv)); } // CI rojo fenixcerca C6
  // 8 teléfono nuevo: la lista gs de trozos por internet (aunque dos claves coincidan en pz) no manda 'fq' a nadie; la de cerca sí
  const f = F.createFenix(ble([])); f.roto = {};
  const P = pz(I, A2);
  f.recovery = { rid: 'r', pieces: { [O]: {
    a: { idx: 1, g: 'x', q: 'k1', net: true, at: 1, pz: P, gs: ['nxe1111111'] },
    b: { idx: 2, g: 'x', q: 'k2', net: true, at: 2, pz: P, gs: ['nxe1111111'] },
  } }, gs: {}, pz: {}, asked: {}, askedNet: {}, kbs: {}, fq: {}, sas: {}, rate: {} };
  f._recPzGs(f.recovery, O);
  ok('8_gs_por_red_no_cuenta', !(f.recovery.gs[O] && f.recovery.gs[O]['nxe1111111']), JSON.stringify(f.recovery.gs));
  f.recovery.pieces[O].c = { idx: 3, g: 'x', q: '@' + G2, net: false, at: 3, pz: P, gs: [G3] };
  f._recPzGs(f.recovery, O);
  ok('9_gs_de_cerca_si', !!(f.recovery.gs[O] && f.recovery.gs[O][G3]) && !f.recovery.gs[O]['nxe1111111'], JSON.stringify(f.recovery.gs));

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXS1PUT ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXS1PUT ' + JSON.stringify({ prueba: 'fenixs1put', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
