// 13-12 (orden del coordinador 15:05, diagnóstico 13:46 nx1e50c95d; diseño APROBADO 15:33): 9 archivos «A MEDIAS ⚠» de 8 a 64 h que
// ni se reanudan ni se cierran. Causa raíz: la fila de archivo del cuadre (diag_cuadre `fx`) solo se cierra por EVENTOS sueltos
// (fileProgress, cuadreStatus); `_fileIds` vive en memoria (tras reiniciar la app el ✓ del buzón ya no la cierra), `open` se poda
// (OPEN_MAX/OPEN_DAYS) y entonces la ✓✓ tampoco, borrar o cancelar el mensaje nunca la cierra y la fila no envejece. Como los libros de
// envío (Signal outbox, Briar), el estado sale del mensaje GUARDADO: antes de armar el informe cada fila sin cierre se cuadra con el
// almacén. El diagnóstico solo LEE (condición 3 de la revisora): la reanudación la hace la capa de envío (relebt.js R4).
// A1: archivo entregado tras reiniciar la app (sin evento) → hoy «A MEDIAS»; debe decir ✓✓.
// A2: mensaje borrado → hoy «A MEDIAS»; debe salir como cancelado (sin ⚠).
// A3: fila de ayer (26 h) con el mensaje ✓ en el buzón → hoy «A MEDIAS»; debe decir «✓ en el buzón/puente».
// A4: con `open` podado (OPEN_DAYS) y la ✓✓ por cuadreStatus → hoy no la cierra; con el almacén sí.
// C1 (contraprueba): pendiente real sin camino → no se cierra: dice que espera, sin «A MEDIAS ⚠» falso de transporte… pero sigue visible.
// C2 (contraprueba): enviándose de verdad (almacén 'sending', < 10 min) → «en curso».
// Uso: node amedias.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'amedias' };
  const store = {}; const ls = [];
  global.window = global; global.CustomEvent = function (n, o) { this.type = n; this.detail = o && o.detail; };
  global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  global.window.addEventListener = (n, f) => { ls.push([n, f]); }; global.window.dispatchEvent = () => true;
  // El almacén (lo único que manda): nx → [mensajes]
  const vault = {};
  global.vaultLoadMessages = (nx) => Promise.resolve((vault[nx] || []).slice());
  const put = (nx, id, status, extra) => { (vault[nx] = vault[nx] || []).push(Object.assign({ msgId: id, messageId: id, _own: true, status, timestamp: Date.now(), attachmentType: 'file', attachmentMeta: { name: id + '.bin', size: 300000 } }, extra || {})); };
  const C = await importSrc('ui/diag_cuadre.js');
  C._cuadreReset(); C.cuadreInit();
  const fp = (d) => ls.filter((x) => x[0] === 'nexo:ble:fileProgress').forEach((x) => x[1]({ detail: d }));
  const realNow = Date.now; let t = realNow() - 75 * 3600000;
  Date.now = () => t;
  const start = (nx, id, pct) => { C.cuadreSent(nx, id, 'bluetooth'); fp({ fileId: id, direction: 'out', status: 'sending', percent: 0 }); fp({ fileId: id, direction: 'out', status: 'sending', percent: pct }); };
  // A4 primero (el más viejo): sale hace 75 h; su `open` se poda a los 3 días
  start('nxdddddddd', 'file_d', 60);
  t += 11 * 3600000; // hace 64 h
  start('nxaaaaaaaa', 'file_a', 40);
  start('nxbbbbbbbb', 'file_b', 20);
  t += 38 * 3600000; // hace 26 h
  start('nxcccccccc', 'file_c', 95);
  start('nxeeeeeeee', 'file_e', 30);
  // C3 (b, 14-12): fila huérfana «A MEDIAS 1 %» sin nx (progreso sin cuadreSent ni chat conocido) hace 26 h
  fp({ fileId: 'file_g', direction: 'out', status: 'sending', percent: 1 });
  t = realNow() - 5 * 60000;
  start('nxffffffff', 'file_f', 10);
  t = realNow(); // pasaron días: `open` de file_d (75 h > OPEN_DAYS) ya podado
  // El almacén dice la verdad de cada uno
  put('nxaaaaaaaa', 'file_a', 'delivered');            // A1: entregado tras reiniciar (sin evento)
  /* file_b: borrado del chat */                        // A2
  put('nxcccccccc', 'file_c', 'sent');                 // A3: ✓ del buzón
  put('nxdddddddd', 'file_d', 'read');                 // A4: leído, con `open` ya podado
  C.cuadreStatus('file_d', 'read');
  put('nxeeeeeeee', 'file_e', 'pending');              // C1: pendiente de verdad, sin camino
  put('nxffffffff', 'file_f', 'sending', { timestamp: realNow() - 5 * 60000 }); // C2
  // Lo que arma el informe: cuadrar con el almacén (si existe) y leer las líneas
  if (typeof C.cuadreCuadrarArchivos === 'function') await C.cuadreCuadrarArchivos();
  const L = C.cuadreFileLines().join('\n');
  const line = (id) => (L.split('\n').find((x) => x.indexOf(id.slice(-8)) >= 0) || '');
  r.A1_entregado_dice_doble = /✓✓/.test(line('file_a')) && !/A MEDIAS/.test(line('file_a'));
  r.A2_borrado_no_a_medias = !/A MEDIAS/.test(line('file_b'));
  r.A3_buzon_de_ayer = /✓ en el buzón\/puente/.test(line('file_c')) && !/A MEDIAS/.test(line('file_c'));
  r.A4_open_podado_doble = /✓✓/.test(line('file_d')) && !/A MEDIAS/.test(line('file_d'));
  r.C1_pendiente_sigue_visible = line('file_e') !== '' && !/✓/.test(line('file_e')) && /espera/.test(line('file_e'));
  r.C2_en_curso = /en curso 10 %/.test(line('file_f'));
  r.C3_huerfana_no_a_medias = /sin chat/.test(line('file_g')) && !/A MEDIAS/.test(line('file_g'));
  // (c, 14-12): el ✓✓ que llega por el almacén o por cuadreStatus también cierra la etapa del archivo (líneas ARCH)
  const E = await importSrc('core/ruta/etapas_archivo.js');
  const ea = E.resumen('file_a'), ed = E.resumen('file_d');
  r.C4_etapa_cerrada_por_almacen = !!ea && ea.pct === 100;
  r.C5_etapa_cerrada_por_status = !!ed && ed.pct === 100;
  r.ningun_a_medias_falso = !/A MEDIAS/.test(L);
  r.lineas = L.split('\n');
  Date.now = realNow;
  r.resultado = Object.keys(r).filter((k) => /^(A\d|C\d|ningun)/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('AMEDIAS ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('AMEDIAS ' + JSON.stringify({ prueba: 'amedias', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
