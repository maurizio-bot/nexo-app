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
  // 06-12 (diag. manual S24 3226 19:05: «459edbz5 → grupo «Email» (26) por sin camino · A MEDIAS ⚠ 95 % hace 264 min» con el
  // registro «[BLOB] gm… confirmado por …; faltan 20»): un adjunto de GRUPO sube una vez al buzón (95 %) y su estado sale por
  // nexo:groups:status (el mejor común de los miembros), que el cuadre no oía → quedaba «A MEDIAS» para siempre.
  const gs = (d) => ls.filter((x) => x[0] === 'nexo:groups:status').forEach((x) => x[1]({ detail: d }));
  fp({ fileId: 'gm1796503254459edbz5', direction: 'out', status: 'sending', percent: 0 });
  fp({ fileId: 'gm1796503254459edbz5', direction: 'out', status: 'sending', percent: 95 });
  const per = {}; for (let i = 0; i < 26; i++) per['nx' + String(i).padStart(8, '0')] = i < 6 ? 'delivered' : 'sent';
  gs({ msgId: 'gm1796503254459edbz5', gid: 'grgggggggg', status: 'sent', per });
  t += 4 * 3600000;
  L = C.cuadreFileLines().join('\n');
  r.grupo_sin_a_medias = /459edbz5 → .*✓ en el buzón\/puente/.test(L) && !/459edbz5 → .*A MEDIAS/.test(L) && /459edbz5 → .*✓✓ de 6\/26 miembros/.test(L);
  Object.keys(per).forEach((k) => { per[k] = 'delivered'; });
  gs({ msgId: 'gm1796503254459edbz5', gid: 'grgggggggg', status: 'delivered', per });
  L = C.cuadreFileLines().join('\n');
  r.grupo_dobleck_todos = /459edbz5 → .*✓✓ \d\d:\d\d/.test(L) && /459edbz5 → .*26\/26/.test(L) && !/459edbz5 → .*esperando/.test(L);
  // contraprueba: un adjunto de grupo que NO salió para nadie (sin estado ✓) sigue A MEDIAS ⚠; y el estado de un TEXTO de grupo no crea filas
  fp({ fileId: 'gm1796503999aaaaaaaa', direction: 'out', status: 'sending', percent: 95 });
  gs({ msgId: 'gm1796503999aaaaaaaa', gid: 'grgggggggg', status: 'pending', per: { nx00000001: 'pending' } });
  gs({ msgId: 'gm1796504000texto001', gid: 'grgggggggg', status: 'sent', per: { nx00000001: 'sent' } });
  t += 20 * 60000;
  L = C.cuadreFileLines().join('\n');
  r.grupo_atasco_real_sigue = /aaaaaaaa → .*A MEDIAS ⚠ 95 %/.test(L) && !/texto001/.test(L);
  // 06-12 (diag. manual S24 3226: «repetidos descartados 16» sin más): el cuadre dice por qué camino llegaron los repetidos
  C.cuadreRx('nxdddddddd', 'internet', false, false);
  C.cuadreRx('nxdddddddd', 'internet', true, false); C.cuadreRx('nxdddddddd', 'internet', true, false); C.cuadreRx('nxdddddddd', 'bluetooth', true, false);
  const LC = C.cuadreLines().lines.join('\n');
  r.repetidos_por_camino = /nxdddddddd: .*repetidos descartados 3 \(internet 2, BT 1\)/.test(LC);
  Date.now = realNow;
  r.resultado = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CUADREBUZON ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CUADREBUZON ' + JSON.stringify({ prueba: 'cuadrebuzon', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
