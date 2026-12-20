// P1 S1 e4 (validador 20-12 08:35, FOCO 10): casos límite de Fénix. Unidad, sin app.
//  1 cola acumulada: un put de época vieja que llega tarde no pisa la nueva.  2 sin E2E/firma: el archivo no cambia el estado.
//  3 dos caminos a la vez: la misma pieza por BT y por internet (misma clave) cuenta una vez.  4 sin red: lo de cerca sigue y reconstruye.
'use strict';
const nodeCrypto = require('crypto');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixe4' }, fallos = [];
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



  const O = G1, SH = (c) => c.repeat(64);
  // 1 cola acumulada: el trozo de una época vieja que llega tarde no pisa el nuevo
  const g = F.createFenix(ble([contacto(O)])); g.roto = {}; g._saveStore = async () => {}; g.store = { owners: {}, segs: {} };
  const put = (ep, s) => ({ k: 'put', o: O, idx: 1, share: SH(s), blob: 'YmxvYg==', bh: 'x', ep, n: 3, t: 2, gs: [ME, G2] });
  await g._onPut(put(5, 'b'), O); await g._onPut(put(4, 'a'), O);
  ok('1_cola_vieja_no_pisa', g.store.owners[O].ep === 5 && g.store.owners[O].share === SH('b'));
  // 2 firma/E2E rechazada: el archivo sin E2E no cambia nada
  const g2 = F.createFenix(ble([contacto(O)])); g2.roto = {}; g2._saveStore = async () => {}; g2.store = { owners: {}, segs: {} };
  g2.init = async () => {};
  g2.onFile('f1', Buffer.from(JSON.stringify(put(6, 'c'))).toString('base64'), {}, O, false);
  await new Promise((s) => setTimeout(s, 30));
  ok('2_sin_e2e_sin_cambio', !g2.store.owners[O], JSON.stringify(g2.store.owners));
  // 3 y 4 teléfono nuevo: la misma pieza por BT y por internet cuenta UNA vez; sin red (ble.net ausente) lo de cerca sigue
  const f = F.createFenix(ble([])); f.roto = {}; let intentos = 0;
  f._tryRestore = async () => { intentos++; }; f._recoveryEvent = () => {}; f._saveRec = async () => {};
  f.recovery = { rid: 'r', done: false, pieces: {}, gs: {}, pz: {}, asked: {}, askedNet: {}, kbs: {}, fq: {}, sas: {}, rate: {} };
  const pc = (idx, s) => ({ k: 'rec', o: O, idx, share: SH(s), blob: 'YmxvYg==', ep: 5, n: 3, t: 2 });
  await f._onRecoveryPiece(pc(1, 'd'), G2, { s: 'kG2' });
  await f._onRecoveryPiece(pc(1, 'd'), G2, { net: true, s: 'kG2' });
  ok('3_dos_caminos_una_vez', intentos === 0 && Object.keys(f.recovery.pieces[O]).length === 1, JSON.stringify(Object.keys(f.recovery.pieces[O] || {})));
  await f._onRecoveryPiece(pc(2, 'e'), G3, { s: 'kG3' });
  ok('4_sin_red_de_cerca_sigue', intentos === 1, intentos);

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXE4 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXE4 ' + JSON.stringify({ prueba: 'fenixe4', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
