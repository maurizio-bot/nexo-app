// S7b · P-22 + P-25 (prueba destructiva 3341; diseño S7 APROBADO c25b8ea, cond. 4 de la revisora: «el guardián purgado o revocado no
// puede seguir abriendo con la kb/trozo viejo»).
// Causa raíz P-22: borrar un contacto no toca Fénix. (a) El GUARDIÁN que borra a su dueño se queda con share + blob + kb + la llave del
// Keystore (store.owners[o]; solo `_onDelete` por un 'fd' del dueño los borra, fenix.js:572). (b) El DUEÑO que borra a su ÚNICO guardián
// no rota nada: `_tierFor(0)` = null (fenix.js:371) y el `_resplit` de fenix.js:304 pide un escalón → la llave y los trozos de esa época
// siguen valiendo; al re-agregarlo, el rol resucita con material de la época vigente. Causa raíz P-25: una sola `kb` por época para todos
// los guardianes (fenix.js:363/384; `_put` la manda igual a cada uno, fenix.js:448): un ex-guardián la conserva y sirve con trozos viejos.
// Como Signal/WhatsApp al quitar un dispositivo (se rota la clave del grupo de dispositivos) y Shamir con «proactive refresh»: quitar a
// un poseedor invalida su parte.
// Contrato (para el arreglo): `fenix.onContactRemoved(nx)` lo llama la app al borrar un contacto (guardián y dueño).
//  G  el guardián borra a su dueño → store.owners[o] purgado (share, blob, kb) y la llave del Keystore de esa cuenta borrada.
//  O1 el dueño borra a su único guardián → la llave de la cuenta ROTA (state.k nuevo) aunque no quede a quién darla, y el viejo queda
//     apuntado para pedirle 'fd' (borrar) si vuelve a verse.
//  O2 re-agregado: no es guardián de la época vigente hasta una entrega NUEVA (sin nodo vigente con su trozo de antes).
//  K  (P-25) en la misma época, la kb que recibe cada guardián es DISTINTA.
//  T  (cond. 4) el trozo y la kb del ex-guardián, tras la entrega nueva, no abren la cuenta (fxKeyCandidates con los trozos vigentes).
// Uso: node fenixpurga.js <dir_build>
'use strict';
const nodeCrypto = require('crypto');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixpurga' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  global.dispatchEvent = () => true; global.addEventListener = () => {};
  if (!global.crypto) global.crypto = nodeCrypto.webcrypto;
  const files = new Map(), borradas = [];
  global.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (files.has(filename) ? { exists: true, content: files.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { files.set(filename, content); return {}; },
    deleteFile: async ({ filename }) => { files.delete(filename); return {}; },
    fxOprfBorrar: async ({ alias }) => { borradas.push(alias); return { ok: true }; },
  } } };
  const F = await importSrc('fenix/fenix.js');
  const R = await importSrc('fenix/fenix_regla.js');
  const ME = 'nxdddddddd', G1 = 'nxg1111111', G2 = 'nxg2222222', OWNER = 'nxoooooooo';
  const enviados = [];
  const mkBle = (contacts) => ({ localNexoId: ME, localDeviceName: 'Dueño', _foreground: false, getBLEContacts: () => contacts,
    ackSystem: { sendFile: async (dev, id, data) => { enviados.push({ dev, data: JSON.parse(Buffer.from(data, 'base64').toString('utf8')) }); } } });
  const contacto = (nx) => ({ nexoId: nx, publicKey: 'pk', proto: 2, fx: 1 });
  const nuevo = (contacts) => { const f = F.createFenix(mkBle(contacts)); f.roto = {}; f._ros = async () => null; return f; };
  const conOnRemoved = (f) => typeof f.onContactRemoved === 'function';

  // G: el guardián borra a su dueño
  let f = nuevo([contacto(OWNER)]);
  f.store = { owners: { [OWNER]: { idx: 1, share: 'aa'.repeat(32), blob: 'YmxvYg==', bh: 'x', ep: 3, n: 2, t: 2, r: 2, kb: 'bb'.repeat(32), op: 'cc'.repeat(8), vk: 'dd'.repeat(32) } }, segs: {} };
  if (conOnRemoved(f)) await f.onContactRemoved(OWNER);
  ok('G_guardian_purga_al_borrar_dueno', conOnRemoved(f) && !f.store.owners[OWNER] && borradas.some((a) => a.indexOf(OWNER) >= 0), JSON.stringify({ metodo: conOnRemoved(f), queda: !!f.store.owners[OWNER], borradas }));

  // O1: el dueño borra a su único guardián
  f = nuevo([]);
  const K0 = 'ee'.repeat(32), KB0 = 'ff'.repeat(32);
  f.state = { v: 1, r: R.FX_RULE, k: K0, kb: KB0, pin: true, n: 1, t: 1, shares: ['11'.repeat(32)], ep: 2, nodes: { [G1]: { idx: 1, ep: 2, assignedAt: Date.now(), lastProof: Date.now() } }, startedAt: Date.now() };
  f.pz = { s: '00'.repeat(16), i: 1, kp: '22'.repeat(32) };
  if (conOnRemoved(f)) await f.onContactRemoved(G1);
  const s = f.state || {};
  ok('O1_unico_guardian_rota_llave', conOnRemoved(f) && s.k && s.k !== K0 && s.kb !== KB0, JSON.stringify({ metodo: conOnRemoved(f), rota: s.k !== K0 }));
  const pendFd = (s.vj && s.vj[G1]) || (s.nodes && s.nodes[G1] && s.nodes[G1].lost);
  ok('O1_viejo_apuntado_para_fd', !!pendFd, JSON.stringify({ vj: s.vj, nodo: s.nodes && s.nodes[G1] }));
  // O2: re-agregado → no es guardián vigente con su trozo de antes
  const n1 = s.nodes && s.nodes[G1];
  ok('O2_readd_sin_rol_viejo', !n1 || n1.lost || n1.ep !== s.ep, JSON.stringify(n1));

  // K + T (P-25): dos guardianes en la misma época reciben kb distintas; el ex-guardián con lo viejo no abre tras la entrega nueva
  f = nuevo([contacto(G1), contacto(G2)]);
  await f._start(2);
  const st = f.state;
  ok('K_estado_creado', !!st && st.n === 2, JSON.stringify(st && { n: st.n, t: st.t }));
  if (st) {
    st.blob = 'YmxvYg=='; st.bh = 'h';
    st.nodes = { [G1]: { idx: 1, ep: 0 }, [G2]: { idx: 2, ep: 0 } };
    st.ep = 1;
    enviados.length = 0;
    await f._put(G1, 'AA:00:00:00:00:01', st.nodes[G1]); await f._put(G2, 'AA:00:00:00:00:02', st.nodes[G2]);
    const kb1 = enviados[0] && enviados[0].data.kb, kb2 = enviados[1] && enviados[1].data.kb;
    ok('K_kb_distinta_por_guardian', !!kb1 && !!kb2 && kb1 !== kb2, JSON.stringify({ kb1: kb1 && kb1.slice(0, 8), kb2: kb2 && kb2.slice(0, 8) }));
    // T: se revoca a G2 (se va) → entrega nueva a G1 (época 2). Con el trozo y la kb VIEJOS de G2 más lo vigente de G1 no se abre.
    const viejoG2 = enviados[1] && enviados[1].data;
    f.ble.getBLEContacts = () => [contacto(G1)];
    f.pz = { s: '00'.repeat(16), i: 1, kp: '22'.repeat(32) }; // con 1 guardián hace falta PIN (sin él _put espera)
    if (conOnRemoved(f)) await f.onContactRemoved(G2); else await f._resplit([contacto(G1)], 'prueba: revocar a G2');
    const st2 = f.state; enviados.length = 0;
    if (st2 && st2.nodes && !st2.nodes[G1] && typeof f._assign === 'function') f._assign([contacto(G1)]);
    if (st2 && !st2.blob) { st2.blob = 'YmxvYg=='; st2.bh = 'h'; }
    if (st2 && st2.nodes && st2.nodes[G1]) await f._put(G1, 'AA:00:00:00:00:01', st2.nodes[G1]);
    const nuevoG1 = enviados.find((e) => e.dev === 'AA:00:00:00:00:01');
    let abre = false;
    if (viejoG2 && nuevoG1 && typeof R.fxKeyCandidates === 'function') {
      const sc = new (await importSrc('fenix/shard_crypto.js')).ShardCrypto();
      const shares = [{ index: nuevoG1.data.idx, value: nuevoG1.data.share }, { index: viejoG2.idx, value: viejoG2.share }];
      let interp = null; try { interp = sc.combineShares ? await sc.combineShares(shares) : null; } catch (e) { interp = null; }
      if (interp) { const cands = R.fxKeyCandidates(interp, [viejoG2.kb, nuevoG1.data.kb], null) || []; abre = cands.some((k) => String(k) === String(st2.k)); }
    }
    ok('T_ex_guardian_no_abre', !!nuevoG1 && !abre, JSON.stringify({ entregaNueva: !!nuevoG1, abre }));
  }

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('FENIXPURGA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('FENIXPURGA ' + JSON.stringify({ prueba: 'fenixpurga', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
