// FOCO 23 · 3 y orden del dueño (e) (20-12): `subir.js revisar` no relanza lo ya probado. Con la misma huella de árbol:
//  · CI verde en rev/* → niega y manda a publicar; · revisión en curso → niega (esperar su aviso);
//  · CI rojo (sin verde) → niega: el arreglo va en un commit NUEVO que cambie el árbol (la huella cambia y entonces sí sale).
'use strict';
const assert = require('assert');
const R = require('./relanzar');
const run = (o) => Object.assign({ head_branch: 'rev/aaaaaaa', head_sha: 'a'.repeat(40), run_number: 7, status: 'completed', conclusion: 'success' }, o);
// nada probado con este árbol → sale
assert.deepStrictEqual(R.decidir([]), { ok: true });
// verde → no se relanza; dice qué publicar
const v = R.decidir([run({})]);
assert.strictEqual(v.ok, false); assert.ok(/CI verde/.test(v.motivo) && /subir\.js publicar aaaaaaa/.test(v.motivo), v.motivo);
// en curso → esperar
const c = R.decidir([run({ status: 'in_progress', conclusion: null })]);
assert.strictEqual(c.ok, false); assert.ok(/en curso/.test(c.motivo), c.motivo);
// rojo → commit nuevo
const r = R.decidir([run({ conclusion: 'failure' })]);
assert.strictEqual(r.ok, false); assert.ok(/ROJO/.test(r.motivo) && /commit NUEVO/.test(r.motivo), r.motivo);
// rojo y luego verde del mismo árbol (p. ej. una inestable) → manda el verde: publicar
assert.ok(/CI verde/.test(R.decidir([run({ conclusion: 'failure', run_number: 6 }), run({ run_number: 8 })]).motivo));
// cancelado no cuenta como rojo ni verde; lo que no es rev/* (NEXOCHAT, otros flujos) tampoco
assert.deepStrictEqual(R.decidir([run({ conclusion: 'cancelled' }), run({ head_branch: 'NEXOCHAT' }), run({ path: '.github/workflows/otro.yml' })]), { ok: true });
// cableado: subir.js revisar decide con relanzar.js ANTES de su empujar a rev/* (el último del archivo)
{ const sub = require('fs').readFileSync(require('path').join(__dirname, 'subir.js'), 'utf8'), iRev = sub.lastIndexOf("empujar('rev/'");
  const iD = sub.lastIndexOf("require('./relanzar').decidir(");
  assert.ok(iD > 0 && iD < iRev && sub.lastIndexOf("modo === 'revisar'", iD) > 0, 'subir.js revisar debe negar con relanzar.decidir antes de empujar a rev/*'); }
console.log('RELANZAR ' + JSON.stringify({ resultado: 'OK' }));
