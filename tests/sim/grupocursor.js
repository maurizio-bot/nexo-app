// 07-12 (verificación): un sobre de grupo que NO se abre no mueve el cursor de internet (lastSeen: desde cuándo se pide a los relés al
// volver a suscribirse, y desde cuándo escucha la parte nativa con la app cerrada). Antes net_grp._onGrpEv lo movía ANTES de abrir el
// sobre: uno que llegaba con la etiqueta de un grupo mío pero no se abría (o con firma mala) adelantaba lastSeen y lo que esperaba en
// otros relés ya no se pedía. Como el 1 a 1 (net_link._onEvent): solo avanza con lo que se abrió y verificó.
//  C1  sobre con la etiqueta de un grupo mío y contenido que no se abre (onSobre real → false): lastSeen sin mover
//  C2  sobre que se descifra con la llave del miembro pero con firma mala (onSobre real → false): lastSeen sin mover
//  C3  sobre que se abre y verifica (onSobre → true): lastSeen avanza (acotado a ahora)
// Base (fd2fafa): C1 y C2 en rojo.
// Uso: node grupocursor.js [dir_build]
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { importSrc, buildDir } = require('./srcmod');

const deps = path.join(__dirname, '.deps/node_modules');
(async () => {
  const r = { prueba: 'grupocursor', build: path.basename(buildDir) };
  global.window = global;
  const { NetLink } = await importSrc('net/net_link.js');
  const { groupSobreMethods } = await importSrc('ui/group_sobre.js');
  const sec = await import(pathToFileURL(path.join(deps, '@noble/curves/secp256k1.js')).href);
  const sha = await import(pathToFileURL(path.join(deps, '@noble/hashes/sha2.js')).href);
  const ut = await import(pathToFileURL(path.join(deps, '@noble/hashes/utils.js')).href);
  const { p256 } = await import(pathToFileURL(path.join(deps, '@noble/curves/nist.js')).href);
  const ME = 'nxa0000001', FROM = 'nxb0000002', GID = 'gr0000abcd';
  const k = Buffer.from(Array.from({ length: 32 }, (_, i) => i + 1)).toString('base64'); // llave de remitente de FROM (la tengo)
  // El grupo, como lo ve group_sobre.onSobre (real): soy miembro, tengo la llave de FROM y su clave de firma
  const pkFrom = Buffer.from(p256.getPublicKey(p256.utils.randomSecretKey(), false)).toString('base64');
  let hora = 0, abre = null; // null: onSobre real; true: un sobre que se abre y verifica
  const gs = Object.assign({}, groupSobreMethods, {
    ble: { _onNetPayload() {} },
    get: (g) => (g === GID ? { id: GID, rk: { [FROM]: [k] } } : null),
    _me: () => ME, _isMember: () => true, _keyOf: () => pkFrom,
  });
  const groups = { onSobre: (g, b64, from, tn) => (hora = tn && tn.rx, abre === true ? Promise.resolve(true) : gs.onSobre(g, b64, from)) };
  const net = new NetLink({ localNexoId: ME, groups });
  net._saveState = () => {};
  const sk = sec.schnorr.utils.randomSecretKey(), pub = ut.bytesToHex(sec.schnorr.getPublicKey(sk));
  const tag = ut.bytesToHex(sec.schnorr.getPublicKey(sec.schnorr.utils.randomSecretKey()));
  net.grpTags = new Map([[tag, GID]]); net.grpTagFrom = new Map([[tag, FROM]]);
  const mkEv = (content) => {
    const createdAt = Math.floor(Date.now() / 1000), tags = [['p', tag]];
    const id = ut.bytesToHex(sha.sha256(new TextEncoder().encode(JSON.stringify([0, pub, createdAt, 1059, tags, content]))));
    return { id, pubkey: pub, created_at: createdAt, kind: 1059, tags, content, sig: ut.bytesToHex(sec.schnorr.sign(ut.hexToBytes(id), sk)) };
  };
  const antes = Date.now() - 3600000;
  // C1: contenido que no se abre
  net.state.lastSeen = antes;
  await net._onEvent(mkEv(Buffer.from(Array.from({ length: 80 }, () => Math.floor(Math.random() * 256))).toString('base64')));
  r.C1_lastSeen_sin_mover = net.state.lastSeen === antes;
  // C2: se descifra con la llave de FROM, pero la firma no cuadra
  const inner = { v: 1, g: GID, f: FROM, i: 'gm1234abcd', e: JSON.stringify({ type: 'chat', from: FROM, payload: { text: JSON.stringify({ type: 'nexo_grp', g: GID, t: 'x' }) } }), sg: Buffer.alloc(64, 7).toString('base64') };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64'), 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('NEXO-GRP|' + GID) }, key, new TextEncoder().encode(JSON.stringify(inner))));
  const all = new Uint8Array(12 + ct.length); all.set(iv, 0); all.set(ct, 12);
  net.state.lastSeen = antes;
  await net._onEvent(mkEv(Buffer.from(all).toString('base64')));
  r.C2_lastSeen_sin_mover = net.state.lastSeen === antes;
  // C3: uno que se abre y verifica
  abre = true; net.state.lastSeen = antes;
  await net._onEvent(mkEv('bueno' + Date.now()), undefined, { at: antes, rx: 1798268416000 }); // F-201: y con la hora en que lo recibió el teléfono
  r.C4_con_su_hora = hora === 1798268416000;
  r.C3_lastSeen_avanza = net.state.lastSeen > antes && net.state.lastSeen <= Date.now();
  r.resultado = r.C1_lastSeen_sin_mover && r.C2_lastSeen_sin_mover && r.C3_lastSeen_avanza && r.C4_con_su_hora ? 'OK' : 'FALLO';
  console.log('GRUPOCURSOR ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GRUPOCURSOR ' + JSON.stringify({ prueba: 'grupocursor', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
