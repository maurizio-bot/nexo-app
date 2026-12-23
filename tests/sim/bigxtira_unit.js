// F-82: lo sellado que queda guardado a medias en el teléfono se tira cuando ya no debe salir, y nunca sale hacia otro:
//  T1  borrar un mensaje tira también el HD de su vídeo y las copias de cada miembro de un grupo (no las de otro mensaje parecido);
//  T2  sesión nueva con un contacto (o deja de serlo): fuera TODO lo que iba a medias para él, y nada de los demás;
//  T3  los adjuntos de respaldo guardados tienen tope (salen los más viejos);
//  T4  recibido entero y sin confirmar dos veces → se tira para volver a sellarlo; una vez, o cortado a medias, se conserva;
//  T5  lo guardado va sellado para SU destinatario: el mismo id hacia otro contacto NO usa lo guardado.
//  T6 sesión nueva: se corta lo que va en curso para él y se olvida lo de la memoria; T7 tope por contacto a la entrada; T8 repetido sin guardar: no se confirma.
// Uso: node bigxtira_unit.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const files = new Map(), pl = {
    saveToFile: async (a) => { files.set(a.filename, a.content); return { success: true }; },
    loadFromFile: async (a) => (files.has(a.filename) ? { exists: true, content: files.get(a.filename) } : { exists: false, content: '' }),
    deleteFile: async (a) => ({ deleted: files.delete(a.filename) }),
  };
  const win = { Capacitor: { Plugins: { NexoBLE: pl } }, addEventListener() {}, dispatchEvent() {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  global.window = win; global.localStorage = win.localStorage; global.CustomEvent = function () {};
  const V = await importSrc('vault/vault_big.js'), { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const r = { prueba: 'bigxtira' }, A = 'nxaaaaaaaa', B = 'nxbbbbbbbb', ids = () => Object.keys(JSON.parse(files.get('nexo_bigx_out.json') || '{}')).sort().join(' ');
  const pon = (id, cid) => V.vaultBigxOutPut(id, { att: 'x1', cid, meta: { type: 'file' } }, 'sellado-' + id);
  for (const [id, c] of [['msg1000001_hd', A], ['msg10000012', A], ['gm1000007_aaaaaaaa_hd', A], ['gm1000007_bbbbbbbb_hd', B], ['gm10000071_aaaaaaaa_hd', A]]) await pon(id, c);
  await V.vaultBigxInPutBlock('gm1000007_cccccccc_hd', 0, ['a'], { a: 'z', total: 200 });
  await V.vaultBigxBorra('gm1000007', false); const ajeno = ids().split(' ').length === 5 && !JSON.parse(files.get('nexo_bigx_in.json')).gm1000007_cccccccc_hd; // lo borra OTRO: solo lo que él me mandaba
  await V.vaultBigxBorra('fxs', true); await V.vaultBigxBorra('msg1000001', true); await V.vaultBigxBorra('gm1000007', true);
  r.T1 = ajeno && ids() === 'gm10000071_aaaaaaaa_hd msg10000012' && !JSON.parse(files.get('nexo_bigx_in.json')).gm1000007_cccccccc_hd && ![...files.keys()].some((k) => /msg1000001_hd|gm1000007_/.test(k));
  await pon('msg5_hd', B); await pon('fxs_s1_ab', A);
  await V.vaultBigxOutDropDe(A); r.T2 = ids() === 'msg5_hd';
  for (let i = 0; i < 20; i++) { await pon('fxs_s' + (10 + i) + '_ab', A); await new Promise((ok) => setTimeout(ok, 3)); }
  r.T3 = ids().split(' ').filter((x) => /^fxs/.test(x)).length <= 12 && V.vaultBigxOutHas('fxs_s29_ab') && !V.vaultBigxOutHas('fxs_s10_ab') && V.vaultBigxOutHas('msg5_hd');
  Object.assign(win, { vaultBigxOutHas: V.vaultBigxOutHas, vaultBigxOutGet: V.vaultBigxOutGet, vaultBigxOutDrop: V.vaultBigxOutDrop });
  const P = BleAckSystem.prototype, yo = { _resumeOut: new Map([['fxs_s29_ab', {}]]) }, fin = { total: 26, windowStart: 26 }, esp = () => new Promise((ok) => setTimeout(ok, 30));
  P._bigxNoAbre.call(yo, 'fxs_s29_ab', { total: 26, windowStart: 13 }, true); P._bigxNoAbre.call(yo, 'fxs_s29_ab', fin, true); await esp();
  const queda = V.vaultBigxOutHas('fxs_s29_ab'); P._bigxNoAbre.call(yo, 'fxs_s29_ab', fin, true); await esp();
  r.T4 = !yo._resumeOut.has('fxs_s29_ab') && queda && !V.vaultBigxOutHas('fxs_s29_ab');
  // T6: sesión nueva: lo que va en curso se corta (queda pendiente) y ni la memoria ni el disco guardan lo sellado con la de antes
  const cortado = [], st = (nx) => ({ type: 'file', deviceId: 'net:' + nx, meta: {}, abort() {}, reject: (e) => cortado.push(nx + ' ' + e.code) });
  const m6 = { outgoingStreams: new Map([['msg7000001_hd', st(A)], ['msg7000002_hd', st(B)]]), _resumeOut: new Map([['msg7000003_hd', { nx: A }], ['msg7000004_hd', { nx: B }]]), _resolveNexoId: (d) => String(d).replace('net:', '') };
  await P.bigxSesionNueva.call(m6, A);
  r.T6 = cortado.join() === A + ' PEER_ABSENT' && [...m6.outgoingStreams.keys()].join() === 'msg7000002_hd' && [...m6._resumeOut.keys()].join() === 'msg7000004_hd';
  // T7: el tope de respaldos recibidos a medias es de cada contacto: uno no echa lo de otro
  await V.vaultBigxInPutBlock('fxs_b_1', 0, ['a'], { a: 'z', total: 26, from: B });
  for (let i = 0; i < 9; i++) { await V.vaultBigxInPutBlock('fxs_a_' + i, 0, ['a'], { a: 'z', total: 26, from: A }); await new Promise((ok) => setTimeout(ok, 3)); }
  const inn = Object.keys(JSON.parse(files.get('nexo_bigx_in.json'))).filter((k) => /^fxs/.test(k)); r.T7 = inn.length === 5 && inn.includes('fxs_b_1');
  // T8: el guardián solo da por entregado un respaldo repetido si el de ESE envío quedó guardado
  const F = (await importSrc('fenix/fenix.js')).Fenix.prototype, g = { store: { segs: { [A]: { s1: { blob: 'x', f: 'fxs_s1_ab' } } } } }; r.T8 = F.tieneEnvio.call(g, A, 'fxs_s1_ab') && !F.tieneEnvio.call(g, A, 'fxs_s1_cd') && !F.tieneEnvio.call(g, B, 'fxs_s1_ab');
  const sale = [], s = { outgoingStreams: new Map(), _resolveNexoId: (d) => String(d).replace('net:', ''), ble: { _resolveDeviceIdForNexoId: (n) => 'net:' + n }, _preparingFor: (id, p) => p, _sendFileBest: (d, id, c) => { sale.push(d + ' ' + c); return Promise.resolve(); }, _sealFile: (d, id, b, m) => Promise.resolve(['nuevo', m || {}]), _withSealedFrom: (m) => Promise.resolve(m) };
  s.sendFile = P.sendFile.bind(s);
  await s.sendFile('net:' + B, 'msg5_hd', 'E2:claro', {}).catch(() => {}); await s.sendFile('net:' + A, 'msg5_hd', 'E2:claro', {}).catch(() => {});
  r.T5 = sale[0] === 'net:' + B + ' sellado-msg5_hd' && !sale.some((x) => x === 'net:' + A + ' sellado-msg5_hd');
  const ok = r.T1 && r.T2 && r.T3 && r.T4 && r.T5 && r.T6 && r.T7 && r.T8; r.resultado = ok ? 'OK' : 'FALLO'; if (!ok) r.sale = sale;
  console.log('BIGXTIRA ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('BIGXTIRA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
