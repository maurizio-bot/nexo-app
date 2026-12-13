// Prueba de «reglas v3» (tests/sim/reglas_v3.js y su uso en los ganchos). Uso: node tests/sim/reglas_v3.test.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reglasv3-'));
process.env.NEXO_SILENCIO_DIR = tmp;
const R = require('./reglas_v3');
const HU = require('./huella');
const fails = []; let n = 0;
const ok = (c, m) => { n++; if (!c) fails.push(m); };
const T0 = Date.parse('2026-12-11T22:00:00Z'), MIN = 60000;
const root = path.join(tmp, 'r'); fs.mkdirSync(path.dirname(HU.SUBIDA(root)), { recursive: true });
const bdir = path.dirname(HU.SUBIDA(root));

// L4: los duros frenan 3 veces seguidas aunque se cierre otra vez; al 4.º pasa y queda el salto
const duro = ['Código sin commit en /x'];
let r = R.decidirCierre(root, { session_id: 's1' }, duro, [], null, T0);
ok(r.code === 2, 'L4: 1.er cierre con un duro frena');
r = R.decidirCierre(root, { session_id: 's1', stop_hook_active: true }, duro, [], null, T0);
ok(r.code === 2 && /freno 2 de 3/.test(r.err), 'L4: el 2.º cierre (stop_hook_active) TAMBIÉN frena (antes pasaba)');
r = R.decidirCierre(root, { session_id: 's1', stop_hook_active: true }, duro, [], null, T0);
ok(r.code === 2, 'L4: 3.er freno');
r = R.decidirCierre(root, { session_id: 's1', stop_hook_active: true }, duro, [], null, T0);
ok(r.code === 0, 'L4: al 4.º deja pasar (nunca atrapa)');
let sal = R.saltosNuevos(root);
ok(sal.length === 1 && sal[0].tipo === 'duro' && /sin commit/.test(sal[0].motivos[0]), 'L4: el salto queda en saltos.log');
ok(R.saltosNuevos(root).length === 0, 'L4: un salto se muestra una sola vez');
// B22 (blando): frena una vez; cerrar igual se apunta como salto «parado»
r = R.decidirCierre(root, { session_id: 's1' }, [], [], 'Hay una espera en curso…', T0);
ok(r.code === 2, 'K1/L4: el aviso B22 frena');
r = R.decidirCierre(root, { session_id: 's1', stop_hook_active: true }, [], [], null, T0);
ok(r.code === 0, 'K1/L4: el 2.º cierre tras B22 pasa (apuntarParado deja el salto)');
R.anotarSalto(root, 's1', 'parado', ['Hay una espera en curso…'], T0); sal = R.saltosNuevos(root);
ok(sal.length === 1 && sal[0].tipo === 'parado', 'K1/L4: el salto «parado» se muestra al entrar');
r = R.decidirCierre(root, { session_id: 's1' }, [], [], null, T0);
ok(r.code === 0 && R.saltosNuevos(root).length === 0, 'L4: sin motivos cierra sin salto');
// Sesión distinta empieza de cero
R.decidirCierre(root, { session_id: 's1' }, duro, [], null, T0);
r = R.decidirCierre(root, { session_id: 's2', stop_hook_active: true }, duro, [], null, T0);
ok(r.code === 2, 'L4: el conteo es por sesión');

// L3: contexto
ok(R.cierreContexto({ tokens: 370000, ahora: T0 }) === null, 'L3: < 380 000 no frena el cierre (B10 avisa)');
ok(/cierra YA/.test(R.cierreContexto({ tokens: 418000, ahora: T0, traspasoAt: null, candadoMio: true }) || ''), 'L3: 418 000 sin TRASPASO frena');
ok(/candado\.js soltar/.test(R.cierreContexto({ tokens: 418000, ahora: T0, traspasoAt: T0 - 5 * MIN, candadoMio: true }) || ''), 'L3: TRASPASO reciente pero candado sin soltar frena');
ok(R.cierreContexto({ tokens: 418000, ahora: T0, traspasoAt: T0 - 5 * MIN, candadoMio: false }) === null, 'L3: TRASPASO reciente y candado suelto: cierra');
ok(R.cierreContexto({ tokens: 418000, ahora: T0, traspasoAt: T0 - 50 * MIN, candadoMio: false }) !== null, 'L3: TRASPASO viejo (> 30 min) no cuenta');
ok(R.empiezaTrabajo('node tests/sim/candado.js tomar', 360000) && R.empiezaTrabajo('git worktree add ../wt -b x', 360000) && R.empiezaTrabajo('git checkout -b nuevo', 360000), 'L3: > 350 000 niega empezar trabajo nuevo');
ok(!R.empiezaTrabajo('git checkout -b nuevo', 300000) && !R.empiezaTrabajo('git status', 410000) && !R.empiezaTrabajo('git checkout main', 410000), 'L3: < 350 000 o comandos normales pasan');
const B = require('./gancho_bash');
ok(B.decidir('git worktree add ../wt -b paquete', tmp, { tokens: 400000 }) && /L3/.test(B.decidir('git worktree add ../wt -b paquete', tmp, { tokens: 400000 }).no), 'L3: gancho_bash lo niega');

// C: tope de 3 h
ok(/subir\.js revisar/.test(R.topeCierre({ horas: 3.2, codigoListo: 2, revisionEnCurso: false }) || ''), 'C: 3 h con código listo y sin revisión no deja cerrar');
ok(!R.topeCierre({ horas: 3.2, codigoListo: 2, revisionEnCurso: true }) && !R.topeCierre({ horas: 2.5, codigoListo: 2 }) && !R.topeCierre({ horas: 4, codigoListo: 0 }) && !R.topeCierre({ horas: null, codigoListo: 3 }), 'C: con revisión en curso, < 3 h, sin código o sin dato: no frena');
ok(/C\/K6/.test(R.commitPermitido({ archivos: ['tests/sim/zona.js'], mensaje: 'zona por bloques', horas: 3.5, rojo: null }) || ''), 'C/K6: herramientas pasadas 3 h: negado');
ok(R.commitPermitido({ archivos: ['src/app.js', 'tests/sim/x.js'], mensaje: 'x', horas: 3.5, rojo: null }) === null, 'C: código de la app pasa');
ok(R.commitPermitido({ archivos: ['tests/sim/subir.js'], mensaje: 'quita B17\n\nAtasco: rev/3d92abe viva frenó B17 > 4 h\nPrueba: node tests/sim/rev_descartes.test.js', horas: 5, rojo: null }) === null, 'K6: herramienta que quita un atasco, con falla y prueba: pasa');
ok(/C\/K6/.test(R.commitPermitido({ archivos: ['tests/sim/subir.js'], mensaje: 'quita B17\n\nAtasco: rev/3d92abe viva frenó B17 > 4 h', horas: 5, rojo: null }) || ''), 'K6: cita la falla sin prueba: negado');
ok(/C\/K6/.test(R.commitPermitido({ archivos: ['tests/sim/subir.js'], mensaje: 'x\n\nPrueba: node tests/sim/x.test.js', horas: 5, rojo: null }) || ''), 'K6: prueba sin citar la falla: negado');
ok(R.commitPermitido({ archivos: ['tests/sim/x.js'], mensaje: 'x', horas: 1, rojo: null }) === null, 'C: herramientas antes de 3 h pasan');
ok(R.commitPermitido({ archivos: ['tests/sim/gancho_stop.js'], mensaje: 'x', horas: 5, rojo: null, guardados: 1 }) === null, 'C: solo bloqueos: lo decide B5 (dueño)');
// D: rojo abierto
ok(/Arreglo-rojo/.test(R.commitPermitido({ archivos: ['src/a.js'], mensaje: 'otra cosa', horas: 1, rojo: { sha: 'abc1234', run: 3304 } }) || ''), 'D: con rojo abierto, otro commit: negado');
ok(R.commitPermitido({ archivos: ['src/a.js'], mensaje: 'x\n\nArreglo-rojo: route() daba l2 al volver el Wi-Fi', horas: 4, rojo: { sha: 'abc1234' } }) === null, 'D: el arreglo del rojo pasa (también pasadas 3 h)');
ok(R.commitPermitido({ archivos: [], mensaje: 'docs', rojo: { sha: 'abc' } }) === null, 'D: sin código (docs) pasa');

// K1: el trabajo cuenta desde la última subida
ok(R.desdeTrabajo([{ at: new Date(T0 - 5 * MIN).toISOString(), verde: false }], T0, 20) === T0 - 5 * MIN, 'K1: lo de antes de la subida no es relleno');
ok(R.desdeTrabajo([{ at: new Date(T0 - 5 * MIN).toISOString(), verde: true }], T0, 20) === T0 - 20 * MIN, 'K1: subida ya verde no cuenta');

// L1: aprobados sin aplicar, avisados cuando escribe el dueño
const apro = JSON.stringify([{ parche: 'reglas_v3_11-12.patch', aprobado: '11-12 16:30', estado: 'pendiente' }, { parche: 'viejo', estado: 'aplicado' }]);
ok(R.aprobadosPendientes(apro).length === 1, 'L1: solo los no aplicados');
const S = require('./gancho_silencio');
let m = S.manejar('UserPromptSubmit', { session_id: 'd1', prompt: 'sigue con lo tuyo' }, T0, tmp, { saltos: [], aprobados: apro });
ok(m.out && /Default/.test(m.out) && /reglas_v3/.test(m.out), 'L1: el dueño escribe → se le pide Default para aplicar');
m = S.manejar('UserPromptSubmit', { session_id: 'd1', prompt: 'otra cosa' }, T0 + 5 * MIN, tmp, { saltos: [], aprobados: apro });
ok(!m.out || !/Default/.test(m.out), 'B32: una vez por sentada (no en cada mensaje del dueño)');
m = S.manejar('UserPromptSubmit', { session_id: 'd1', prompt: 'ya volví' }, T0 + 130 * MIN, tmp, { saltos: [], aprobados: apro });
ok(m.out && /Default/.test(m.out), 'B32: pasadas 2 h vuelve a pedirlo');
m = S.manejar('UserPromptSubmit', { session_id: 'd1', prompt: '[SYSTEM NOTIFICATION] vuelta' }, T0 + MIN, tmp, { saltos: [], aprobados: apro });
ok(!m.out || !/Default/.test(m.out), 'L1: un aviso del sistema no lo dispara');
m = S.manejar('SessionStart', { session_id: 'd2' }, T0, tmp, { saltos: [{ at: '2026-12-11T21:50:00Z', tipo: 'duro', motivos: ['Código sin commit'] }], aprobados: '[]' });
ok(m.out && /SALTOS/.test(m.out) && /REGLA 1/.test(m.out), 'L4: los saltos se muestran al entrar (junto a la REGLA 1)');

// K7/K8: los cubre ganchos.test.js (parche K del ejecutor)

// L2: las reglas no se contradicen (REVISION.md sin «se para»)
const rev = process.env.NEXO_REVISION || path.resolve(__dirname, '../../docs/REVISION.md');
if (fs.existsSync(rev)) {
  const t = fs.readFileSync(rev, 'utf8');
  ok(!/→ se para\b/.test(t), 'K2/L2: REVISION.md no dice «se para» (un rojo se revierte y se sigue)');
  for (const b of ['B28', 'B29', 'B30', 'B31', 'B32']) ok(t.includes('| ' + b + ' |'), 'L2: REVISION.md registra ' + b);
}
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* */ }
if (fails.length) { console.log('✗ reglas v3: ' + fails.length + ' de ' + n + ' fallan:\n- ' + fails.join('\n- ')); console.log('REGLASV3 ' + JSON.stringify({ resultado: 'FALLA', fallos: fails.length })); process.exit(1); }
console.log('✓ reglas v3: ' + n + ' comprobaciones en verde');
console.log('REGLASV3 ' + JSON.stringify({ resultado: 'OK', fallos: 0 }));
