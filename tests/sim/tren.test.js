'use strict';
const assert = require('assert');
const T = require('./tren');
assert.deepStrictEqual(T.decidir({ sha7: 'aaaaaaa', ci: 'verde', apr: true }), { entra: true, motivo: 'dentro aaaaaaa' });
assert.strictEqual(T.decidir({ sha7: 'b', ci: 'rojo', apr: true }).motivo, 'fuera b: CI rojo');
assert.strictEqual(T.decidir({ sha7: 'b', ci: 'sin', apr: true }).motivo, 'fuera b: sin CI');
assert.strictEqual(T.decidir({ sha7: 'b', ci: 'verde', apr: false }).motivo, 'fuera b: sin APR');
// APR por texto
const txt = '- 20-12 rev/abc1234 APROBADO conducta: x\n- rev/def5678 NO APROBADO\n- 9999999 CAMBIOS\n- fedcba9 APROBADO';
assert.ok(T.tieneAPR(txt, 'abc1234'));
assert.ok(!T.tieneAPR(txt, 'def5678'));
assert.ok(!T.tieneAPR(txt, '9999999'));
assert.ok(T.tieneAPR(txt, 'fedcba9'));
assert.ok(!T.tieneAPR(txt, 'abc123'), 'el sha7 es exacto, no prefijo');
// estado de CI
assert.strictEqual(T.estadoCI([]), 'sin');
assert.strictEqual(T.estadoCI([{ head_branch: 'rev/a', status: 'completed', conclusion: 'failure' }]), 'rojo');
assert.strictEqual(T.estadoCI([{ head_branch: 'rev/a', status: 'in_progress' }]), 'rojo');
assert.strictEqual(T.estadoCI([{ head_branch: 'rev/a', status: 'completed', conclusion: 'success' }]), 'verde');
// un rojo, un sin-APR y un choque no paran a los demás
const e = [
  { sha7: 'a1', ci: 'verde', apr: true }, { sha7: 'r2', ci: 'rojo', apr: true }, { sha7: 'n3', ci: 'verde', apr: false },
  { sha7: 'c4', ci: 'verde', apr: true }, { sha7: 'z5', ci: 'verde', apr: true },
];
const juntados = [];
const r = T.armar(e, (s) => { if (s === 'c4') return false; juntados.push(s); return true; });
assert.deepStrictEqual(r.dentro, ['a1', 'z5']);
assert.deepStrictEqual(juntados, ['a1', 'z5']);
assert.deepStrictEqual(r.fuera, ['fuera r2: CI rojo', 'fuera n3: sin APR', 'fuera c4: choca al juntar']);
// un juntar que lanza también queda fuera y sigue
assert.deepStrictEqual(T.armar([{ sha7: 'x', ci: 'verde', apr: true }, { sha7: 'y', ci: 'verde', apr: true }], (s) => { if (s === 'x') throw new Error('boom'); return true; }).dentro, ['y']);
// nada entra
assert.strictEqual(T.armar([{ sha7: 'q', ci: 'rojo', apr: true }], () => true).dentro.length, 0);
// FOCO 22 (2): rojo aislado por bisección. pasa(lista) = zona verde de NEXOCHAT + esa lista; el culpable sale y los demás siguen
{ const malos = new Set(['c']); const llamadas = [];
  const pasa = (l) => { llamadas.push(l.join('')); return !l.some((x) => malos.has(x)); };
  const r = T.aislarRojos(['a', 'b', 'c', 'd', 'e'], pasa);
  assert.deepStrictEqual(r.dentro, ['a', 'b', 'd', 'e']);
  assert.deepStrictEqual(r.fuera, ['fuera c: rojo en zona del tren (bisección)']);
  assert.ok(llamadas.length <= 6, 'bisección, no uno por uno: ' + llamadas.length); }
// todo verde: una sola zona
{ let n = 0; const r = T.aislarRojos(['a', 'b'], () => { n++; return true; }); assert.deepStrictEqual(r.dentro, ['a', 'b']); assert.strictEqual(n, 1); }
// dos rojos: salen los dos; el resto entra
{ const malos = new Set(['a', 'd']); const r = T.aislarRojos(['a', 'b', 'c', 'd'], (l) => !l.some((x) => malos.has(x)));
  assert.deepStrictEqual(r.dentro, ['b', 'c']); assert.strictEqual(r.fuera.length, 2); }
// rojo solo por la COMBINACIÓN (b+d juntos): sale el último que lo enciende y los demás entran
{ const r = T.aislarRojos(['a', 'b', 'c', 'd'], (l) => !(l.includes('b') && l.includes('d')));
  assert.deepStrictEqual(r.dentro, ['a', 'b', 'c']); assert.deepStrictEqual(r.fuera, ['fuera d: rojo en zona del tren (bisección)']); }
// la zona que lanza cuenta como rojo, sin colgar
{ const r = T.aislarRojos(['a'], (l) => { if (l.length) throw new Error('x'); return true; }); assert.deepStrictEqual(r.dentro, []); }
// NEXOCHAT sola ya roja (revisora faa31e0): el tren lo dice y no saca a nadie
{ const r = T.aislarRojos(['a', 'b', 'c'], () => false); assert.strictEqual(r.baseRoja, true); assert.deepStrictEqual(r.fuera, []); assert.deepStrictEqual(r.dentro, ['a', 'b', 'c']); }
// el primero rojo de verdad (NEXOCHAT sola verde): sale solo él
{ const r = T.aislarRojos(['a', 'b'], (l) => !l.includes('a')); assert.ok(!r.baseRoja); assert.deepStrictEqual(r.dentro, ['b']); }
// FOCO 23·2: la zona del tren (worktree aparte) usa la caché de veredictos de la principal (ZONA_CACHE): no repite lo ya verde
{ const out = require('child_process').execFileSync(process.execPath, ['-e', "console.log(require('./zona_mapa').CACHE)"], { cwd: __dirname, env: Object.assign({}, process.env, { ZONA_CACHE: '/tmp/x_cache.json' }), encoding: 'utf8' }).trim();
  assert.strictEqual(out, '/tmp/x_cache.json');
  const rz = require('fs').readFileSync(require('path').join(__dirname, 'roja_zona.js'), 'utf8'), sb = require('fs').readFileSync(require('path').join(__dirname, 'subir.js'), 'utf8');
  assert.ok(/ZONA_CACHE: cache/.test(rz) && /zonaReal\(d, 'origin\/NEXOCHAT', path\.join\(MAIN, 'tests\/sim\/builds\/zona_cache\.json'\)\)/.test(sb), 'subir.js tren pasa la caché de la principal'); }
console.log('TREN ' + JSON.stringify({ resultado: 'OK' }));
