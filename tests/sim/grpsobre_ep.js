// S13 P-7 (PRUEBA_DESTRUCTIVA_3341, diseño APR 15-12 21:24): la llave de remitente ANTERIOR ya no vale para siempre. Se decide por la época y
// el ts FIRMADO del sobre (no por mi reloj): un sobre mandado antes de la rotación abre aunque llegue 30 h tarde del buzón (app cerrada);
// uno con ts posterior a rotación + 6 h no; sin ts (build vieja) vale 6 h desde que vi la llave nueva; el expulsado pierde sus llaves.
'use strict';
const { webcrypto } = require('crypto');
if (!global.crypto) global.crypto = webcrypto;
if (typeof global.btoa !== 'function') global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
if (typeof global.atob !== 'function') global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
global.window = { dispatchEvent() {}, addEventListener() {} };
// src/ importa @noble: se resuelve desde tests/sim/.deps (preflight.js lo instala igual en zona y en el CI)
const path = require('path'), { pathToFileURL } = require('url'), mod = require('module');
const deps = pathToFileURL(path.join(__dirname, '.deps', 'x.js')).href;
mod.register('data:text/javascript,' + encodeURIComponent('export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(/^[@a-z]/.test(s))return n(s,{...c,parentURL:' + JSON.stringify(deps) + '});throw e}}'));
(async () => {
  const { groupSobreMethods: M } = await import('../../src/ui/group_sobre.js');
  const H = 3600000, now = Date.now(), r = {};
  const K = (c) => Buffer.alloc(32, c).toString('base64');
  const mem = new Set(['nxaaaaaaaa']);
  const o = Object.assign({}, M, { _isMember: (g, nx) => mem.has(nx), _me: () => 'nxmmmmmmmm' });
  // B (nxaaaaaaaa) rotó hace 20 h; yo vi la nueva hace 20 h
  const g = { rk: { nxaaaaaaaa: [K(2), K(1)], nxzzzzzzzz: [K(3)] }, rkm: { nxaaaaaaaa: { ep: 2, rot: now - 20 * H, at: now - 20 * H }, nxzzzzzzzz: { ep: 1, rot: now, at: now } } };
  r.P1_actual_siempre = o._prevOk(g, 'nxaaaaaaaa', 0, { gts: now }) === true;
  r.P2_vieja_ts_antes_de_rotar_llega_tarde = o._prevOk(g, 'nxaaaaaaaa', 1, { gts: now - 50 * H }) === true; // llega 30 h tarde del buzón: abre
  r.P3_vieja_ts_tras_rotar_mas_6h_no = o._prevOk(g, 'nxaaaaaaaa', 1, { gts: now - 20 * H + 6 * H + 1000 }) === false;
  r.P4_vieja_ts_tras_rotar_menos_6h_si = o._prevOk(g, 'nxaaaaaaaa', 1, { gts: now - 20 * H + 5 * H }) === true;
  r.P5_sin_ts_pasadas_6h_no = o._prevOk(g, 'nxaaaaaaaa', 1, {}) === false;
  const g2 = { rk: { nxaaaaaaaa: [K(2), K(1)] }, rkm: { nxaaaaaaaa: { ep: 2, rot: now - 1 * H, at: now - 1 * H } } };
  r.P6_sin_ts_dentro_de_6h_si = o._prevOk(g2, 'nxaaaaaaaa', 1, {}) === true;
  r.P7_sin_epoca_guardada_como_antes = o._prevOk({ rk: {} }, 'nxaaaaaaaa', 1, {}) === true;
  r.P8_expulsado_pierde_llaves = o._rkPrune(g) === true && !g.rk.nxzzzzzzzz && !g.rkm.nxzzzzzzzz && !!g.rk.nxaaaaaaaa;
  // época y ts de la rotación propia
  const gm = { id: 'g1', members: ['nxmmmmmmmm', 'nxaaaaaaaa'] }; o._memList = () => ['nxmmmmmmmm', 'nxaaaaaaaa'];
  const s1 = o._skMine(gm); gm.s = null; o._memHash = () => 'otra'; const s2 = o._skMine(gm);
  r.P9_epoca_sube = s1.ep === 1 && s2.ep === 2 && s2.ts >= s1.ts && s1.k !== s2.k;
  // recepción: la llave nueva guarda época y momento del remitente
  const gr = { rk: {}, rkm: {} }; o._sobreTick = () => {};
  o._sobreRx(gr, 'nxaaaaaaaa', { gk: K(5), ge: 4, gr: now - 3 * H });
  r.P10_rx_guarda_epoca = gr.rkm.nxaaaaaaaa && gr.rkm.nxaaaaaaaa.ep === 4 && gr.rkm.nxaaaaaaaa.rot === now - 3 * H;
  // validador g2/g3/g1
  const gg = { rk: { nxaaaaaaaa: [K(7), K(6)] }, rkm: { nxaaaaaaaa: { ep: 5, rot: now - 2 * H, at: now - 2 * H } } };
  o._sobreRx(gg, 'nxaaaaaaaa', { gk: K(1), ge: 3, gr: now - 9 * H });
  r.P11_epoca_menor_no_se_reinstala = gg.rk.nxaaaaaaaa[0] === K(7) && gg.rkm.nxaaaaaaaa.ep === 5;
  o._sobreRx(gg, 'nxaaaaaaaa', { gk: K(8), ge: 1, gr: now - 1 * H }); // el remitente reinstaló: época 1 pero rotación más nueva
  r.P12_reinstalado_entra = gg.rk.nxaaaaaaaa[0] === K(8) && gg.rkm.nxaaaaaaaa.ep === 1;
  o._sobreRx(gg, 'nxaaaaaaaa', { gk: K(9), ge: 9, gr: now - 1 * H }); // salto hacia arriba vale
  r.P13_salto_arriba_vale = gg.rk.nxaaaaaaaa[0] === K(9) && gg.rkm.nxaaaaaaaa.ep === 9;
  r.P14_ts_futuro_no = o._prevOk(g2, 'nxaaaaaaaa', 1, { gts: now + 11 * 60000 }) === false && o._prevOk(g2, 'nxaaaaaaaa', 0, { gts: now }) === true;
  const gk2 = { id: 'g2', members: ['nxmmmmmmmm', 'nxaaaaaaaa'], sk: s2, skOk: {} };
  r.P15_kick_sin_llave_nueva_al_expulsado = o._sobreFields(gk2, {}, ['nxexpulsado']) === '' ; // a quien ya no está en la lista no le va la llave nueva
  // e2e de onSobre con un sobre REAL (AES-GCM + firma p256): usedJ/_prevOk cableados
  const { p256 } = await import('@noble/curves/nist.js');
  const b64 = (u) => Buffer.from(u).toString('base64');
  const priv = p256.utils.randomSecretKey ? p256.utils.randomSecretKey() : p256.utils.randomPrivateKey();
  const pk = b64(p256.getPublicKey(priv, false));
  const GID = 'nxgggggggg', FROM = 'nxaaaaaaaa';
  const got = []; let hora = 0;
  const sob = (keyc, gts, id) => {
    const env = { type: 'chat', from: FROM, payload: { text: JSON.stringify({ type: 'nexo_grp', g: GID }) } }; if (gts) env.gts = gts;
    const e = JSON.stringify(env), sg = p256.sign(new TextEncoder().encode('nexo-gsobre-1|' + GID + '|' + FROM + '|' + id + '|' + e), priv);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.importKey('raw', Buffer.alloc(32, keyc), 'AES-GCM', false, ['encrypt']).then((k) => crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('NEXO-GRP|' + GID) }, k, new TextEncoder().encode(JSON.stringify({ v: 1, g: GID, f: FROM, i: id, e, sg: b64(sg) })))).then((ct) => b64(Buffer.concat([iv, Buffer.from(ct)])));
  };
  const GE = { id: GID, rk: { [FROM]: [K(2), K(1)] }, rkm: { [FROM]: { ep: 2, rot: now - 20 * H, at: now - 20 * H } } };
  const oo = Object.assign({}, M, { _me: () => 'nxmmmmmmmm', get: () => GE, _isMember: () => true, _keyOf: () => pk, _save() {}, ble: { _onNetPayload: (f, j, g, tn) => { got.push(j); hora = tn && tn.rx; } } });
  const abre = async (kc, gts, id) => { const n = got.length; const ok = await oo.onSobre(GID, await sob(kc, gts, id), FROM); return ok === true && got.length === n + 1; };
  r.E1_actual_abre = await abre(2, now, 'gmaaaaaa01');
  r.E2_anterior_ts_previo_abre_aunque_tarde = await abre(1, now - 50 * H, 'gmaaaaaa02');
  r.E3_anterior_ts_pasada_ventana_no = !(await abre(1, now - 20 * H + 6 * H + 5000, 'gmaaaaaa03'));
  r.E4_anterior_sin_ts_pasadas_6h_no = !(await abre(1, 0, 'gmaaaaaa04'));
  GE.rkm[FROM].at = now - 1 * H;
  r.E5_anterior_sin_ts_dentro_de_6h_abre = await abre(1, 0, 'gmaaaaaa05');
  GE.rkm = {}; // datos de antes de P-7: la ventana empieza al verla
  r.E6_legado_sin_rkm_abre_y_siembra = (await abre(1, 0, 'gmaaaaaa06')) && !!GE.rkm[FROM] && GE.rkm[FROM].at > now - 5000;
  // F-201: la hora en que lo recibió el teléfono llega con el sobre, también si esperó la clave de quien lo firma
  await oo.onSobre(GID, await sob(2, now, 'gmaaaaaa07'), FROM, { rx: now - 7 }); r.E7_con_la_hora_del_telefono = hora === now - 7;
  const cl = (await import('../../src/ui/group_claves.js')).groupClavesMethods, sin = Object.assign({}, cl, oo, { _keyOf: () => null, pideClavesPronto() {} }); hora = 0;
  await sin.onSobre(GID, await sob(2, now, 'gmaaaaaa08'), FROM, { rx: now - 8 }); sin._keyOf = () => pk; sin._sobresYa(FROM); await new Promise((z) => setTimeout(z, 200)); r.E8_y_tras_esperar_la_clave = hora === now - 8;
  r.resultado = Object.keys(r).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('GRPSOBRE_EP ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GRPSOBRE_EP ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
