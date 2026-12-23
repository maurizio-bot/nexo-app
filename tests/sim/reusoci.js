// CI INCREMENTAL (dueño 12-12 19:53: «si da un error se corrige y la revisión se hace desde ese punto en adelante; no se vuelve a revisar
// todo»). PURA: las reglas de reuso_ci.js y el flujo del CI.
//  R1 el caso que lo pidió (#3306: solo falló Kotlin; el arreglo toca solo BigFileTest.kt) → las 4 partes del simulador reusan, Kotlin corre
//  R2 src cambiado que ejecuta una prueba de ESTA parte (según el mapa) → corre; si solo la ejecuta otra parte → reusa
//  R3 guion de prueba de esta parte o un ayudante que importa → corre; el guion de otra parte → reusa
//  R4 ci.js: la línea de una prueba de esta parte → corre; la de otra → reusa; una línea de código → corre
//  R5 solo docs → reusa; index.html (no se sabe a quién toca) → corre; NOVEDADES.md con una prueba que lo lee → corre
//  R9 el reparto (ci_partes.js): cada prueba de ci.js cae en UNA de las 12 partes, siempre la misma aunque se añadan otras; cambiar la tabla
//     hace correr las 12 (R5_reparto_corre)
//  R10 build-apk.yml: en rev/* la APK se compila a la vez que las pruebas (build_rev); en NEXOCHAT `build` sigue esperándolas
//  R6 src cambiado sin mapa de la base, o con una prueba de la parte que lee la app sin mapa → corre (ante la duda, se prueba)
//  R7 build-apk.yml: «Reusar lo ya verde» antes de Kotlin; Kotlin antes de Chromium (falla rápido); los pasos del simulador dependen del reuso
//  R8 la espera avisa un trabajo ROJO de una corrida que sigue (no a los 40 min)
// Uso: node reusoci.js
'use strict';
const fs = require('fs');
const path = require('path');
const { decideSim, decideKotlin } = require('./reuso_ci');

const r = { prueba: 'reusoci' }, fallos = [];
const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
const archivos = {
  'tests/sim/a.js': "const { x } = require('./ayuda');\nconst b = path.join(buildDir, 'dist');",
  'tests/sim/ayuda.js': '// ayudante',
  'tests/sim/b.js': '// otra parte',
  'tests/sim/pura.js': '// sin la app',
  'tests/sim/nov.js': "fs.readFileSync('NOVEDADES.md')",
  'tests/sim/ci.js': "const X = 1;\n  { name: 'A', args: ['a.js'] },\n  { name: 'B', args: ['b.js'] },",
};
const leer = (f) => (f in archivos ? archivos[f] : null);
const mapa = { pruebas: { 'a.js': { 'src/x.js': [1] }, 'b.js': { 'src/y.js': [1] } }, funciones: { 'src/x.js': 3, 'src/y.js': 3 } };
// elige falso: una prueba por archivo según el mapa
const elige = ({ changed, mapa: m }) => { const out = new Map(); for (const [t, a] of Object.entries(m.pruebas)) for (const f of changed) if (a[f]) out.set(t, 'ejecuta ' + f); return out; };
const D = (cambiados, extra) => decideSim(Object.assign({ guiones: ['a.js', 'pura.js'], cambiados, mapa, base: 'b0', edadH: 1, leer, leerBase: leer, elige }, extra || {}));

const kt = ['tests/kotlin/src/test/kotlin/BigFileTest.kt'];
ok('R1_kotlin_solo_reusa_simulador', D(kt).reusa === true && D(kt, { guiones: ['b.js'] }).reusa === true);
ok('R1_kotlin_corre', decideKotlin(kt).reusa === false && decideKotlin(['src/x.js', 'docs/a.md']).reusa === true);
ok('R2_src_de_esta_parte_corre', D(['src/x.js']).reusa === false, D(['src/x.js']).porque);
ok('R2_src_de_otra_parte_reusa', D(['src/y.js']).reusa === true, D(['src/y.js']).porque);
ok('R3_guion_propio_corre', D(['tests/sim/a.js']).reusa === false && D(['tests/sim/ayuda.js']).reusa === false);
ok('R3_guion_ajeno_reusa', D(['tests/sim/b.js']).reusa === true);
const ciB = (l) => (f) => (f === 'tests/sim/ci.js' ? archivos[f].replace(l[0], l[1]) : leer(f));
ok('R4_linea_propia_corre', D(['tests/sim/ci.js'], { leerBase: ciB(["{ name: 'A',", "{ name: 'A viejo',"]) }).reusa === false);
ok('R4_linea_ajena_reusa', D(['tests/sim/ci.js'], { leerBase: ciB(["{ name: 'B',", "{ name: 'B viejo',"]) }).reusa === true);
ok('R4_codigo_corre', D(['tests/sim/ci.js'], { leerBase: ciB(['const X = 1;', 'const X = 2;']) }).reusa === false);
ok('R5_docs_reusa', D(['docs/REVISION.md', 'TRASPASO.md']).reusa === true);
ok('R5_index_corre', D(['index.html']).reusa === false);
ok('R5_novedades', D(['NOVEDADES.md']).reusa === true && D(['NOVEDADES.md'], { guiones: ['nov.js'] }).reusa === false);
ok('R5_reparto_corre', D(['tests/sim/ci_partes.json']).reusa === false && D(['tests/sim/ci_partes.js']).reusa === false);
ok('R6_sin_mapa_corre', D(['src/y.js'], { mapa: null }).reusa === false);
ok('R6_lee_app_sin_mapa_corre', D(['src/y.js'], { mapa: { pruebas: { 'b.js': mapa.pruebas['b.js'] }, funciones: mapa.funciones } }).reusa === false);

const wf = fs.readFileSync(path.join(__dirname, '../../.github/workflows/build-apk.yml'), 'utf8');
const pos = (s) => wf.indexOf(s);
ok('R7_flujo', pos('name: Reusar lo ya verde') > 0 && pos('name: Reusar lo ya verde') < pos('name: Pruebas Kotlin (JVM)') &&
  pos('name: Pruebas Kotlin (JVM)') < pos('name: Chromium para las pruebas de videollamada') &&
  /steps\.reuso\.outputs\.kotlin != 'reusa'/.test(wf) && (wf.match(/if: steps\.reuso\.outputs\.sim != 'reusa'/g) || []).length === 4 &&
  /actions: read[\s\S]*name: Reusar lo ya verde/.test(wf));
const esp = fs.readFileSync(path.join(__dirname, 'espera.js'), 'utf8');
ok('R8_rojo_temprano', /function trabajoRojo\(/.test(esp) && /ROJO TEMPRANO/.test(esp) && /actions\/runs\/" \+ id \+ "\/jobs/.test(esp));

const { parteDe } = require('./ci_partes'), nombres = [...fs.readFileSync(path.join(__dirname, 'ci.js'), 'utf8').matchAll(/\{ name: '((?:[^'\\]|\\.)*)'[^\n]*?args: \[/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
const cuenta = Array(13).fill(0); nombres.forEach((n) => { cuenta[parteDe(n, 12)]++; });
ok('R9_una_parte_cada_una', nombres.length > 800 && !cuenta[0] && cuenta.slice(1).every((c) => c > 0) && cuenta.reduce((a, b) => a + b, 0) === nombres.length, cuenta.join(','));
ok('R9_nueva_estable', parteDe('una prueba que no está en la tabla', 12) === parteDe('una prueba que no está en la tabla', 12, { partes: 12, de: { x: 3 } }) && parteDe('a', 4) <= 4);
const trabajo = (n) => (wf.split(new RegExp('\\n  ' + n + ':\\n'))[1] || '').split(/\n  [a-z_]+:\n/)[0];
ok('R10_build_rev', /needs: sello\n/.test(trabajo('build_rev')) && /github\.ref != 'refs\/heads\/NEXOCHAT'/.test(trabajo('build_rev')) && /steps: \*pasos_build/.test(trabajo('build_rev')) && !/contents: write/.test(trabajo('build_rev')));
ok('R10_nexochat_espera', /needs: \[sello, tests\]/.test(trabajo('build')) && /github\.ref == 'refs\/heads\/NEXOCHAT' && !cancelled\(\)/.test(trabajo('build')) && /needs\.tests\.result == 'success'/.test(trabajo('build')));

r.fallos = fallos;
r.resultado = fallos.length ? 'FALLO' : 'OK';
console.log('REUSOCI ' + JSON.stringify(r));
process.exit(fallos.length ? 1 : 0);
