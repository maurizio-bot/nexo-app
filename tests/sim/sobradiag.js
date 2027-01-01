// F-287 (dueño 31-12 y 1-01: «que ya no hagan falsas alarmas y actualizados con lo que sí se ocupa y lo que no»). Pura, sin navegador.
//  S1  contactos sin nada que contar, archivos y mensajes que llegaron bien, contactos lejanos y cierres normales se juntan en una cuenta cada uno
//  S2  lo que sirve se queda entero: lo que no cuadra, lo pendiente, lo lento, lo fallado, quien tiene camino o se le oyó, los cierres con problema
//  S3  el registro de la sesión no se toca, y pasarlo dos veces no cambia nada
//  S4  «hueco» (sin camino con algo en cola) solo la primera hora: un contacto que lleva horas lejos no es una anomalía
// Uso: node sobradiag.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'sobradiag' }, fallos = [], ok = (k, v, i) => { r[k] = !!v; if (!v) fallos.push(k + ' ' + String(i == null ? '' : i).slice(0, 400)); };
  try {
    const { sinSobra } = await importSrc('core/diag/sobra.js'), { anomalias } = await importSrc('core/ruta/diag_v2.js');
    const bien = (i) => '  aaaaaa' + String(i).padStart(2, '0') + ' → …c95d (S23) (camino al mandar internet): 19:31:49 sending/internet → 19:31:49 sent → 19:31:51 delivered';
    const cierre = (i) => '  2' + i + '-12 19:20 actualización de la app (a la vista) — stop com.nexo.app';
    const malas = ['  ⇄ …k8bv (Katy): salieron 0 · ✓✓ 0 · llegaron 0 · repetidos descartados 2 (BT 2)', '  ⇄ …b010 (serena): salieron 0 · ✓✓ 0 · llegaron 0', '     ≠ 30-12 12:20 el otro 1 que aquí no cuentan: 1 no están en este teléfono [4b4471e9]',
      '  ⇄ …705b (L): salieron 0 · ✓✓ 0 · llegaron 0', '     ⏳ abc123, desde hace 4 h', '  ⇄ …x5lf (A): salieron 3 · ✓✓ 3 · llegaron 1',
      '  192w7cke → …dbfe (As): 15:00 por internet · A MEDIAS ⚠ 40 % hace 20 min', '  0qpm8_hd → …b010 (serena): 14:05 por sin camino · ✓ en el buzón/puente 14:07 (100 s) · ✓✓ 14:07 (100 s)',
      '  …c95d (S23): camino none · internet fuera, oído hace 5819 s · se le busca · build 4029', '  …6482 (Y): camino lan · build 4025', '  …707a (J): camino none · fallos BT 24 h: APP_CALLA ×4 · build 1',
      '  bbbbbbbb → …c95d (S23) (camino al mandar internet): 19:31:49 sending/internet → 19:31:49 sent', '  cccccccc → …c95d (S23) (camino al mandar bluetooth): 19:31:49 sent → 19:33:49 delivered  [LENTO]'];
    const t = ['NEXO diagnóstico x', 'Build: 4029', '', '===== ESTADO (02:36:37 hora local) =====', 'CUADRE DE HOY (todo cuadra):', malas[0],
      '  ⇄ …f54e (R): salieron 0 · ✓✓ 0 · llegaron 0', '     acciones ocultas (reacciones y demás): salieron 0 · ✓✓ 0 · pendientes 16 (la más vieja 72 h)', '  ⇄ …f4ac (Al): sin fallos', '     acciones ocultas: pendientes 18 (la más vieja 93 h)',
      '  ⇄ …b0fe (E): salieron 0 · ✓✓ 0 · llegaron 0', ...malas.slice(1, 6), 'Archivos de hoy (camino al empezar → al terminar):', malas[6], malas[7], '  796bo3q0 → …x5lf (A): 19:48 por internet · ✓ en el buzón/puente 19:48 (1 s) · ✓✓ 19:48 (2 s)',
      'Contactos (30):', '  …c1ee (Au): camino none · internet fuera · rápidos: ninguno · se le busca · visto 27-11 17:43:57 · build ?', '  …2876 (M): camino none · internet fuera · build 3958', ...malas.slice(8, 11), 'Grupo …hll3: 2 miembro(s) sin clave',
      'Mensajes propios recientes (línea de tiempo):', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(bien), malas[11], malas[12], 'Velocidad de hoy por camino:', '  internet 3 s',
      'Cierres de la app (7 días): 5, ninguno con problema', cierre(1), cierre(2), cierre(3), cierre(4), '  ⚠ 25-12 10:00 fallo (detrás) — x', '', '===== SESIÓN ACTUAL (últimos 30 min) =====', bien(1), '  …c1ee (Au): camino none · build ?'].join('\n');
    const s = sinSobra(t), ls = s.split('\n'), cab = s.slice(0, s.indexOf('===== SESIÓN'));
    ok('S1_cuadre', !/f54e|f4ac|b0fe/.test(cab) && /y 3 contactos sin nada que contar · acciones ocultas que esperan a 2 que no han vuelto \(la más vieja 93 h\)/.test(cab), cab);
    ok('S1_archivos', !/796bo3q0/.test(cab) && /y 1 archivo más, bien y en menos de 30 s/.test(cab));
    ok('S1_contactos', /sin camino y sin señal desde que se abrió la app, 2: …c1ee, …2876/.test(cab) && !/27-11/.test(cab));
    ok('S1_mensajes', (cab.match(/^ {2}aaaaaa/gm) || []).length === 3 && /aaaaaa09/.test(cab) && /y 6 mensajes más, bien/.test(cab));
    ok('S1_cierres', (cab.match(/actualización de la app/g) || []).length === 2 && /21-12/.test(cab) && /y 2 cierres normales más/.test(cab));
    ok('S2_lo_malo_entero', malas.every((x) => ls.includes(x)) && /⚠ 25-12/.test(cab) && /Grupo …hll3/.test(cab) && / internet 3 s/.test(cab), malas.filter((x) => !ls.includes(x)).join('|'));
    ok('S3_registro_intacto', s.slice(s.indexOf('===== SESIÓN')) === t.slice(t.indexOf('===== SESIÓN')));
    ok('S3_dos_veces_igual', sinSobra(s) === s);
    const h = (ms) => anomalias({}, { tipo: 'HUECO', nx: 'nxaaaa0001', sinCaminoMs: ms, cola: 2 }, 1e12).length;
    r.S4 = [h(10000), h(30000), h(3500000), h(5877000), h(65381000)]; ok('S4_hueco', r.S4.join() === '0,1,1,0,0', r.S4);
  } catch (e) { fallos.push(String(e && e.stack || e).slice(0, 300)); }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SOBRADIAG ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
