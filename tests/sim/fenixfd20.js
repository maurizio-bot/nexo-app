// P1 S1 e1 (validador 20-12): el 'fd' a un guardián dado por perdido que vuelve (fenix.js, ciclo de ticks, rama node.lost). Unidad, sin app.
//  1 ausencia corta (no perdido, < lostMs): ningún fd.
//  2 perdido que vuelve y la época vigente NO tiene t confirmados: 0 fd y su nodo sigue (se reintenta).
//  3 perdido que vuelve con >= t confirmados: 1 fd con n 'hasta:<ep>' (si opPeers lo conoce) y el nodo se quita.
//  4 igual con opPeers sin ese nx: fd sin `n`.
//  5 guardián: _onDelete 'hasta:3' con rec.ep=5 no borra; con rec.ep=3 sí.
'use strict';
const nodeCrypto = require('crypto');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixfd20' }, fallos = [];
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

  // escenario: época 4, t=2; G1 es el que se vuelve a ver; G2/G3 según 'conf' tienen la época vigente
  async function tick(conf, lostG1, opKnows) {
    const cs = [G1, G2, G3].map(contacto);
    const f = F.createFenix(ble(cs)); f.roto = {}; f._ros = async () => null;
    const now = Date.now(), fds = [];
    f.state = { v: 1, r: R.FX_RULE, k: 'ee'.repeat(32), kb: 'ff'.repeat(32), n: 3, t: 2, shares: [], ep: 4, startedAt: now, nodes: {
      [G1]: { idx: 1, ep: 2, assignedAt: now - 20 * DAY, lastProof: now - (lostG1 ? 10 : 2) * DAY, lost: !!lostG1, lostAt: lostG1 ? now - DAY : undefined },
      [G2]: { idx: 2, ep: conf >= 1 ? 4 : 3, assignedAt: now, lastProof: now },
      [G3]: { idx: 3, ep: conf >= 2 ? 4 : 3, assignedAt: now, lastProof: now },
    } };
    f.opPeers = new Set(opKnows ? [G1] : []);
    f.peers = new Map([[G1, 1], [G2, 1], [G3, 1]]);
    f._eligible = () => cs; f._readyDevice = () => 'DEV'; f._devArchivo = () => 'DEV';
    f._maybeBackup = async () => false; f._rebalance = () => false; f._opTick = async () => {}; f._assign = () => false;
    f._msgTick = async () => {}; f._fdViejos = async () => {}; f._put = async () => {}; f._ping = () => {};
    f._saveState = async () => {}; f._tierFor = () => ({ n: 3, t: 2 });
    f._ctlSigned = (dev, nx, obj) => { fds.push({ nx, obj }); return Promise.resolve(); };
    await f._ownerTick();
    return { f, fds: fds.filter((x) => x.obj && x.obj.type === 'fd' && x.nx === G1) };
  }
  let t = await tick(2, false, true);
  ok('1_ausencia_corta_sin_fd', t.fds.length === 0 && !!t.f.state.nodes[G1] && !t.f.state.nodes[G1].lost, JSON.stringify({ fds: t.fds.length }));
  t = await tick(1, true, true);
  ok('2_sin_t_confirmados_0_fd', t.fds.length === 0, JSON.stringify({ fds: t.fds.length }));
  ok('2_sin_t_confirmados_nodo_sigue', !!t.f.state.nodes[G1]);
  t = await tick(2, true, true);
  ok('3_con_t_un_fd_hasta', t.fds.length === 1 && t.fds[0].obj.n === 'hasta:2', JSON.stringify(t.fds.map((x) => x.obj)));
  ok('3_con_t_nodo_quitado', !t.f.state.nodes[G1]);
  t = await tick(2, true, false);
  ok('4_sin_opPeers_fd_sin_n', t.fds.length === 1 && t.fds[0].obj.n === undefined, JSON.stringify(t.fds.map((x) => x.obj)));

  // 5: guardián
  async function del(recEp) {
    const g = F.createFenix(ble([contacto(G1)])); g.roto = {};
    g.store = { owners: { [G1]: { idx: 1, share: 'aa'.repeat(32), blob: 'YmxvYg==', bh: 'x', ep: recEp, n: 3, t: 2 } }, segs: {} };
    g._opBorrar = async () => {}; g._saveStore = async () => {};
    await g._onDelete(G1, { type: 'fd', o: G1, n: 'hasta:3' });
    return !!g.store.owners[G1];
  }
  ok('5_guardian_ep5_no_borra', (await del(5)) === true);
  ok('5_guardian_ep3_borra', (await del(3)) === false);

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXFD20 ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXFD20 ' + JSON.stringify({ prueba: 'fenixfd20', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
