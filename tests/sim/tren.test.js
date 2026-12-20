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
console.log('TREN ' + JSON.stringify({ resultado: 'OK' }));
