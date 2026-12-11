// Prueba del candado de la revisora (revisora_vuelta.js + gancho_revisora.js). Datos reales del 11-12 (APK 3299 con app, 3302 sin app).
'use strict';
const assert = require('assert');
const RV = require('./revisora_vuelta');
const GR = require('./gancho_revisora');
let ok = 0;
const t = (n, f) => { f(); ok++; console.log('  ✓ ' + n); };
const run = (n, rama, concl, ini, fin, sha) => ({ run_number: n, head_branch: rama, conclusion: concl, status: concl ? 'completed' : 'in_progress', created_at: ini, updated_at: fin, head_sha: sha });
const runs = [
  run(3302, 'NEXOCHAT', 'success', '2026-12-11T11:31:45Z', '2026-12-11T11:36:42Z', 's3302'),
  run(3301, 'rev/e17ec25', 'success', '2026-12-11T10:45:00Z', '2026-12-11T11:27:23Z', 'r1'),
  run(3299, 'NEXOCHAT', 'success', '2026-12-11T08:58:53Z', '2026-12-11T09:04:15Z', 's3299'),
  run(3297, 'NEXOCHAT', 'success', '2026-12-11T05:05:44Z', '2026-12-11T05:11:19Z', 's3297'),
];
const archivos = { 's3299...s3302': ['.claude/settings.json', 'tests/sim/gancho_silencio.js', 'NOVEDADES.md'], 's3297...s3299': ['src/js/ble_ack_incoming.js', 'docs/AREAS.md'] };
const de = (a, b) => archivos[a + '...' + b];

t('APP: src/plugins/android sí; tests/docs/.claude/NOVEDADES no', () => {
  assert(RV.esApp(['src/x.js'])); assert(RV.esApp(['plugins/nexo-ble/a.kt'])); assert(RV.esApp(['android/app/build.gradle']));
  assert(!RV.esApp(['tests/sim/zona.js', 'docs/AREAS.md', '.claude/settings.json', 'NOVEDADES.md', '.gitignore']));
});
t('la APK 3302 (solo herramientas) no cuenta como APK y se alerta', () => {
  const r = RV.analiza(runs, de, '2026-12-11T11:52:00Z');
  assert.strictEqual(r.ultimaApp, 3299);
  assert(r.alertas.some((a) => a.k === 'apk_sin_app' && /3302/.test(a.txt)));
});
t('reloj desde 3299: aviso a 168 min, ATRASO a 181 min', () => {
  assert(RV.analiza(runs, de, '2026-12-11T11:52:00Z').alertas.some((a) => a.k === 'reloj'));
  assert(RV.analiza(runs, de, '2026-12-11T12:05:30Z').alertas.some((a) => a.k === 'atraso'));
});
t('rev verde sin publicar > 10 min se alerta; publicada no', () => {
  const sinPub = runs.filter((r) => r.run_number !== 3302);
  assert(RV.analiza(sinPub, de, '2026-12-11T11:45:00Z').alertas.some((a) => a.k === 'verde_sin_publicar'));
  assert(!RV.analiza(runs, de, '2026-12-11T11:45:00Z').alertas.some((a) => a.k === 'verde_sin_publicar'));
});
t('rev en curso > 50 min se alerta', () => {
  const r = RV.analiza([run(3400, 'rev/abc', null, '2026-12-11T10:00:00Z', '2026-12-11T10:00:00Z', 'x')].concat(runs), de, '2026-12-11T10:55:00Z');
  assert(r.alertas.some((a) => a.k === 'rev_lenta'));
});
t('gancho: sin vuelta reciente frena; con vuelta reciente deja cerrar', () => {
  const ahora = Date.parse('2026-12-11T12:00:00Z');
  assert.strictEqual(GR.motivos([], ahora).length, 1);
  assert.strictEqual(GR.motivos([{ t: '2026-12-11T11:40:00Z', alertas: [] }], ahora).length, 1);
  assert.strictEqual(GR.motivos([{ t: '2026-12-11T11:55:00Z', alertas: [] }], ahora).length, 0);
});
t('gancho: ATRASO dos vueltas con la misma acción frena', () => {
  const ahora = Date.parse('2026-12-11T12:00:00Z');
  const v = (t, acc) => ({ t, alertas: ['atraso'], accion: acc });
  assert.strictEqual(GR.motivos([v('2026-12-11T11:50:00Z', 'mensaje al ejecutor'), v('2026-12-11T11:56:00Z', 'mensaje al ejecutor')], ahora).length, 1);
  assert.strictEqual(GR.motivos([v('2026-12-11T11:50:00Z', 'mensaje al ejecutor'), v('2026-12-11T11:56:00Z', 'parche de raíz en rama x')], ahora).length, 0);
});
console.log('revisora_vuelta: ' + ok + ' pruebas ✓');
