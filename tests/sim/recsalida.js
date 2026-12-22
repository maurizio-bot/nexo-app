// R-10 w1 (validador 15-12 12:35, PAREJAS P1·S1): con el tope de candidatos de recuperación Fénix lleno, NO se protege un candidato por el nº de claves que
// citan su pz (el atacante las fabrica gratis: 2 claves con su pz falsa + repetir el (g, idx) de la pieza real dejaban a la real como la única que salía).
// Con ancla en persona: sale primero la de pz ajena y las de la pz del ancla nunca salen por red; sin ancla: sale la más nueva de un (g, idx) repetido.
'use strict';
const path = require('path'), mod = require('module'), { pathToFileURL } = require('url');
const deps = pathToFileURL(path.join(__dirname, '.deps', 'x.js')).href;
mod.register('data:text/javascript,' + encodeURIComponent('export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(/^[@a-z]/.test(s))return n(s,{...c,parentURL:' + JSON.stringify(deps) + '});throw e}}'));
global.window = global.window || { dispatchEvent() {} };
(async () => {
  const { recElegirSalida: E } = await import('../../src/fenix/fenix_rec.js');
  const r = {}, pz = (s) => ({ s: s, i: 'i1' });
  const c = (q, idx, s, at, net) => ({ q: q, g: 'G', idx: idx, pz: pz(s), at: at, net: net !== false, f: 0 });
  // sin ancla: la real (la más antigua, idx 5, pz real) + 2 claves del atacante con la MISMA pz falsa, una repitiendo idx 5, y relleno
  const pcs = { real: c('guardianReal', 5, 'real', 100), a1: c('atkA', 5, 'falsa', 300), a2: c('atkB', 7, 'falsa', 310), a3: c('atkA', 8, 'falsa', 320) };
  r.W1_sin_ancla_no_sale_la_real = E(pcs, {}, null) === 'a1'; // la repetida más nueva: el atacante, no la real
  r.W1_sin_ancla_solo_repetidos = E({ x: c('p', 1, 'a', 1), y: c('q', 2, 'b', 2) }, {}, null) === null;
  // con ancla (pz real): sale una de pz ajena; la que coincide con el ancla no sale aunque sea la única repetida
  const ancla = { pz: pz('real'), kb: 'x' };
  r.W1_ancla_sale_la_ajena = E(pcs, {}, ancla) === 'a3'; // la más nueva de las ajenas
  r.W1_ancla_real_nunca_sale = E({ real: c('guardianReal', 5, 'real', 100), r2: c('otraClave', 5, 'real', 200) }, {}, ancla) === null;
  r.W1_ancla_sin_pz_sale = E({ n: Object.assign(c('z', 1, 'x', 5), { pz: undefined }) }, {}, ancla) === 'n';
  r.W1_de_cerca_nunca_sale = E({ a: c('cer', 5, 'falsa', 900), b: c('atk', 5, 'falsa', 800) }, { cer: 1 }, null) === 'b';
  r.W1_solo_red = E({ a: c('c1', 5, 'falsa', 900, false), b: c('c2', 5, 'falsa', 800, false) }, {}, null) === null;
  // SEG-M3: con varias anclas, si todo lo de red cita la sal de alguna, sale lo más nuevo de la más citada (llena el tope); con pocas, nada
  const lleno = { real: c('guardianReal', 5, 'real', 1) }; for (let i = 0; i < 63; i++) lleno['f' + i] = c('k' + i, i, 'falsa', 10 + i);
  r.W2_lleno_de_una_ancla_sale_la_mas_nueva = E(lleno, {}, [ancla, { pz: pz('falsa') }]) === 'f62';
  r.W2_varias_anclas_sale_la_ajena = E(pcs, {}, [ancla, { pz: pz('otra') }]) === 'a3';
  r.resultado = Object.keys(r).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('RECSALIDA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('RECSALIDA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
