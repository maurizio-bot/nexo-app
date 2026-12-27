// 3148 — FÉNIX ENTORNO, FASE 1 (oculto tras el interruptor de desarrollo): la cuenta que vuelve NO es la llave vieja (principio A)
// y el teléfono de siempre puede decir «no soy yo» (principio B, veto). Antes (3147): al recuperar, el teléfono nuevo escribía la
// identidad VIEJA (mismas llaves privadas) y los contactos no podían distinguirlo ni deshacerlo; no existían registros firmados.
//  E0  al respaldar (interruptor encendido) la copia NO lleva llaves privadas y sí la lista de guardianes firmada por la llave vieja;
//  E1  un contacto acepta la llave nueva con t atestaciones válidas (un guardián que no conoce cuenta por la lista firmada); queda
//      marcado (recoveredAt, sin verificar, rojo); sin la lista no llegan;
//  E2  rechaza: firma del registro mala, atestación falsificada, atestaciones robadas a otro registro;
//  E3  guardianes desconocidos no cuentan;  E4  pocas atestaciones;
//  E5  repetición (el mismo registro: no se aplica dos veces) y época vieja;
//  E6  veto ANTES de aceptar: el teléfono viejo recibe el reclamo, pide su desbloqueo y veta; el registro se rechaza;
//      sin desbloqueo confirmado no hay veto; 3150 (dueño 16-11, opción 1): sin bloqueo de pantalla en el teléfono, tampoco;
//  E7  veto DESPUÉS de aceptar: vuelve la llave vieja con aviso; un veto falsificado no hace nada; el registro repetido ya no entra;
//  E8  gana la prueba más fuerte: un veto «sin desbloqueo» se rechaza (3150; antes, aviso); con desbloqueo → deshace;
//  E9  la llave vieja sigue hablando tras la sucesión → conflicto marcado y se le reenvía el registro (para que pueda vetar);
//  E10 interruptor apagado (o APK con número de build) → lo que llega se ignora y se apunta; nada cambia;
//  E11 fenix.js: el guardián añade su atestación al fragmento y el teléfono nuevo NO escribe la identidad vieja (solo encendido).
//  E15 (fase 2, 07-12, punto 1) la llave del veto vive en el Keystore con autenticación obligatoria: se anuncia firmada ('fw'), el
//      contacto la fija (otra distinta solo tras 48 h) y un veto firmado solo con la llave de la app ya no vale;
//  E16 (puntos 2–3) el guardián pregunta al teléfono de siempre por Bluetooth e internet ('fc'); solo con la atestación válida de
//      un guardián suyo aparece la pregunta (también para un registro 'fs' reenviado);
//  E17 (punto 2) «sí, soy yo» con desbloqueo ('fy') → los contactos aceptan con 1 atestación (rango 1); falsos o para otras llaves no;
//  E18 la pregunta: Aceptar = «sí»; Cancelar y Aceptar = veto; Cancelar los dos = nada;
//  E19 (punto 4) con conflicto llave vieja/nueva sin resolver, lo sensible (adjuntos, cobros, archivos grandes) no sale.
//  E12 (3149, revisión) tras un veto, el mismo registro rehecho con una hora posterior NO entra; con atestaciones nuevas, sí;
//  E13 (3149) un guardián que ya recibió el veto no da fe;  E14 (3149) copia sin llaves privadas + interruptor apagado → no se escriben.
// Contraprueba: en la 3147 no existe fenix_entorno.js; en la 3148 E12 (el registro rehecho entra), E13 y E14 fallan; en la 3149,
// E6 y E8 (vetaba sin bloqueo de pantalla y el contacto lo tomaba como aviso); hasta el 07-12, E15–E19 (sin llave del Keystore,
// sin pregunta activa, cualquiera hacía aparecer la pregunta, sin «sí» y sin freno en conflicto).
// Uso: node fenixentorno.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const subtle = globalThis.crypto.subtle;
const b64 = (u) => Buffer.from(u).toString('base64');
async function phone() {
  const dh = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const sg = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const ik = b64(new Uint8Array(await subtle.exportKey('raw', dh.publicKey)));
  const sk = b64(new Uint8Array(await subtle.exportKey('raw', sg.publicKey)));
  const sign = async (text) => b64(new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sg.privateKey, new TextEncoder().encode(text))));
  return { ik, sk, sign, privJwk: await subtle.exportKey('jwk', dh.privateKey) };
}
const tick = () => new Promise((r) => setTimeout(r, 30));
(async () => {
  const r = { prueba: 'fenixentorno' };
  const fs = {}; let writes = [];
  global.window = global.window || {};
  window.crypto = globalThis.crypto;
  window.Capacitor = { Plugins: { NexoBLE: {
    loadFromFile: async ({ filename }) => (fs[filename] != null ? { exists: true, content: fs[filename] } : { exists: false }),
    saveToFile: async ({ filename, content }) => { fs[filename] = content; writes.push(filename); return {}; },
    deleteFile: async () => ({}) } } };
  window.NEXO_FENIX_ENTORNO = true;
  const logs = []; const oLog = console.log, oWarn = console.warn; console._o = oLog;
  console.log = (...a) => logs.push(a.join(' ')); console.warn = (...a) => logs.push(a.join(' '));
  let FE, FX;
  try { FE = await importSrc('fenix/fenix_entorno.js'); FX = await importSrc('fenix/fenix.js'); }
  catch (e) { console.log = oLog; console.warn = oWarn; r.resultado = 'FALLO'; r.error = 'sin Fénix Entorno: ' + String(e && e.message).slice(0, 120); console.log('FENIXENTORNO ' + JSON.stringify(r)); process.exit(1); }
  const { FenixEntorno, feCheckRecord, feBuildRecord, feAttest, feBuildVeto, feEnabled } = FE;
  const A = 'nxaaaaaaa1', C = 'nxcccccc01', G = ['nxgggggg01', 'nxgggggg02', 'nxgggggg03', 'nxgggggg04'], X = 'nxxxxxxxx1';
  const A0 = await phone(), A1 = await phone(), XK = await phone(), GK = [];
  for (let i = 0; i < 4; i++) GK.push(await phone());
  const bundles = { [A]: { ik: A0.ik, sk: A0.sk }, [G[0]]: { ik: GK[0].ik, sk: GK[0].sk }, [G[1]]: { ik: GK[1].ik, sk: GK[1].sk } }; // lo que C conoce
  const sends = [];
  const mkEnt = (me, signer, contacts, keys, t) => {
    const ble = { localNexoId: me, getBLEContacts: () => contacts.list, _sendMessageNative: async (dev, s) => { sends.push({ by: me, dev, p: JSON.parse(s) }); } };
    const e = new FenixEntorno(ble, { cfg: { t: t || 3 }, _readyDevice: (nx) => 'dev-' + nx });
    e.signer = signer; e.keys = (nx) => (keys || {})[nx] || null; e.ready = Promise.resolve();
    return e;
  };
  // Contactos de C: A con su llave vieja (verificada), G1 y G2 (G3 no es contacto suyo; G4 tampoco)
  const contactsOf = () => ({ list: [{ nexoId: A, name: 'Ana', publicKey: A0.ik, verified: A0.ik }, { nexoId: G[0], publicKey: GK[0].ik }, { nexoId: G[1], publicKey: GK[1].ik }] });
  let saved = null;
  window.vaultSaveContacts = (l) => { saved = l; };

  // E0: el teléfono viejo respalda: sin llaves privadas, lista de guardianes firmada (G1–G3)
  const oldC = { list: [0, 1, 2].map((i) => ({ nexoId: G[i], publicKey: GK[i].ik })) };
  const O = mkEnt(A, A0, oldC, { [G[0]]: bundles[G[0]], [G[1]]: bundles[G[1]], [G[2]]: { ik: GK[2].ik, sk: GK[2].sk } });
  const acc = { nexoId: A, identity: JSON.stringify({ v: 1, priv: A0.privJwk, pub: A0.ik }), ratchet: { ik: A0.ik, sign: { priv: { d: 'secreto' }, pub: A0.sk }, spks: [{ priv: 'x' }] },
    contacts: [], nodes: { [G[0]]: 1, [G[1]]: 2, [G[2]]: 3 }, n: 3, t: 3 };
  await O.decorateAccount(acc);
  const accTxt = JSON.stringify(acc);
  r.E0 = { sin_privadas: !/priv|secreto/.test(accTxt), lista: acc.ros && acc.ros.g.length };
  r.E0_ok = r.E0.sin_privadas && r.E0.lista === 3 && JSON.parse(acc.identity).pub === A0.ik;

  // Recuperación: el teléfono nuevo pide (con su llave de firma nueva) y 4 guardianes atestiguan (G4 no está en la lista)
  const N = mkEnt(A, A1, { list: [] }, {});
  const rec = {}; const extra = N.askExtra(rec);
  const atts = [];
  for (let i = 0; i < 4; i++) {
    const g = mkEnt(G[i], GK[i], { list: [{ nexoId: A, publicKey: A0.ik }] }, {});
    atts.push(await g.attest(A, { pk: A1.ik, fe: g.reqExtra(extra) }));
  }
  const pieces = atts.map((fa, i) => ({ by: G[i], fa }));
  const kept = await N.onRestore(acc, pieces.slice(0, 3), rec);
  const R = N.mine;
  r.E1_registro = { conserva_llave_nueva: kept, atestaciones: R && R.att.length, epoca: R && R.ep };

  // E1: C acepta
  let cC = contactsOf(); const EC = mkEnt(C, null, cC, bundles);
  const noRos = await feBuildRecord(A1.sign, Object.assign({}, R, { ros: null }));
  const resNoRos = await feCheckRecord(noRos, cC.list[0], EC._view(cC.list[0], cC.list));
  const e1 = await EC.onRecord(R, 'devA1');
  let a = cC.list[0];
  r.E1 = { resultado: e1, llave: a.publicKey === A1.ik ? 'nueva' : 'vieja', recuperada: !!a.recoveredAt, verificada: !!a.verified, epoca: a.fe && a.fe.ep, sin_lista: resNoRos.why + ' ' + resNoRos.valid };
  r.E1_ok = kept === true && e1 === 'accepted' && r.E1.llave === 'nueva' && r.E1.recuperada && !r.E1.verificada && r.E1.epoca === 1 && resNoRos.why === 'too_few' && resNoRos.valid === 2;

  // E2: falsificaciones (sobre un contacto C fresco)
  const fresh = () => { const cc = contactsOf(); const e = mkEnt(C, null, cc, bundles); return { cc, e }; };
  const why = async (rec2) => { const { cc, e } = fresh(); return (await feCheckRecord(rec2, cc.list[0], e._view(cc.list[0], cc.list))).why; };
  const tampered = Object.assign({}, R, { ts: R.ts + 1 });
  const forgedAtt = Object.assign({}, R, { att: R.att.map((x, i) => (i === 2 ? Object.assign({}, x, { sig: R.att[0].sig }) : x)) });
  const reSigned = await feBuildRecord(A1.sign, Object.assign({}, R, { att: forgedAtt.att }));
  const stolen = await feBuildRecord(XK.sign, { nx: A, ep: 1, ts: R.ts, n: R.n, old: R.old, nw: { ik: XK.ik, sk: XK.sk }, t: 3, att: R.att, ros: R.ros });
  r.E2 = { firma_mala: await why(tampered), atestacion_falsa: await why(reSigned), atestaciones_robadas: await why(stolen) };
  r.E2_ok = r.E2.firma_mala === 'bad_sig' && r.E2.atestacion_falsa === 'too_few' && r.E2.atestaciones_robadas === 'too_few';

  // E3 / E4: desconocidos y pocos
  const xAtt = await feAttest(XK.sign, { nx: A, ep: 1, n: R.n, oldIk: A0.ik, nwIk: A1.ik, nwSk: A1.sk, g: X, ts: R.ts, ev: ['sh'] });
  const recUnknown = await feBuildRecord(A1.sign, Object.assign({}, R, { att: [R.att[0], atts[3], xAtt] }));
  { const { cc, e } = fresh(); const res = await feCheckRecord(recUnknown, cc.list[0], e._view(cc.list[0], cc.list)); r.E3 = { why: res.why, validas: res.valid, desconocidos: res.unknown }; }
  r.E3_ok = r.E3.why === 'too_few' && r.E3.validas === 1 && r.E3.desconocidos === 2;
  const recFew = await feBuildRecord(A1.sign, Object.assign({}, R, { att: R.att.slice(0, 2) }));
  r.E4 = await why(recFew);
  r.E4_ok = r.E4 === 'too_few';

  // E5: repetición y época vieja
  const again = await EC.onRecord(R, 'devA1');
  const oldEp = await feBuildRecord(A1.sign, Object.assign({}, R, { n: 'f'.repeat(32) }));
  r.E5 = { mismo_registro: again, epoca_vieja: await EC.onRecord(oldEp, 'devX'), llave: cC.list[0].publicKey === A1.ik ? 'nueva' : 'vieja' };
  r.E5_ok = r.E5.mismo_registro === 'dup' && r.E5.epoca_vieja === 'old_epoch' && r.E5.llave === 'nueva';

  // E6: veto ANTES de aceptar. El teléfono viejo recibe el reclamo y veta (con su desbloqueo)
  sends.length = 0;
  const claim = await O.onRecord(R, 'devC');
  O.gate = async () => ({ need: true, ok: false });
  const noAuth = await O.veto(R.n);
  O.gate = async () => ({ need: true, ok: true });
  const vetoRes = await O.veto(R.n);
  const V = (sends.find((s) => s.p.type === 'fv') || {}).p;
  const { cc: c6, e: e6 } = fresh();
  const v6 = await e6.onVeto(V && V.r, 'devA0');
  const rec6 = await e6.onRecord(R, 'devA1');
  const O2 = mkEnt(A, A0, oldC, {}); O2.claims[R.n] = R; O2.gate = async () => ({ need: true, ok: false, none: true }); // 3150: teléfono sin bloqueo de pantalla
  const vNone = await O2.veto(R.n);
  r.E6 = { reclamo: claim, sin_desbloqueo_confirmado: noAuth, veto: vetoRes, veto_en_contacto: v6, registro: rec6, llave: c6.list[0].publicKey === A0.ik ? 'vieja' : 'nueva', sin_metodo: vNone };
  r.E6_ok = claim === 'closed' /* dueño 27-12: con todas las confirmaciones se cierra, no solo pregunta */ && noAuth === 'auth_failed' && vetoRes === 'sent:lock' && v6 === 'store' && rec6 === 'vetoed' && r.E6.llave === 'vieja' && vNone === 'no_lock';

  // E7: veto DESPUÉS de aceptar (C ya aceptó en E1). Primero vetos falsos
  const fakeX = await feBuildVeto(XK.sign, { nx: A, ep: 1, old: A0.ik, ts: Date.now(), au: 'lock' });
  const fakeNew = await feBuildVeto(A1.sign, { nx: A, ep: 1, old: A0.ik, ts: Date.now(), au: 'lock' });
  const f1 = await EC.onVeto(fakeX, 'devX'), f2 = await EC.onVeto(fakeNew, 'devX');
  const still = cC.list[0].publicKey === A1.ik;
  const v7 = await EC.onVeto(V.r, 'devA0');
  a = cC.list[0];
  const replay7 = await EC.onRecord(R, 'devA1');
  r.E7 = { veto_falso_otro: f1, veto_falso_llave_nueva: f2, sigue_nueva_tras_falsos: still, veto: v7, llave: a.publicKey === A0.ik ? 'vieja' : 'nueva', aviso: !!a.feWarn, rechazada: a.rejectedKey === A1.ik, registro_repetido: replay7 };
  r.E7_ok = f1 === 'bad_sig' && f2 === 'bad_sig' && still && v7 === 'rollback' && r.E7.llave === 'vieja' && r.E7.aviso && r.E7.rechazada && replay7 === 'replay';

  // E8: la prueba más fuerte gana (registro con retrato y firma vivos, rango 2)
  const strongAtts = [];
  for (let i = 0; i < 3; i++) strongAtts.push(await feAttest(GK[i].sign, { nx: A, ep: 1, n: 'e'.repeat(32), oldIk: A0.ik, nwIk: A1.ik, nwSk: A1.sk, g: G[i], ts: Date.now(), ev: ['sh', 'rv', 'fv'] }));
  const strongR = await feBuildRecord(A1.sign, { nx: A, ep: 1, ts: Date.now(), n: 'e'.repeat(32), old: { ik: A0.ik, sk: A0.sk }, nw: { ik: A1.ik, sk: A1.sk }, t: 3, att: strongAtts, ros: acc.ros });
  const { cc: c8, e: e8 } = fresh();
  const acc8 = await e8.onRecord(strongR, 'devA1');
  const weak = await feBuildVeto(A0.sign, { nx: A, ep: 1, old: A0.ik, ts: Date.now() + 1, au: 'none' });
  const w8 = await e8.onVeto(weak, 'devA0');
  const keyAfterWeak = c8.list[0].publicKey === A1.ik ? 'nueva' : 'vieja';
  const strongV = await feBuildVeto(A0.sign, { nx: A, ep: 1, old: A0.ik, ts: Date.now() + 2, au: 'lock' });
  const s8 = await e8.onVeto(strongV, 'devA0');
  r.E8 = { aceptado: acc8, veto_sin_desbloqueo: w8, llave_tras_debil: keyAfterWeak, veto_con_desbloqueo: s8, llave_final: c8.list[0].publicKey === A0.ik ? 'vieja' : 'nueva' };
  r.E8_ok = acc8 === 'accepted' && w8 === 'no_lock' && keyAfterWeak === 'nueva' && s8 === 'rollback' && r.E8.llave_final === 'vieja';

  // E9: la llave vieja sigue hablando tras la sucesión
  const { cc: c9, e: e9 } = fresh();
  await e9.onRecord(R, 'devA1');
  sends.length = 0;
  const k9 = e9.onKx(A, A0.ik, 'devA0');
  await tick();
  const back = sends.find((s) => s.dev === 'devA0' && s.p.type === 'fs');
  const kNew = e9.onKx(A, A1.ik, 'devA1');
  r.E9 = { detectado: k9, conflicto: !!c9.list[0].feConflict, llave: c9.list[0].publicKey === A1.ik ? 'nueva' : 'vieja', verificada: !!c9.list[0].verified, registro_reenviado: !!back, llave_nueva_no_marca: kNew === false };
  r.E9_ok = k9 === true && r.E9.conflicto && r.E9.llave === 'nueva' && !r.E9.verificada && r.E9.registro_reenviado && r.E9.llave_nueva_no_marca;

  // E10: interruptor apagado → se ignora y se apunta
  window.NEXO_FENIX_ENTORNO = false;
  const { cc: c10, e: e10 } = fresh();
  const n0 = logs.length;
  const h10 = e10.handle({ type: 'fs', r: R }, 'devA1');
  await tick();
  const ignoredLog = logs.slice(n0).some((l) => /ignorado: Fénix Entorno desactivado/.test(l));
  const offAttest = await mkEnt(G[0], GK[0], { list: [{ nexoId: A, publicKey: A0.ik }] }, {}).attest(A, { pk: A1.ik, fe: { n: R.n, nk: A1.sk } });
  const offRestore = await mkEnt(A, A1, { list: [] }, {}).onRestore(acc, pieces, rec);
  window.NEXO_FENIX_ENTORNO = true; window.NEXO_BUILD = '3148';
  const onInApk = feEnabled();
  delete window.NEXO_BUILD;
  r.E10 = { consumido: h10, apuntado: ignoredLog, llave: c10.list[0].publicKey === A0.ik ? 'vieja' : 'nueva', atestacion: offAttest, conserva_llave_nueva: offRestore, encendido_en_apk_con_numero: onInApk, por_defecto: FE.FE_ON_DEFAULT };
  r.E10_ok = h10 === true && ignoredLog && r.E10.llave === 'vieja' && offAttest === null && offRestore === false && onInApk === true && FE.FE_ON_DEFAULT === true; // P2·S3: encendido para todos (antes: apagado en APK numérica)

  // E11: los enganches de fenix.js (guardián y teléfono nuevo)
  const e2e = await importSrc('vault/e2e_crypto.js');
  await e2e.initE2E();
  const myPk = e2e.e2eMyPublicKey();
  const files = [];
  const gBle = { localNexoId: G[0], getBLEContacts: () => [{ nexoId: A, publicKey: A0.ik }], ackSystem: { sendFile: async (dev, id, data) => { files.push(data); } } };
  const run11 = async () => {
    const g = new FX.Fenix(gBle); g._saveStore = async () => {}; g.ent.signer = GK[0]; g.ent.ready = Promise.resolve();
    g.store.owners[A] = { idx: 1, share: 'a'.repeat(64), blob: 'x', bh: 'y', ep: 1, n: 3, t: 3, rv: 'bt' };
    g._ensureLink = async () => 'devN';
    g._ctl = () => Promise.resolve();
    const rid11 = 'r' + files.length;
    g._onRecoveryRequest(Object.assign({ rid: rid11, pk: myPk, nm: 'Ana' }, { fe: { n: R.n, nk: A1.sk } }), 'nxnnnnnnn1', 'devN');
    // S7a (Prueba-cambiada): el trozo solo sale con el código de la petición comparado (fqc → fqr → fqn y «El código coincide»)
    await (g.requests.get(rid11) || {}).cP;
    await g._onRecoveryCommitReply({ rid: rid11, nn: Buffer.alloc(16, 7).toString('base64') }, 'nxnnnnnnn1', 'devN');
    await g.answerRecovery(rid11, A, g.requests.get(rid11).sas);
    // S2 (seguridad 3341): el trozo va en un sobre de control C1 dentro del archivo ({ c1 }), ya no en el protocolo 1
    const env = JSON.parse(Buffer.from(files[files.length - 1], 'base64').toString('utf8'));
    const out = (await (await importSrc('vault/e2e_ctl.js')).ctlOpen('rec', G[0], 'nxnnnnnnn1', env.c1)).obj;
    return !!(out.fa && out.fa.g === G[0] && out.fa.sig);
  };
  const faOn = await run11();
  window.NEXO_FENIX_ENTORNO = false; const faOff = await run11(); window.NEXO_FENIX_ENTORNO = true;
  const restore = async () => {
    const nf = new FX.Fenix({ localNexoId: A, getBLEContacts: () => [] }); nf.ent.signer = A1; nf.recovery = { fe: { n: R.n } };
    writes = [];
    const acc11 = Object.assign({}, acc, { identity: JSON.stringify({ v: 1, priv: A0.privJwk, pub: A0.ik }), ratchet: { ik: A0.ik, sign: { pub: A0.sk }, spks: [] }, contacts: [], feOnly: 0 }); // copia de antes (con privadas)
    await nf._restore(acc11, new Uint8Array(32), ['a'.repeat(64)], 1, pieces.slice(0, 3));
    return { identidad_vieja_escrita: writes.includes('nexo_e2e_identity.json'), registro: !!nf.ent.mine };
  };
  const rOn = await restore();
  window.NEXO_FENIX_ENTORNO = false; const rOff = await restore(); window.NEXO_FENIX_ENTORNO = true;
  r.E11 = { atestacion_en_fragmento: faOn, sin_interruptor: faOff, restaurar_encendido: rOn, restaurar_apagado: rOff };
  r.E11_ok = faOn === true && faOff === false && !rOn.identidad_vieja_escrita && rOn.registro && rOff.identidad_vieja_escrita && !rOff.registro;

  // E12 (3149, revisión): tras un veto, rehacer EL MISMO registro con una hora posterior no lo salta (en la 3148 sí: 'ok');
  // con atestaciones NUEVAS (posteriores al veto) la recuperación sigue siendo posible
  const { cc: c12, e: e12 } = fresh();
  const vTs = Math.max.apply(null, R.att.map((x) => x.ts)) + 1000;
  const v12 = await feBuildVeto(A0.sign, { nx: A, ep: 1, old: A0.ik, ts: vTs, au: 'lock' });
  const st12 = await e12.onVeto(v12, 'devA0');
  const reTimed = await feBuildRecord(A1.sign, Object.assign({}, R, { ts: vTs + 1000 }));
  const re12 = await e12.onRecord(reTimed, 'devA1');
  const n12 = 'f'.repeat(32), att12 = [];
  for (let i = 0; i < 3; i++) att12.push(await feAttest(GK[i].sign, { nx: A, ep: 1, n: n12, oldIk: A0.ik, nwIk: A1.ik, nwSk: A1.sk, g: G[i], ts: vTs + 2000, ev: ['sh'] }));
  const fresh12 = await feBuildRecord(A1.sign, { nx: A, ep: 1, ts: vTs + 3000, n: n12, old: { ik: A0.ik, sk: A0.sk }, nw: { ik: A1.ik, sk: A1.sk }, t: 3, att: att12, ros: acc.ros });
  const nw12 = await e12.onRecord(fresh12, 'devA1');
  r.E12 = { veto: st12, rehecho_con_hora_nueva: re12, con_atestaciones_nuevas: nw12 };
  r.E12_ok = st12 === 'store' && re12 === 'vetoed' && nw12 === 'accepted';

  // E13 (3149): un guardián que ya recibió el veto de esa época no da fe
  const g13 = mkEnt(G[0], GK[0], { list: [{ nexoId: A, publicKey: A0.ik, fe: { ep: 0, vt: { 1: { ts: Date.now(), rk: 1 } } } }] }, {});
  const a13 = await g13.attest(A, { pk: A1.ik, fe: { n: R.n, nk: A1.sk } });
  r.E13 = { atestacion_tras_veto: a13 };
  r.E13_ok = a13 === null;
  // E20 (P2·S3, E-9): el veto caduca a los 7 días. Guardián con veto de hace 8 d → vuelve a dar fe ante el registro nuevo; de hace 6 d → no.
  // Hora de veto en el futuro = ahora. Contraprueba: NEXO_FENIX_ENTORNO = false lo apaga en desarrollo.
  const D = 24 * 3600 * 1000;
  const g20 = (dias) => mkEnt(G[0], GK[0], { list: [{ nexoId: A, publicKey: A0.ik, fe: { ep: 0, vt: { 1: { ts: Date.now() - dias * D, rk: 1 } } } }] }, {});
  const a20viejo = await g20(8).attest(A, { pk: A1.ik, fe: { n: R.n, nk: A1.sk } });
  const a20vivo = await g20(6).attest(A, { pk: A1.ik, fe: { n: R.n, nk: A1.sk } });
  const c20 = { publicKey: A0.ik }, now20 = Date.now();
  FE.feApplyVeto(c20, { nx: A, ep: 1, ts: now20 + 365 * D, au: 'lock' }, 'store', now20);
  const { cc: c20b, e: e20 } = fresh();
  const old20 = c20b.list.find((x) => x.nexoId === A) || c20b.list[0];
  old20.fe = { ep: 0, vt: { 1: { ts: Date.now() - 8 * D, rk: 1 } } };
  const rec20 = await e20.onRecord(R, 'devA1');
  window.NEXO_FENIX_ENTORNO = false; const off20 = feEnabled(); window.NEXO_FENIX_ENTORNO = true;
  r.E20 = { fe_tras_8d: !!a20viejo, fe_tras_6d: !!a20vivo, veto_futuro_ts: (c20.fe.vt[1] || {}).ts === now20, registro_tras_8d: rec20, apagado_en_dev: off20 };
  r.E20_ok = r.E20.fe_tras_8d && !r.E20.fe_tras_6d && r.E20.veto_futuro_ts && rec20 === 'accepted' && off20 === false;
  // E20b (validador 12:50, e1): pasados 7 d el veto ya no frena, pero SIGUE anulando las atestaciones de ANTES de él: un registro con
  // atestaciones anteriores al veto vencido no vuelve a valer; las posteriores valen (E20).
  const { cc: c20c, e: e20c } = fresh();
  const old20c = c20c.list.find((x) => x.nexoId === A) || c20c.list[0];
  const vt20 = Date.now() - 8 * D;
  old20c.fe = { ep: 0, vt: { 1: { ts: vt20, rk: 1 } } };
  const mkRec20 = async (tAtt, ch) => {
    const n = ch.repeat(32), at = [];
    for (let i = 0; i < 3; i++) at.push(await feAttest(GK[i].sign, { nx: A, ep: 1, n, oldIk: A0.ik, nwIk: A1.ik, nwSk: A1.sk, g: G[i], ts: tAtt, ev: ['sh'] }));
    return feBuildRecord(A1.sign, { nx: A, ep: 1, ts: tAtt + 1000, n, old: { ik: A0.ik, sk: A0.sk }, nw: { ik: A1.ik, sk: A1.sk }, t: 3, att: at, ros: acc.ros });
  };
  const antes20 = await e20c.onRecord(await mkRec20(vt20 - 1000, 'd'), 'devA1');
  r.E20b = { atestaciones_de_antes_del_veto_vencido: antes20 };
  r.E20b_ok = antes20 === 'vetoed'; // las posteriores al veto valen: E20 (rec20 accepted)
  // E20c (revisora 15:03): un «sí, soy yo» ANTERIOR a un veto cuyo plazo ya venció tampoco revive (ap null): con 1 sola atestación no basta
  const { cc: c20d, e: e20d } = fresh();
  const old20d = c20d.list.find((x) => x.nexoId === A) || c20d.list[0];
  const nC = 'b'.repeat(32), tNow = Date.now();
  old20d.fe = { ep: 0, vt: { 1: { ts: tNow - 8 * D, rk: 1 } }, ap: { ep: 1, n: nC, nik: A1.ik, nsk: A1.sk, ts: tNow - 9 * D } };
  const at20d = [await feAttest(GK[0].sign, { nx: A, ep: 1, n: nC, oldIk: A0.ik, nwIk: A1.ik, nwSk: A1.sk, g: G[0], ts: tNow, ev: ['sh'] })];
  const rec20d = await feBuildRecord(A1.sign, { nx: A, ep: 1, ts: tNow + 1000, n: nC, old: { ik: A0.ik, sk: A0.sk }, nw: { ik: A1.ik, sk: A1.sk }, t: 3, att: at20d, ros: acc.ros });
  const res20d = await e20d.onRecord(rec20d, 'devA1');
  r.E20c = { si_anterior_a_veto_vencido: res20d };
  r.E20c_ok = res20d !== 'accepted';

  // E14 (3149): una copia hecha CON Fénix Entorno (sin llaves privadas) recuperada con el interruptor APAGADO no escribe la
  // identidad ni el estado de cifrado incompletos (antes: identidad sin privada y llave de firma sin privada en disco)
  window.NEXO_FENIX_ENTORNO = false;
  const nf14 = new FX.Fenix({ localNexoId: A, getBLEContacts: () => [] });
  writes = [];
  await nf14._restore(Object.assign({}, acc, { contacts: [] }), new Uint8Array(32), ['a'.repeat(64)], 1, pieces.slice(0, 3));
  window.NEXO_FENIX_ENTORNO = true;
  r.E14 = { copia_sin_privadas: !!acc.feOnly, identidad_escrita: writes.includes('nexo_e2e_identity.json'), cifrado_escrito: writes.includes('nexo_ratchet.json') };
  r.E14_ok = r.E14.copia_sin_privadas && !r.E14.identidad_escrita && !r.E14.cifrado_escrito;

  // ---------- FASE 2 (07-12, «terminar Fénix»): puntos 1–4 del TRASPASO ----------
  const VK = await phone(), VK2 = await phone(); // la llave del veto «del Keystore» (simulada: firma solo si el sistema desbloquea)
  const hwApi = (k, st) => ({ key: async () => ({ pub: k.sk }), sign: async (text) => (st.mode === 'ok' ? { ok: true, sig: await k.sign(text) } : st.mode === 'none' ? { ok: false, none: true } : { ok: false, reason: 'cancel' }) });
  const FEV = FE;
  // E15 (punto 1): la llave del veto vive en el Keystore con autenticación obligatoria. El teléfono viejo la anuncia firmada ('fw');
  // el contacto la fija; un veto con ella vale; un veto SOLO con la llave de la app (quien tenga las privadas viejas) ya no
  sends.length = 0;
  const st15 = { mode: 'ok' };
  const O15 = mkEnt(A, A0, oldC, { [G[0]]: bundles[G[0]], [G[1]]: bundles[G[1]], [G[2]]: { ik: GK[2].ik, sk: GK[2].sk } });
  O15.vkApi = hwApi(VK, st15);
  O15.gate = async () => { throw new Error('con la llave del Keystore no se usa el desbloqueo de la app'); };
  await O15.ensureVk();
  O15.onPeer(C, 'devC');
  await tick(); await tick();
  const W = (sends.find((s) => s.p.type === 'fw') || {}).p;
  const { cc: c15, e: e15 } = fresh();
  const pin15 = W ? await e15.onVkAnn(W.r) : 'sin_anuncio';
  O15.claims[R.n] = R;
  st15.mode = 'cancel'; const v15cancel = await O15.veto(R.n);
  st15.mode = 'none'; const v15none = await O15.veto(R.n);
  st15.mode = 'ok'; sends.length = 0; const v15 = await O15.veto(R.n);
  const V15 = (sends.find((s) => s.p.type === 'fv') || {}).p;
  const appOnly = await feBuildVeto(A0.sign, { nx: A, ep: 1, old: A0.ik, ts: Date.now(), au: 'lock' });
  const otherVk = await FEV.feBuildVeto(A0.sign, { nx: A, ep: 1, old: A0.ik, ts: Date.now(), au: 'lock', vk: VK2.sk }, VK2.sign);
  const fakeAppOnly = await e15.onVeto(appOnly, 'devX'), fakeOtherVk = await e15.onVeto(otherVk, 'devX');
  const good15 = await e15.onVeto(V15 && V15.r, 'devA0');
  const { e: e15b } = fresh(); const legacy15 = await e15b.onVeto(appOnly, 'devA0'); // contacto sin llave fijada: como en la fase 1
  // Otra llave anunciada para la misma cuenta: queda pendiente 48 h (no sustituye al momento)
  const W2 = await FEV.feBuildVkAnn(A0.sign, { nx: A, ik: A0.ik, vk: VK2.sk, ts: Date.now() });
  const swapNow = await e15.onVkAnn(W2);
  c15.list[0].feVk[A0.ik].nx.since -= 49 * 3600000;
  const swapLater = await e15.onVkAnn(W2);
  r.E15 = { anuncio: pin15, cancelado: v15cancel, sin_bloqueo: v15none, veto: v15, lleva_llave: !!(V15 && V15.r.vk && V15.r.vks), veto_solo_app: fakeAppOnly, veto_otra_llave: fakeOtherVk, veto_bueno: good15, sin_llave_fijada: legacy15, otra_llave_ya: swapNow, otra_llave_48h: swapLater };
  r.E15_ok = pin15 === 'pinned' && v15cancel === 'auth_failed' && v15none === 'no_lock' && v15 === 'sent:lock' && r.E15.lleva_llave && fakeAppOnly === 'no_hw' && fakeOtherVk === 'no_hw' && good15 === 'store' && legacy15 === 'store' && swapNow === 'pending' && swapLater === 'swapped';

  // E16 (puntos 2 y 3): el guardián, al dar fe, le pregunta al teléfono de siempre por Bluetooth E internet ('fc'); el teléfono viejo
  // solo pregunta si trae la atestación válida de un guardián suyo (antes: cualquiera hacía aparecer la pregunta)
  sends.length = 0;
  const netSent = [];
  const g16 = mkEnt(G[0], GK[0], { list: [{ nexoId: A, publicKey: A0.ik }] }, {});
  g16.ble.net = { sendFenix: async (to, body) => { netSent.push({ to, body }); } };
  const req16 = { pk: A1.ik, fe: { n: 'a'.repeat(32), nk: A1.sk } };
  const fa16 = await g16.attest(A, req16);
  const asked16 = await g16.ask(A, req16, fa16);
  const bt16 = (sends.find((s) => s.dev === 'dev-' + A && s.p.type === 'fc') || {}).p;
  const net16 = netSent.find((x) => x.to === A && x.body.k === 'fc');
  const O16 = mkEnt(A, A0, oldC, { [G[0]]: bundles[G[0]], [G[1]]: bundles[G[1]] });
  const claimOk = await O16.onClaim(bt16 && bt16.r);
  const forgedA = await feAttest(XK.sign, { nx: A, ep: 1, n: 'b'.repeat(32), oldIk: A0.ik, nwIk: XK.ik, nwSk: XK.sk, g: G[0], ts: Date.now(), ev: ['sh'] });
  const claimForged = await O16.onClaim({ nx: A, ep: 1, n: 'b'.repeat(32), pk: XK.ik, nk: XK.sk, a: forgedA });
  const unknownA = await feAttest(XK.sign, { nx: A, ep: 1, n: 'c'.repeat(32), oldIk: A0.ik, nwIk: XK.ik, nwSk: XK.sk, g: X, ts: Date.now(), ev: ['sh'] });
  const claimUnknown = await O16.onClaim({ nx: A, ep: 1, n: 'c'.repeat(32), pk: XK.ik, nk: XK.sk, a: unknownA });
  const claimSwapped = await O16.onClaim({ nx: A, ep: 1, n: 'd'.repeat(32), pk: XK.ik, nk: XK.sk, a: fa16 }); // atestación de otra petición
  const recNoG = await feBuildRecord(XK.sign, { nx: A, ep: 1, ts: Date.now(), n: '9'.repeat(32), old: { ik: A0.ik, sk: A0.sk }, nw: { ik: XK.ik, sk: XK.sk }, t: 1, att: [unknownA] });
  const fsNoG = await O16.onRecord(recNoG, 'devX');
  // por internet llega al mismo sitio (fenix_rec.onNet → ent.handle)
  const nf16 = new FX.Fenix({ localNexoId: A, getBLEContacts: () => oldC.list }); nf16.ent.signer = A0; nf16.ent.keys = (nx) => ({ [G[0]]: bundles[G[0]] })[nx] || null; nf16.ent.ready = Promise.resolve(); nf16.ready = Promise.resolve();
  nf16.init = () => Promise.resolve();
  nf16.onNet({ k: 'fc', from: G[0], pk: GK[0].ik, p: net16 && net16.body.p });
  await tick(); await tick();
  r.E16 = { preguntas_enviadas: asked16, por_bluetooth: !!bt16, por_internet: !!net16, reclamo: claimOk, atestacion_falsa: claimForged, guardian_desconocido: claimUnknown, atestacion_de_otra: claimSwapped, registro_sin_guardian: fsNoG, por_buzon: !!nf16.ent.claims['a'.repeat(32)] };
  r.E16_ok = asked16 === 2 && r.E16.por_bluetooth && r.E16.por_internet && claimOk === 'claim' && claimForged === 'no_guardian' && claimUnknown === 'no_guardian' && claimSwapped === 'no_guardian' && fsNoG === 'no_guardian' && r.E16.por_buzon;

  // E17 (punto 2, «sí»): el teléfono de siempre dice «soy yo» con su desbloqueo → los contactos aceptan la llave nueva con 1 atestación
  // (prueba de rango 1); sin el «sí», con 1 atestación no; un «sí» falso o para otras llaves no vale; un veto posterior lo anula
  sends.length = 0;
  const O17 = mkEnt(A, A0, oldC, { [G[0]]: bundles[G[0]], [G[1]]: bundles[G[1]] });
  O17.vkApi = hwApi(VK, { mode: 'ok' }); await O17.ensureVk();
  O17.claims[R.n] = R;
  const y17 = await O17.approve(R.n);
  const Y = (sends.find((s) => s.p.type === 'fy') || {}).p;
  const rec1 = await feBuildRecord(A1.sign, Object.assign({}, R, { att: R.att.slice(0, 1) }));
  const { cc: c17, e: e17 } = fresh();
  const fwd17 = await e17.onVkAnn(W.r);
  const yes17 = await e17.onYes(Y && Y.r);
  const acc17 = await e17.onRecord(rec1, 'devA1');
  const rank17 = c17.list[0].fe && c17.list[0].fe.rk;
  const { e: e17b } = fresh(); const noYes17 = await e17b.onRecord(rec1, 'devA1');
  const fakeYes = await FEV.feBuildYes(XK.sign, { nx: A, ep: 1, n: R.n, old: A0.ik, nik: A1.ik, nsk: A1.sk, ts: Date.now() });
  const { e: e17c } = fresh(); const fake17 = await e17c.onYes(fakeYes);
  const otherYes = await FEV.feBuildYes(A0.sign, { nx: A, ep: 1, n: R.n, old: A0.ik, nik: XK.ik, nsk: XK.sk, ts: Date.now(), vk: VK.sk }, VK.sign);
  const { e: e17d } = fresh(); await e17d.onVkAnn(W.r); const oy17 = await e17d.onYes(otherYes); const oyRec = await e17d.onRecord(rec1, 'devA1');
  const yesAppOnly = await FEV.feBuildYes(A0.sign, { nx: A, ep: 1, n: R.n, old: A0.ik, nik: A1.ik, nsk: A1.sk, ts: Date.now() });
  const { e: e17e } = fresh(); await e17e.onVkAnn(W.r); const yao17 = await e17e.onYes(yesAppOnly);
  const { e: e17f } = fresh(); await e17f.onYes(Y && Y.r);
  const lateV = await FEV.feBuildVeto(A0.sign, { nx: A, ep: 1, old: A0.ik, ts: Date.now() + 5, au: 'lock', vk: VK.sk }, VK.sign);
  await e17f.onVeto(lateV, 'devA0'); const yesThenVeto = await e17f.onRecord(rec1, 'devA1');
  r.E17 = { si: y17, anuncio: fwd17, si_en_contacto: yes17, registro_con_si: acc17, rango: rank17, registro_sin_si: noYes17, si_falso: fake17, si_para_otras_llaves: oy17 + '/' + oyRec, si_sin_llave_keystore: yao17, veto_despues_del_si: yesThenVeto };
  r.E17_ok = y17 === 'sent' && yes17 === 'stored' && acc17 === 'accepted' && rank17 === 1 && noYes17 === 'too_few' && fake17 === 'bad_sig' && oy17 === 'stored' && oyRec === 'too_few' && yao17 === 'no_hw' && yesThenVeto === 'vetoed';

  // E18 (pregunta «¿eres tú?»): Aceptar → «sí» (con desbloqueo); Cancelar y luego Aceptar en «si NO eres tú» → veto; Cancelar los dos → nada
  const ask18 = async (answers) => {
    const O18 = mkEnt(A, A0, oldC, {}); O18.gate = async () => ({ need: true, ok: true }); O18.claims[R.n] = R;
    const calls = []; O18.approve = async (n) => { calls.push('si:' + (n === R.n)); return 'sent'; }; O18.veto = async (n) => { calls.push('veto:' + (n === R.n)); return 'sent:lock'; };
    let i = 0; window.confirm = () => answers[i++]; window.alert = () => {};
    O18._askClaim(R.n); await tick();
    return calls.join(',') || 'nada';
  };
  r.E18 = { eres_tu_si: await ask18([true]), no_soy_yo: await ask18([false, true]), cancela_todo: await ask18([false, false]) };
  delete window.confirm; delete window.alert;
  r.E18_ok = r.E18.eres_tu_si === 'si:true' && r.E18.no_soy_yo === 'veto:true' && r.E18.cancela_todo === 'nada';

  // E19 (punto 4): con la llave vieja hablando tras la sucesión (conflicto sin resolver) lo sensible no sale hacia ese contacto
  // (fotos, vídeos, audios, archivos, ubicación, contacto, cobro: send.js _sendAttachment y _sendBigFile); el texto sí
  const conf = { nexoId: A, publicKey: A1.ik, feConflict: Date.now() };
  const hold = FEV.feHoldSends;
  const sendSrc = require('fs').readFileSync(require('path').join(__dirname, '../../src/ui/send.js'), 'utf8');
  const guarded = (fn) => { const i = sendSrc.indexOf('export function ' + fn); const j = sendSrc.indexOf('\nexport function', i + 10); return i >= 0 && /_feHeld\(contactId\)/.test(sendSrc.slice(i, j < 0 ? undefined : j)); };
  window.NEXO_FENIX_ENTORNO = false; const holdOff = hold && hold(conf); window.NEXO_FENIX_ENTORNO = true;
  r.E19 = { conflicto: hold ? hold(conf) : 'sin_funcion', verificado: hold ? hold(Object.assign({}, conf, { feConflict: 0, verified: A1.ik })) : null, sin_conflicto: hold ? hold({ nexoId: A, publicKey: A1.ik }) : null, apagado: holdOff, adjuntos: guarded('_sendAttachment'), archivos_grandes: guarded('_sendBigFile') };
  r.E19_ok = r.E19.conflicto === true && r.E19.verificado === false && r.E19.sin_conflicto === false && holdOff === false && r.E19.adjuntos && r.E19.archivos_grandes;

  // E21 (S2 r1, validador 09:55, FOCO 0-A): feCheckRecord REAL. `r.n` es el NONCE hex del registro (lo firma la llave NUEVA = el que pide), nunca un
  // conteo: need sale solo de la lista firmada por la llave vieja; r.t solo sube. Roja antes: r.t=1 + UNA atestación bastaba (Math.max(hex)=NaN → need=r.t).
  {
    const nonce = 'ab'.repeat(16), now21 = Date.now();
    const cA = () => ({ nexoId: A, publicKey: A0.ik, fe: {} });
    const sks = { [G[0]]: GK[0].sk, [G[1]]: GK[1].sk, [G[2]]: GK[2].sk, [G[3]]: GK[3].sk };
    const view = (oldSk) => ({ now: now21, oldSk: oldSk === undefined ? A0.sk : oldSk, keyOf: (g) => sks[g] || null });
    const mkAtt = (i, ev) => feAttest(GK[i].sign, { nx: A, ep: 1, n: nonce, oldIk: A0.ik, nwIk: A1.ik, nwSk: A1.sk, g: G[i], ts: now21, ev: ev || ['sh'] });
    const mkRos = async (ids, signer) => FE.feRoster((signer || A0).sign, A, A0.ik, ids.map((i) => [G[i], GK[i].sk]), now21);
    const chk = async (t, nAtt, ros, ev) => {
      const att = []; for (let i = 0; i < nAtt; i++) att.push(await mkAtt(i, ev));
      const rec = await feBuildRecord(A1.sign, { nx: A, ep: 1, ts: now21, n: nonce, old: A0, nw: A1, t, att, ros });
      return feCheckRecord(rec, cA(), view());
    };
    const a = await chk(1, 1, null);                                   // (a) r.n hex, sin ros, r.t=1, 1 atestación → too_few
    const ros5 = await mkRos([0, 1, 2, 3, 3]);                          // (b) lista firmada de 4 distintos (duplicado no suma)
    const b3 = await chk(1, 3, ros5), b4 = await chk(1, 4, ros5);        //     t=1 y 3 atestaciones → too_few; 4 → ok
    const ros1 = await mkRos([0]);                                       // (c) lista de 1: sin 'pin' → too_few; con 'pin' → ok
    const c0 = await chk(1, 1, ros1, ['sh']), c1 = await chk(1, 1, ros1, ['sh', 'pin']);
    const rosMala = await mkRos([0, 1, 2, 3], A1);                       // (d) lista con firma mala (firmada por la llave NUEVA) = sin lista
    const d = await chk(1, 3, rosMala);
    const e = await chk(2, 1, ros1, ['sh', 'pin']);                      // r.t solo sube: t=2 con lista de 1 y 1 atestación → too_few
    r.E21 = { a: a.why, b3: b3.why, b4: b4.why + ':' + b4.need, c0: c0.why, c1: c1.why, d: d.why + ':' + d.need, e: e.why };
    r.E21_ok = a.why === 'too_few' && b3.why === 'too_few' && b4.ok === true && b4.need === 4 && c0.why === 'too_few' && c1.ok === true &&
      d.why === 'too_few' && d.need === 4 && e.why === 'too_few';
  }

  // Higiene: ninguna llave privada en el registro
  r.privadas_en_registro = logs.filter((l) => /"d":"|privJwk|secreto/.test(l)).length;
  console.log = oLog; console.warn = oWarn;
  const ok = r.E0_ok && r.E1_ok && r.E2_ok && r.E3_ok && r.E4_ok && r.E5_ok && r.E6_ok && r.E7_ok && r.E8_ok && r.E9_ok && r.E10_ok && r.E11_ok && r.E12_ok && r.E13_ok && r.E14_ok && r.E15_ok && r.E16_ok && r.E17_ok && r.E18_ok && r.E19_ok && r.E20_ok && r.E21_ok && r.E20b_ok && r.E20c_ok && r.privadas_en_registro === 0;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('FENIXENTORNO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { (console._o || console.log)('FENIXENTORNO ' + JSON.stringify({ prueba: 'fenixentorno', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
