// Diag. 04-12 14:21 (3 archivos al S23 sin internet): el cuadre de archivos decía «A MEDIAS ⚠ 95 %» aunque los tres SÍ estaban en el
// buzón (✓ «sent» 11:01). PORQUÉ: diag_cuadre solo oía nexo:ble:fileProgress, que en el buzón llega a 95 % y nunca trae el ✓; el ✓
// (custodia del buzón/puente) llega por _dispatchStatus → cuadreStatus. Ahora: el ✓ de un archivo lo cierra como «en el buzón/puente,
// esperando al contacto» (sin ⚠) y la ✓✓ posterior se apunta también. Uso: node cuadrebuzon.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'cuadrebuzon' };
  const store = {}; const ls = [];
  global.window = global; global.CustomEvent = function (n, o) { this.type = n; this.detail = o && o.detail; };
  global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  global.window.addEventListener = (n, f) => { ls.push([n, f]); }; global.window.dispatchEvent = () => true;
  const C = await importSrc('ui/diag_cuadre.js');
  C._cuadreReset(); C.cuadreInit();
  const fp = (d) => ls.filter((x) => x[0] === 'nexo:ble:fileProgress').forEach((x) => x[1]({ detail: d }));
  const realNow = Date.now; let t = realNow();
  Date.now = () => t;
  // archivo al buzón: sale, progreso hasta 95 %, ✓ del buzón
  C.cuadreSent('nxaaaaaaaa', 'file_1', 'internet');
  fp({ fileId: 'file_1', direction: 'out', status: 'sending', percent: 0 });
  fp({ fileId: 'file_1', direction: 'out', status: 'sending', percent: 95 });
  C.cuadreStatus('file_1', 'sent');
  t += 3 * 3600000; // 3 h después, sin ✓✓
  let L = C.cuadreFileLines().join('\n');
  r.buzon_sin_a_medias = !/A MEDIAS/.test(L) && /✓ en el buzón\/puente/.test(L) && /esperando al contacto/.test(L);
  // llega la ✓✓: se apunta
  C.cuadreStatus('file_1', 'delivered');
  L = C.cuadreFileLines().join('\n');
  r.dobleck_tras_buzon = /✓✓ \d\d:\d\d/.test(L) && /✓ en el buzón\/puente/.test(L) && !/esperando al contacto/.test(L);
  // contraprueba: un archivo realmente atascado (sin ✓) sigue en A MEDIAS ⚠
  C.cuadreSent('nxbbbbbbbb', 'file_2', 'bluetooth');
  fp({ fileId: 'file_2', direction: 'out', status: 'sending', percent: 40 });
  t += 20 * 60000;
  L = C.cuadreFileLines().join('\n');
  r.atasco_real_sigue = /file_2 → nxbbbbbbbb: .*A MEDIAS ⚠ 40 %/.test(L);
  // un archivo por BT directo: ✓✓ sin pasar por buzón
  C.cuadreSent('nxcccccccc', 'file_3', 'bluetooth');
  fp({ fileId: 'file_3', direction: 'out', status: 'sending', percent: 10 });
  fp({ fileId: 'file_3', direction: 'out', status: 'delivered', percent: 100 });
  L = C.cuadreFileLines().join('\n');
  r.directo_dobleck = /file_3 → nxcccccccc: .*✓✓ \d\d:\d\d/.test(L) && !/file_3 → nxcccccccc: .*buzón/.test(L);
  Date.now = realNow;
  r.resultado = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CUADREBUZON ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CUADREBUZON ' + JSON.stringify({ prueba: 'cuadrebuzon', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
