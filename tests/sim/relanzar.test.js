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
  assert.strictEqual(RL.tocaRojo(['nueva.js'], ['src/ui/otra.js'], mapa).ok, true, 'roja fuera del mapa no niega');
  // S-16b (rev/254c3f8 #3614): idiomas5.js lee NOVEDADES.md con fs (no sale en la cobertura JS): tocarlo cuenta
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['NOVEDADES.md'], mapa, () => "fs.readFileSync(path.join(__dirname, '..', '..', 'NOVEDADES.md'))").ok, true, 'toca un archivo que la roja lee por fs');
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['docs/x.md'], mapa, () => 'NOVEDADES.md').ok, false, 'leer otro archivo no cuenta');
  // dueño 23-12 (rev/3e898d0): outboxdueno.js LEE todo src/ con readdirSync buscando un descuido; eso no sale en la cobertura. Un cambio en
  // el .js de src/ que revisa cuenta; fuera de src/, o una prueba que no lo recorre entero, se sigue negando
  const todoSrc = () => "const walk = (d) => fs.readdirSync(d); walk(path.join(__dirname, '..', '..', 'src'))";
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['src/ui/otra.js'], mapa, todoSrc).ok, true, 'la roja revisa todo src/');
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['docs/x.md', 'tests/sim/otra.js', 'plugins/x.kt'], mapa, todoSrc).ok, false, 'fuera de src/ no cuenta');
  assert.strictEqual(RL.tocaRojo(['synclink.js'], [], mapa, todoSrc).ok, false, 'sin cambios se niega');
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['src/ui/otra.js'], mapa, () => "fs.readdirSync(path.join(root, 'src', 'ui'))").ok, false, 'recorrer solo una carpeta no cuenta');
  assert.strictEqual(RL.tocaRojo(['synclink.js'], ['src/ui/otra.js'], mapa, () => "path.join(__dirname, '..', '..', 'src')").ok, false, 'nombrar src/ sin recorrerlo no cuenta'); }
// e2 parte 2: las rojas salen del log del CI («--- <nombre> (final de la salida) ---» de ci.js) → guion de la prueba (args[0] en ci.js)
{ const RL = require('./relanzar');
  const src = "  { name: 'uno \\'dos\\' (x)', args: ['synclink.js'], tag: 'S' },\n  { name: 'otra', args: ['lpvida.js', 'S3'], tag: 'L' },\n";
  const log = '2026 ✗ otra (3 s)\n--- uno \'dos\' (x) (final de la salida) ---\nfoo\n--- otra (final de la salida) ---\n--- desconocida (final de la salida) ---\n';
  assert.deepStrictEqual(RL.rojasDeLog(log, src), ['synclink.js', 'lpvida.js'], 'rojas del log, sin repetir; las que no están en ci.js no cuentan');
  assert.deepStrictEqual(RL.rojasDeLog('Todas las pruebas pasaron', src), []);
  // rojoPrevio: el último rev/* ROJO de los commits de la rama (no el de HEAD) y sus rojas, leídas de los trabajos fallidos
  (async () => {
    const runs = { s1: [{ id: 11, head_branch: 'rev/s1', head_sha: 's1', status: 'completed', conclusion: 'failure', run_number: 5, created_at: '2026-12-21T01:00:00Z' }],
      s2: [{ id: 12, head_branch: 'rev/s2', head_sha: 's2', status: 'completed', conclusion: 'success', run_number: 6, created_at: '2026-12-21T00:00:00Z' }] };
    const io = { runsDe: async (s) => runs[s] || [], jobsDe: async (id) => (id === 11 ? [{ id: 99, conclusion: 'failure' }, { id: 98, conclusion: 'success' }] : []),
      logDe: async (j) => (j === 99 ? '--- otra (final de la salida) ---' : ''), ciSrc: src };
    const r = await RL.rojoPrevio(['s2', 's1'], io);
    assert.deepStrictEqual(r, { sha: 's1', run: 5, rojas: ['lpvida.js'] });
    assert.strictEqual(await RL.rojoPrevio(['s2'], io), null, 'sin rojo en la rama → null');
    // Dueño 22-12: el mismo árbol en rojo se puede repetir SOLO si se corrigieron los archivos de TODAS las pruebas que fallaron
    { const t1 = 'tests/sim/synclink.js', t2 = 'tests/sim/lpvida.js', rojo = run({ conclusion: 'failure', run_number: 5 }), dos = { sha: 's1', run: 5, rojas: ['synclink.js', 'lpvida.js'] };
      assert.deepStrictEqual(RL.decidir([rojo], dos, [t1, t2, 'docs/x.md']), { ok: true }, 'todas las rojas corregidas: deja');
      const falta = RL.decidir([rojo], dos, [t1]);
      assert.ok(!falta.ok && /ROJO/.test(falta.motivo) && /lpvida\.js/.test(falta.motivo) && !/synclink/.test(falta.motivo), 'falta una: niega y dice cuál');
      assert.strictEqual(RL.decidir([rojo], dos, []).ok, false, 'sin cambios: niega');
      assert.strictEqual(RL.decidir([rojo], dos, ['otra/' + t1, t2 + '.bak']).ok, false, 'otro archivo parecido no cuenta');
      assert.strictEqual(RL.decidir([rojo], null, [t1, t2]).ok, false, 'sin datos del rojo: niega');
      assert.strictEqual(RL.decidir([rojo], { sha: 's1', run: 5, rojas: [] }, [t1, t2]).ok, false, 'rojas desconocidas: niega');
      assert.strictEqual(RL.decidir([rojo], Object.assign({ desconocidas: true }, dos), [t1, t2]).ok, false, 'alguna roja sin identificar: niega');
      assert.strictEqual(RL.decidir([rojo, run({ conclusion: 'timed_out', run_number: 6 })], dos, [t1, t2]).ok, false, 'las rojas son de una revisión anterior a la última roja: niega');
      assert.ok(/CI verde/.test(RL.decidir([rojo, run({ run_number: 8 })], dos, [t1, t2]).motivo), 'con verde: publicar, como siempre');
      assert.ok(/en curso/.test(RL.decidir([rojo, run({ status: 'in_progress', conclusion: null })], dos, [t1, t2]).motivo), 'en curso: esperar, como siempre'); }
    // Dueño 30-12 («Si» a que el candado reconozca las pruebas Kotlin corregidas): sus rojas salen de «Clase > prueba FAILED» y del resumen de gradle
    { const K = (c) => 'tests/kotlin/src/test/kotlin/' + c + '.kt', kt = (n) => 'Z UnoTest > a FAILED\n'.replace('Z', '2026-12-30T23:58:01.1Z') + 'UnoTest > b FAILED\nDosTest > c() FAILED\n> Task :test FAILED\n900 tests completed, ' + n + ' failed\n';
      const lee = (l) => RL.rojoPrevio(['s1'], Object.assign({}, io, { jobsDe: async () => [{ id: 99, conclusion: 'failure' }, { id: 95, conclusion: 'failure' }], logDe: async (j) => (j === 99 ? '--- otra (final de la salida) ---' : l) }));
      const x = await lee(kt(3)), rojo = run({ conclusion: 'failure', run_number: 5 }), js = 'tests/sim/lpvida.js';
      assert.deepStrictEqual(x, { sha: 's1', run: 5, rojas: ['lpvida.js', K('UnoTest'), K('DosTest')] }, 'rojas de Kotlin, sin repetir');
      assert.strictEqual(RL.decidir([rojo], x, [js, K('UnoTest'), K('DosTest')]).ok, true, 'todas corregidas, también las de Kotlin: deja');
      const f = RL.decidir([rojo], x, [js, K('UnoTest')]); assert.ok(!f.ok && /DosTest/.test(f.motivo), 'falta una de Kotlin: niega y dice cuál');
      assert.strictEqual(RL.decidir([rojo], x, [K('UnoTest'), K('DosTest')]).ok, false, 'falta la otra: niega');
      for (const l of [kt(4), 'UnoTest > a FAILED\n', 'e: no compila\n> Task :compileKotlin FAILED\n']) assert.strictEqual((await lee(l)).desconocidas, true, 'no cuadra con el resumen, sin resumen o no compila: sin identificar');
      assert.strictEqual(RL.tocaRojo([K('UnoTest')], ['docs/x.md'], { pruebas: {} }).ok, true, 'fuera del mapa: como antes'); }
    // rojoPrevio avisa si no pudo identificar todas las rojas: nombre que no está en ci.js, trabajo rojo sin nombres (o sin registro) o cortado
    for (const [jobs, log2] of [[[{ id: 99, conclusion: 'failure' }], '--- otra (final de la salida) ---\n--- desconocida (final de la salida) ---'],
      [[{ id: 99, conclusion: 'failure' }, { id: 97, conclusion: 'failure' }], '--- otra (final de la salida) ---'], [[{ id: 99, conclusion: 'failure' }, { id: 96, conclusion: 'timed_out' }], '--- otra (final de la salida) ---']]) {
      const x = await RL.rojoPrevio(['s1'], Object.assign({}, io, { jobsDe: async () => jobs, logDe: async (j) => (j === 99 ? log2 : '') }));
      assert.strictEqual(x.desconocidas, true, 'rojas sin identificar: ' + JSON.stringify(jobs)); assert.deepStrictEqual(x.rojas, ['lpvida.js']); }
    // cableado: subir.js revisar usa tocaRojo con rojoPrevio antes de empujar a rev/*
    const sub = require('fs').readFileSync(require('path').join(__dirname, 'subir.js'), 'utf8'), iRev = sub.lastIndexOf("empujar('rev/'");
    const iT = sub.lastIndexOf('.tocaRojo('), iP = sub.lastIndexOf('.rojoPrevio(');
    assert.ok(iP > 0 && iT > iP && iT < iRev, 'subir.js revisar debe negar con relanzar.tocaRojo(rojoPrevio) antes de empujar a rev/*');
    // cableado: decidir recibe el rojo de ESTE árbol y lo cambiado desde él
    assert.ok(/\.decidir\(runs, rojo, cambiados0\)/.test(sub), 'subir.js revisar debe dar a decidir el rojo de este árbol y lo cambiado desde él');
    console.log('RELANZAR ' + JSON.stringify({ resultado: 'OK' }));
  })().catch((e) => { console.error(e); process.exit(1); }); }
