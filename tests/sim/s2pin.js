// S2 r2 (diseño s2_pin_ev.md, CONF 16-12 10:55): el guardián pone «pin» en su atestación SOLO tras una prueba de éxito 'fk' válida.
//  1 fk válida (enlace directo de la petición) → guardián emite 'fz' con fa ev [sh,pin]; el teléfono nuevo la sustituye (onRestore) y
//    un contacto con lista de UN guardián acepta (need 1);  2 fk falsa / segunda fk / sin fe → nada;  3 fa pin de otro nonce → bad;
//  4 'fz' de otro enlace o de otro guardián se ignora;  5 sin 'fz' a tiempo → registro sin pin → too_few (need 2);  6 pin de un no-guardián no cuenta.
'use strict';
const { importSrc } = require('./srcmod');
const subtle = globalThis.crypto.subtle;
const b64 = (u) => Buffer.from(u).toString('base64');
async function phone() {
  const dh = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const sg = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const ik = b64(new Uint8Array(await subtle.exportKey('raw', dh.publicKey))), sk = b64(new Uint8Array(await subtle.exportKey('raw', sg.publicKey)));
  const sign = async (t) => b64(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sg.privateKey, new TextEncoder().encode(t))));
  return { ik, sk, sign, privJwk: await subtle.exportKey('jwk', dh.privateKey) };
}
(async () => {
  const f = []; const ok = (n, c, d) => { if (!c) f.push(n + ' ' + JSON.stringify(d)); };
  const fs = {}; global.window = global.window || {}; window.crypto = globalThis.crypto;
  window.Capacitor = { Plugins: { NexoBLE: { loadFromFile: async ({ filename }) => (fs[filename] != null ? { exists: true, content: fs[filename] } : { exists: false }),
    saveToFile: async ({ filename, content }) => { fs[filename] = content; return {}; }, deleteFile: async () => ({}) } } };
  window.NEXO_FENIX_ENTORNO = true; window.vaultSaveContacts = () => {};
  const oL = console.log, oW = console.warn; console.log = () => {}; console.warn = () => {};
  const FE = await importSrc('fenix/fenix_entorno.js'), FX = await importSrc('fenix/fenix.js'), OP = await importSrc('fenix/fenix_oprf.js');
  const { FenixEntorno, feCheckRecord } = FE, P = FX.Fenix.prototype;
  const A = 'nxaaaaaaa1', C = 'nxcccccc01', G = 'nxgggggg01', H = 'nxgggggg02', DEV = 'devG';
  const A0 = await phone(), A1 = await phone(), GK = await phone(), HK = await phone();
  const mkEnt = (me, signer, list) => { const e = new FenixEntorno({ localNexoId: me, getBLEContacts: () => list, _sendMessageNative: async () => {} }, { cfg: { t: 3 }, _readyDevice: (n) => 'dev-' + n });
    e.signer = signer; e.keys = () => null; e.ready = Promise.resolve(); return e; };
  const VK = 'ab'.repeat(32), CH = 'cd'.repeat(16);
  // teléfono viejo: lista firmada con UN guardián real (G)
  const O = mkEnt(A, A0, [{ nexoId: G, publicKey: GK.ik }]); O.keys = (n) => (n === G ? { ik: GK.ik, sk: GK.sk } : null);
  const acc = { nexoId: A, identity: JSON.stringify({ v: 1, priv: A0.privJwk, pub: A0.ik }), ratchet: { ik: A0.ik, sign: { priv: { d: 's' }, pub: A0.sk }, spks: [] }, contacts: [], nodes: { [G]: 1 }, n: 1, t: 1 };
  await O.decorateAccount(acc);
  const N = mkEnt(A, A1, []); const rec = { rid: 'rq1' }; const extra = N.askExtra(rec);
  const nFe = N.reqExtra(extra);
  const mkGuard = (sent, ent) => { const g = Object.create(P); g.ent = ent; g.requests = new Map(); g.store = { owners: { [A]: { vk: VK } } };
    g._opReset = async () => {}; g._opRotar = async () => {}; g._ctl = (d, p) => { sent.push({ d, p }); }; return g; };
  const ent = mkEnt(G, GK, [{ nexoId: A, publicKey: A0.ik }]);
  const mkReq = (o) => Object.assign({ rid0: 'rq1', o: A, ch: CH, deviceId: DEV, direct: true, net: false, pk: A1.ik, fe: nFe }, o || {});
  const fk = (pr) => ({ type: 'fk', rid: 'rq1', o: A, pr: pr });
  const good = OP.fxOprfPrueba(VK, CH);
  // 1
  let sent = [], g = mkGuard(sent, ent); g.requests.set('rq1', mkReq());
  await g._onOprfProof(fk(good), DEV);
  const fz = sent[0] && sent[0].p;
  ok('1_emite_fz_con_pin', sent.length === 1 && fz.type === 'fz' && fz.fa && fz.fa.ev.join() === 'sh,pin,cp' && sent[0].d === DEV, sent);
  // 2
  sent = []; g = mkGuard(sent, ent); g.requests.set('rq1', mkReq());
  await g._onOprfProof(fk('ff'.repeat(32)), DEV); ok('2a_fk_falsa_nada', sent.length === 0, sent);
  g.requests.get('rq1').ch = CH; await g._onOprfProof(fk(good), DEV); ok('2b_buena_emite', sent.length === 1, sent.length);
  g.requests.get('rq1').ch = CH; await g._onOprfProof(fk(good), DEV); ok('2c_segunda_no_emite', sent.length === 1, sent.length);
  sent = []; g = mkGuard(sent, ent); g.requests.set('rq1', mkReq({ fe: null })); await g._onOprfProof(fk(good), DEV); ok('2d_sin_fe_nada', sent.length === 0, sent);
  sent = []; g = mkGuard(sent, ent); g.requests.set('rq1', mkReq()); await g._onOprfProof(fk(good), 'otroDev'); ok('2e_otro_enlace_nada', sent.length === 0, sent);
  sent = []; g = mkGuard(sent, ent); g.requests.set('rq1', mkReq({ net: true })); await g._onOprfProof(fk(good), DEV); ok('2f_internet_nada', sent.length === 0, sent);
  // 4 / teléfono nuevo
  const nuevo = (dev) => { const t = Object.create(P); t.ent = N; t.recovery = { rid: 'rq1', fe: nFe }; t._ctl = () => {}; t._opExito(A, new Uint8Array(32), { ch: CH, dev: dev || DEV, g: G }); return t; };
  let t = nuevo(); t._onPinAtt(Object.assign({}, fz), 'otroDev'); ok('4a_otro_enlace_ignora', !t.recovery.pinFa, 0);
  const fzH = { type: 'fz', rid: 'rq1', o: A, fa: Object.assign({}, fz.fa, { g: H }) }; t._onPinAtt(fzH, DEV); ok('4b_otro_guardian_ignora', !t.recovery.pinFa, 0);
  t._onPinAtt(Object.assign({}, fz, { rid: 'zz' }), DEV); ok('4c_otra_peticion_ignora', !t.recovery.pinFa, 0);
  t._onPinAtt(fz, DEV); ok('4d_buena_entra', !!t.recovery.pinFa, 0);
  // onRestore con pin → registro con ev pin → contacto con lista de 1 acepta
  const fa0 = await mkEnt(G, GK, [{ nexoId: A, publicKey: A0.ik }]).attest(A, { pk: A1.ik, fe: nFe }); // la de antes (sh)
  const Nr = mkEnt(A, A1, []); const r2 = { fe: nFe, pinFa: t.recovery.pinFa };
  await Nr.onRestore(acc, [{ by: G, fa: fa0 }], r2);
  const mkC = () => { const l = [{ nexoId: A, name: 'Ana', publicKey: A0.ik, verified: A0.ik }, { nexoId: G, publicKey: GK.ik }]; const e = mkEnt(C, null, l); e.keys = (n) => (n === G ? { ik: GK.ik, sk: GK.sk } : n === A ? { ik: A0.ik, sk: A0.sk } : null); return { l, e }; };
  let cc = mkC(); const res = await feCheckRecord(Nr.mine, cc.l[0], cc.e._view(cc.l[0], cc.l));
  ok('1b_contacto_acepta_con_pin', res.need === 1 && res.valid === 1 && res.why !== 'too_few' && res.why !== 'bad', res);
  // 5 sin fz: espera ≤ 8 s y registro sin pin → need 2 → too_few
  const Nn = mkEnt(A, A1, []); const r3 = { fe: nFe, pinWait: { p: new Promise(() => {}) } };
  const t0 = Date.now(); await Nn.onRestore(acc, [{ by: G, fa: fa0 }], r3); ok('5a_espera_acotada', Date.now() - t0 < 9500, Date.now() - t0);
  cc = mkC(); const res5 = await feCheckRecord(Nn.mine, cc.l[0], cc.e._view(cc.l[0], cc.l));
  ok('5b_sin_pin_too_few', res5.need === 2 && res5.why === 'too_few', res5);
  // 7 'fz' tardío (> 8 s): el registro ya se armó sin pin; llegar después no lo cambia → sigue too_few (falla cerrado)
  const t7 = nuevo(); const N7 = mkEnt(A, A1, []);
  await N7.onRestore(acc, [{ by: G, fa: fa0 }], t7.recovery); t7._onPinAtt(fz, DEV);
  cc = mkC(); const res7 = await feCheckRecord(N7.mine, cc.l[0], cc.e._view(cc.l[0], cc.l));
  ok('7_fz_tardio_no_cambia_el_registro', res7.need === 2 && res7.why === 'too_few' && !N7.mine.att.some((x) => x.ev.indexOf('pin') >= 0), res7);
  // 3 pin de otro nonce: no se sustituye (onRestore ignora) y firmado de otra petición → bad en el contacto
  const otro = mkEnt(G, GK, [{ nexoId: A, publicKey: A0.ik }]);
  const faOtro = await otro.attest(A, { pk: A1.ik, fe: { n: 'ee'.repeat(8), nk: nFe.nk } }, ['pin']);
  const N3 = mkEnt(A, A1, []); await N3.onRestore(acc, [{ by: G, fa: fa0 }], { fe: nFe, pinFa: faOtro });
  cc = mkC(); const res3 = await feCheckRecord(N3.mine, cc.l[0], cc.e._view(cc.l[0], cc.l));
  ok('3_pin_de_otro_nonce_no_vale', res3.need === 2 && res3.why === 'too_few', res3);
  // 6 pin de quien no es guardián de la lista (H): no cuenta
  const faH = await mkEnt(H, HK, [{ nexoId: A, publicKey: A0.ik }]).attest(A, { pk: A1.ik, fe: nFe }, ['pin']);
  const N6 = mkEnt(A, A1, []); await N6.onRestore(acc, [{ by: H, fa: faH }], { fe: nFe });
  cc = mkC(); cc.l.push({ nexoId: H, publicKey: HK.ik }); const res6 = await feCheckRecord(N6.mine, cc.l[0], cc.e._view(cc.l[0], cc.l));
  ok('6_pin_de_no_guardian_no_cuenta', res6.need === 2 && res6.valid < 2 && res6.why === 'too_few', res6);
  // 8 P1 S1 e3 (validador 20-12): atestación con hora futura (> ahora + 5 min) no cuenta (ganaría a un veto posterior)
  const dn = Date.now, mas8 = dn() + 8 * 60000; Date.now = () => mas8;
  const faF = await mkEnt(G, GK, [{ nexoId: A, publicKey: A0.ik }]).attest(A, { pk: A1.ik, fe: nFe }, ['pin']); Date.now = dn;
  const N8 = mkEnt(A, A1, []); await N8.onRestore(acc, [{ by: G, fa: faF }], { fe: nFe, pinFa: faF });
  cc = mkC(); const res8 = await feCheckRecord(N8.mine, cc.l[0], cc.e._view(cc.l[0], cc.l));
  ok('8_att_futura_no_cuenta', res8.valid === 0, res8);
  // 9 «sí, soy yo» con hora futura: se guarda con la hora de ahora (un veto posterior real le gana)
  const c9 = { fe: { ep: 0 } }, n9 = dn(); FE.feApplyYes(c9, { ep: 1, n: 'aa', nik: 'x', nsk: 'y', ts: n9 + 4 * 60000 }, 'stored', n9);
  ok('9_si_futuro_a_ahora', c9.fe.ap.ts <= n9, c9.fe.ap);
  console.log = oL; console.warn = oW;
  process.stdout.write('S2PIN ' + JSON.stringify({ fallos: f, resultado: f.length ? 'FALLO' : 'OK' }) + '\n'); process.exit(f.length ? 1 : 0);
})().catch((e) => { process.stdout.write('S2PIN FALLO ' + (e && e.stack) + '\n'); process.exit(1); });
