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
// FOCO 23 · 4 (e2): tras un rev rojo, el commit nuevo tiene que tocar lo que las pruebas rojas ejecutan (mapa de cobertura) o la
// prueba misma; sin mapa o sin saber qué salió rojo, no se niega
{ const RL = require('./relanzar');
  const mapa = { pruebas: { 'synclink.js': { 'src/ui/ble_ack_incoming.js': [1, 2] }, 'tren.test.js': {} } };
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['src/ui/ble_ack_incoming.js'], mapa).ok, true, 'toca lo que ejecuta la roja');
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['tests/sim/synclink.js'], mapa).ok, true, 'toca la prueba roja');
  const no = RL.tocaRojo(['synclink.js'], ['src/ui/otra.js', 'docs/x.md'], mapa);
  assert.strictEqual(no.ok, false); assert.ok(/synclink\.js/.test(no.motivo) && /FOCO 23/.test(no.motivo));
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['src/ui/otra.js'], null).ok, true, 'sin mapa no niega');
  assert.strictEqual(RL.tocaRojo([], ['src/ui/otra.js'], mapa).ok, true, 'sin rojas conocidas no niega');
  assert.strictEqual(RL.tocaRojo(['nueva.js'], ['src/ui/otra.js'], mapa).ok, true, 'roja fuera del mapa no niega'); }
console.log('RELANZAR ' + JSON.stringify({ resultado: 'OK' }));
