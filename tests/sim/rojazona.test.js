// Prueba de ROJA APARTE y ZONA OBLIGATORIA en `subir.js revisar` (coordinador 20-12 09:40, aprobado por el dueño).
// PORQUÉ: el 20-12 las rojas y zonas se aceptaron de palabra; los CI #91/#95/#96 salieron rojos (lanzados sin zona sobre el árbol
// combinado) y la roja fenixs1put.js de e2 vino en el MISMO commit que el arreglo (nadie vio que fallara antes). Ahora la herramienta:
// (1) exige que el último commit que toca la app vaya precedido de un commit que SOLO toca tests/ y que esa prueba FALLE sobre él
//     (lo corre: zona.js --roja --base <T^> en un worktree en T) → «ROJA OK <sha> <prueba>»;
// (2) corre zona.js --base origin/NEXOCHAT sobre el árbol ya combinado antes de empujar a rev/* → «ZONA OK <sha>».
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execSync } = require('child_process');
const R = require('./roja_zona');
const { tocaApp } = require('./es_app');

// 1) elección pura: qué commit es la roja del último arreglo
const c = (sha, ...files) => ({ sha, files });
{
  const r = R.elegirRoja([c('a1', 'src/x.js'), c('t1', 'tests/sim/x.js'), c('f1', 'src/x.js', 'tests/sim/x.js')], tocaApp);
  assert.strictEqual(r.ok, true, JSON.stringify(r)); assert.strictEqual(r.prueba.sha, 't1'); assert.strictEqual(r.arreglo, 'f1');
}
{ // la roja en el mismo commit que el arreglo (caso e2 a7d9b4d) no cuenta
  const r = R.elegirRoja([c('t0', 'tests/sim/y.js'), c('a1', 'src/x.js'), c('f1', 'src/x.js', 'tests/sim/x.js')], tocaApp);
  assert.strictEqual(r.ok, false); assert.ok(/ROJA/.test(r.motivo), r.motivo);
}
{ // un commit de pruebas con un archivo de la app no es «solo la prueba»
  const r = R.elegirRoja([c('t1', 'tests/sim/x.js', 'src/x.js'), c('f1', 'src/y.js')], tocaApp);
  assert.strictEqual(r.ok, false);
}
{ // docs/NOVEDADES entre la roja y el arreglo no rompen la cadena; la roja más reciente antes del arreglo es la que vale
  const r = R.elegirRoja([c('t1', 'tests/sim/a.js'), c('t2', 'tests/kotlin/src/test/kotlin/BTest.kt'), c('d1', 'NOVEDADES.md'), c('f1', 'plugins/nexo-ble/android/src/main/java/B.kt'), c('n1', 'NOVEDADES.md')], tocaApp);
  assert.strictEqual(r.ok, true, JSON.stringify(r)); assert.strictEqual(r.prueba.sha, 't2'); assert.strictEqual(r.arreglo, 'f1');
}
{ // sin nada de la app no hay arreglo que probar
  const r = R.elegirRoja([c('d1', 'docs/x.md')], tocaApp);
  assert.strictEqual(r.ok, false);
}

// 2) con git de verdad: revisarRoja corre la prueba en T (zona inyectada) y solo da ROJA OK si FALLA allí
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rojazona-'));
const g = (cmd) => execSync(cmd, { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
g('git init -q -b base && git config user.email t@t && git config user.name t');
const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), s); };
put('src/x.js', '1'); g('git add -A && git commit -qm base');
g('git checkout -qb rama');
put('tests/sim/x.js', 'roja'); g('git add -A && git commit -qm roja'); const T = g('git rev-parse HEAD');
put('src/x.js', '2'); g('git add -A && git commit -qm arreglo');
const sh = (cmd) => g(cmd);
let llamadas = [];
const zonaRoja = (dir, base) => { llamadas.push([g('git -C ' + JSON.stringify(dir) + ' rev-parse HEAD'), base]); return { ok: false, pruebas: ['x.js'] }; };
{
  const r = R.revisarRoja({ sh, root: tmp, base: 'base', tocaApp, correrZona: zonaRoja });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(new RegExp('^ROJA OK ' + T.slice(0, 7) + ' x\\.js$').test(r.linea), r.linea);
  assert.deepStrictEqual(llamadas, [[T, T + '^']], 'la zona de la roja corre en T contra T^');
}
{ // si la prueba PASA sobre su commit, no es roja: se niega
  const r = R.revisarRoja({ sh, root: tmp, base: 'base', tocaApp, correrZona: () => ({ ok: true, pruebas: ['x.js'] }) });
  assert.strictEqual(r.ok, false); assert.ok(/no falla/.test(r.motivo), r.motivo);
}
assert.strictEqual(g('git worktree list').split('\n').length, 1, 'el worktree temporal de la roja se quita');
{ // ZONA OK sobre el árbol combinado (base = NEXOCHAT) o niega
  let vista = null;
  const z = R.revisarZona({ sh, root: tmp, base: 'base', correrZona: (dir, b) => { vista = [dir, b]; return { ok: true }; } });
  assert.strictEqual(z.ok, true); assert.deepStrictEqual(vista, [tmp, 'base']);
  assert.ok(new RegExp('^ZONA OK ' + g('git rev-parse --short=7 HEAD') + '$').test(z.linea), z.linea);
  const z2 = R.revisarZona({ sh, root: tmp, base: 'base', correrZona: () => ({ ok: false }) });
  assert.strictEqual(z2.ok, false);
}

// 3) cableado: subir.js revisar llama a las dos antes de empujar a rev/*, y zona.js acepta --base y --roja
const s = fs.readFileSync(path.join(__dirname, 'subir.js'), 'utf8');
const iRev = s.indexOf("empujar('rev/'");
assert.ok(/require\(['"]\.\/roja_zona['"]\)/.test(s), 'subir.js debe usar roja_zona');
assert.ok(s.indexOf('revisarRoja(') > 0 && s.indexOf('revisarRoja(') < iRev, 'ROJA antes de empujar');
assert.ok(s.indexOf('revisarZona(') > 0 && s.indexOf('revisarZona(') < iRev, 'ZONA antes de empujar');
const z = fs.readFileSync(path.join(__dirname, 'zona.js'), 'utf8');
assert.ok(/'--base'/.test(z) && /'--roja'/.test(z), 'zona.js con --base <ref> y --roja');
fs.rmSync(tmp, { recursive: true, force: true });
console.log('ROJAZONA ' + JSON.stringify({ resultado: 'OK' }));
