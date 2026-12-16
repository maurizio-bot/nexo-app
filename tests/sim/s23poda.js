// S23 (E-11 bandeja, 3464): con la bandeja llena, las solicitudes simples viejas caen primero; invitaciones (inv) y aceptaciones (acc) se quedan.
//  P1 30 simples nuevas + 25 inv/acc viejas + 30 simples viejas (85) → 60 con TODAS las inv/acc · P2 las que caen son las simples más viejas
//  P3 más de 60 inv/acc: caen las inv/acc más viejas, ninguna simple se queda sola · P4 bajo el tope no toca nada · P5 _reqSave de nexo_req_in lo usa
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 's23poda' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const { podarBandeja } = await importSrc('ui/req_poda.js');
  const mk = (id, o) => Object.assign({ id: 'nx' + String(id).padStart(8, '0'), inv: false, acc: false }, o || {});
  const nuevas = Array.from({ length: 30 }, (_, i) => mk(i)), viejasIA = Array.from({ length: 25 }, (_, i) => mk(100 + i, i % 2 ? { inv: true } : { acc: true })), viejas = Array.from({ length: 30 }, (_, i) => mk(200 + i));
  const out = podarBandeja(nuevas.concat(viejasIA, viejas), 60);
  ok('P1_todas_inv_acc_y_60', out.length === 60 && viejasIA.every((x) => out.includes(x)), 'n=' + out.length);
  ok('P2_caen_las_simples_mas_viejas', nuevas.every((x) => out.includes(x)) && viejas.filter((x) => out.includes(x)).length === 5 && out.includes(viejas[0]) && !out.includes(viejas[29]));
  const muchas = Array.from({ length: 70 }, (_, i) => mk(300 + i, { inv: true }));
  const o3 = podarBandeja([mk(1)].concat(muchas), 60);
  ok('P3_solo_inv_acc_de_sobra_caen_las_mas_viejas', o3.length === 60 && !o3.some((x) => !x.inv && !x.acc) && o3.includes(muchas[0]) && !o3.includes(muchas[69]));
  const corto = [mk(1), mk(2, { inv: true })];
  ok('P4_bajo_el_tope_igual', podarBandeja(corto, 60) === corto);
  ok('P5_reqSave_lo_usa', /key === 'nexo_req_in' \? podarBandeja\(arr, 60\)/.test(fs.readFileSync(path.resolve(__dirname, '..', '..', 'src', 'ui', 'ble_links.js'), 'utf8')));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('S23PODA ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
