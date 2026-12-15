// S13 P-7 (PRUEBA_DESTRUCTIVA_3341, diseño APR 15-12 21:24): la llave de remitente ANTERIOR ya no vale para siempre. Se decide por la época y
// el ts FIRMADO del sobre (no por mi reloj): un sobre mandado antes de la rotación abre aunque llegue 30 h tarde del buzón (app cerrada);
// uno con ts posterior a rotación + 6 h no; sin ts (build vieja) vale 6 h desde que vi la llave nueva; el expulsado pierde sus llaves.
'use strict';
const { webcrypto } = require('crypto');
if (!global.crypto) global.crypto = webcrypto;
if (typeof global.btoa !== 'function') global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
if (typeof global.atob !== 'function') global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
global.window = { dispatchEvent() {} };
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
  r.resultado = Object.keys(r).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('GRPSOBRE_EP ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GRPSOBRE_EP ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
