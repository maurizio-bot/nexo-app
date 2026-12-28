// CI INCREMENTAL (dueño 12-12 19:53: «si da un error se corrige y la revisión se hace desde ese punto en adelante; no se vuelve a revisar
// todo»). PURA: las reglas de reuso_ci.js y el flujo del CI.
//  R1 el caso que lo pidió (#3306: solo falló Kotlin; el arreglo toca solo BigFileTest.kt) → las 4 partes del simulador reusan, Kotlin corre
//  R2 src cambiado: corren las pruebas que lo ejecutan (según el mapa); las demás conservan su verde
//  R3 un guion de prueba o un ayudante → las que lo usan, y ninguna otra
//  R4 ci.js: la línea de una prueba → esa; una línea de código → todas
//  R5 solo docs → ninguna; index.html (no se sabe a quién toca) → todas; NOVEDADES.md → las que lo leen
//  R6 src cambiado sin mapa → todas; una prueba que lee la app y no está en el mapa → corre
//  S1 lo que pidió el dueño (24-12 22:11: «se ataca lo rojo y se deja lo verde»): de una revisión ROJA valen sus verdes; corre la roja
//  S2 el verde pasa de una revisión a la siguiente (↺) y vale un día; lo que pasó solo al repetirlo no cuenta como verde
//  S3 GUARDIA con las pruebas de verdad: cambiar un tamaño en nexo_theme.css (rev/3b4c0da repitió las 12 partes por eso) corre menos del 15 %,
//     y tocar una sola prueba corre esa y las de 1 s; si alguien vuelve a hacer que se repita todo, esta prueba se pone roja
//  S4 arreglo de un archivo de arranque (lo ejecutan casi todas): las que lo miran y una muestra; en una APK nueva, todas las que lo ejecutan
//  S5 ci.js no corre lo que dice CI_SALTA, y sí lo demás · S6 la previa local (--cambio) usa la misma regla
//  R7 build-apk.yml: «Reusar lo ya verde» antes de Kotlin; Kotlin antes de Chromium (falla rápido); los pasos del simulador dependen del reuso
//  R8 la espera avisa un trabajo ROJO de una corrida que sigue (no a los 40 min)
//  R9 el reparto (ci_partes.js): cada prueba de ci.js cae en UNA de las partes, siempre la misma aunque se añadan otras; cambiar la tabla
//     hace correr las 12 (R5_reparto_corre)
//  R10 build-apk.yml: en rev/* la APK se compila a la vez que las pruebas (build_rev); en NEXOCHAT `build` sigue esperándolas
//  S7 sin poder bajar el registro (tres revisiones repitieron las ~950 por eso, 25-12): los mismos verdes por el resultado del trabajo y sus avisos
//  R13 el flujo corre las 18 partes de la tabla, una vez cada una; R14 Kotlin en su propio trabajo, y sin su verde no se publica (T-LENTA, 25-12)
//  K1-K8 Kotlin, solo lo rojo (dueño 26-12; rev/3fd61ec: una clase roja, arreglo en ella, y se repetían las 196): la roja y lo que toca lo
//     cambiado; ante la duda todas; lo que conserva su verde pasa a la siguiente revisión y vale un día; el flujo usa lo que se eligió
//  R12 bajar Chromium y sus letras tiene tope por intento (18 min atorado en una parte de rev/1bf201c)
// Uso: node reusoci.js
'use strict';
const fs = require('fs');
const path = require('path');
const { decideKotlin, sinPruebas } = require('./reuso_ci'), { afectadas, verdesDe, verdesPorAvisos, reparte } = require('./solo_rojo');
const { eligeKotlin, lineaVerde, DIR: KD } = require('./kotlin_rojo');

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
const G = ['a.js', 'b.js', 'pura.js', 'nov.js'];
const D = (cambiados, extra) => { const x = afectadas(Object.assign({ guiones: G, cambiados, mapa, base: 'b0', edadH: 1, leer, leerBase: leer, elige }, extra || {})); return x.todas ? 'TODAS' : [...x.cuales.keys()].sort().join(); };

const kt = ['tests/kotlin/src/test/kotlin/BigFileTest.kt'];
ok('R1_kotlin_solo_no_toca_simulador', D(kt) === '', D(kt));
{ const T = '2026-12-28T06:32:27.1279946Z ', roja = T + 'XTest > y FAILED\n' + T + '> Could not GET \'x\'', red = T + '> Could not GET \'https://repo.maven.apache.org/x.pom\'. Received status code 429 from server';
  ok('R1b_sin_red_no_es_base', sinPruebas('failure', red) && !sinPruebas('failure', roja) && !sinPruebas('success', red) && !sinPruebas('failure', T + 'e: file:///x.kt:1:1 Unresolved\n' + red) && !sinPruebas('failure', null)); } // 28-12, rev/4c254b0
ok('R1_kotlin_corre', decideKotlin(kt).reusa === false && decideKotlin(['src/x.js', 'docs/a.md']).reusa === true);
ok('R2_src_solo_quien_lo_ejecuta', D(['src/x.js']) === 'a.js' && D(['src/y.js']) === 'b.js', D(['src/x.js']));
ok('R3_guion_o_ayudante', D(['tests/sim/a.js']) === 'a.js' && D(['tests/sim/ayuda.js']) === 'a.js' && D(['tests/sim/b.js']) === 'b.js');
const ciB = (l) => (f) => (f === 'tests/sim/ci.js' ? archivos[f].replace(l[0], l[1]) : leer(f));
ok('R4_linea_de_una_prueba', D(['tests/sim/ci.js'], { leerBase: ciB(["{ name: 'B',", "{ name: 'B viejo',"]) }) === 'b.js');
ok('R4_codigo_todas', D(['tests/sim/ci.js'], { leerBase: ciB(['const X = 1;', 'const X = 2;']) }) === 'TODAS');
ok('R5_docs_ninguna', D(['docs/REVISION.md', 'TRASPASO.md']) === '');
ok('R5_index_todas', D(['index.html']) === 'TODAS' && D(['tests/sim/ci_partes.json']) === 'TODAS' && D(['tests/sim/build.sh']) === 'TODAS');
const flujo = (x) => D(['.github/workflows/build-apk.yml'], { leer: (f) => (/^\.github/.test(f) ? 'a\n' + x : f === 'tests/sim/pura.js' ? "lee('.github/x')" : leer(f)), leerBase: (f) => (/^\.github/.test(f) ? 'a' : leer(f)) });
ok('R5_flujo_del_ci', flujo('  if [ 1 ]; then x') === 'pura.js' && flujo('  node-version: 24') === 'TODAS' && flujo('  # node-version nota') === 'pura.js', flujo('  if [ 1 ]; then x'));
ok('R5_novedades', D(['NOVEDADES.md']) === 'nov.js');
ok('R6_sin_mapa_todas', D(['src/y.js'], { mapa: null }) === 'TODAS');
ok('R6_lee_app_sin_mapa_corre', D(['src/y.js'], { mapa: { pruebas: { 'b.js': mapa.pruebas['b.js'] }, funciones: mapa.funciones } }) === 'a.js,b.js');

// S1 y S2: el registro de verdad, con la hora de GitHub delante
const Z = '2026-12-25T02:59:01.1234567Z ', H0 = '2026-12-25T03:00:00Z', T = (h) => Date.parse(H0) + h * 36e5;
const reg = [Z + '✓ uno (3 s)', Z + '✗ dos (con paréntesis) (4 s): salió con código 1', Z + '✗✗ dos (con paréntesis): falla también sola', Z + '✗ tres (9 s): x', Z + '≈ INESTABLE (pasa sola, falló con carga): tres (5 s) · antes: x', Z + '↺ cuatro · verde en rev/vieja 2026-12-24T20:00:00Z', Z + '✓ cinco (1 s)'].join('\n');
const v = verdesDe(reg, 'rev/roja', H0), P = ['uno', 'dos (con paréntesis)', 'tres', 'cuatro', 'cinco', 'seis'].map((name, i) => ({ name, file: i + '.js' }));
const corren = (af, h) => reparte(P, v, af, new Set(['4.js']), T(h)).corre.map((x) => x.name).join();
ok('S1_de_la_roja_valen_sus_verdes', corren({ cuales: new Map() }, 1) === 'dos (con paréntesis),tres,cinco,seis', corren({ cuales: new Map() }, 1));
ok('S1_mas_lo_que_toca_el_arreglo', corren({ cuales: new Map([['0.js', 'x']]) }, 1) === 'uno,dos (con paréntesis),tres,cinco,seis');
ok('S2_el_verde_pasa_a_la_siguiente', JSON.stringify(reparte(P, v, { cuales: new Map() }, new Set(), T(1)).salta.find((x) => x.name === 'cuatro')) === '{"name":"cuatro","de":"rev/vieja","at":"2026-12-24T20:00:00Z"}');
ok('S2_vale_un_dia', /cuatro/.test(corren({ cuales: new Map() }, 18)) && !/uno/.test(corren({ cuales: new Map() }, 18)) && /uno/.test(corren({ cuales: new Map() }, 25)));
ok('S2_ante_duda_todas', corren({ todas: 'x' }, 1).split(',').length === 6);

// S7
const cb = "  { name: 'uno', args: ['0.js'] },\n  { name: 'dos (con paréntesis)', args: ['1.js'] },\n  { name: 'tres \\'x\\'', args: ['2.js'] },";
const VA = (conclusion, avisos) => [...verdesPorAvisos({ nombres: ['uno', 'dos (con paréntesis)', "tres 'x'", 'nueva'], ciBase: cb, conclusion, avisos, de: 'rev/b', at: H0 }).keys()].join();
ok('S7_parte_verde_todas_menos_la_nueva', VA('success', []) === "uno,dos (con paréntesis),tres 'x'", VA('success', []));
ok('S7_parte_roja_menos_la_roja', VA('failure', [{ title: 'ROJA', message: 'dos (con paréntesis)' }]) === "uno,tres 'x'");
ok('S7_inestable_en_verde_se_repite', VA('success', [{ title: 'ROJA', message: 'uno' }]) === "dos (con paréntesis),tres 'x'");
ok('S7_ante_duda_ninguna', VA('failure', []) === '' && VA('cancelled', []) === '' && VA('failure', [{ title: 'ROJA', message: 'MUCHAS' }]) === '');
ok('S7_conserva_la_hora_vieja', verdesPorAvisos({ nombres: ['uno'], ciBase: cb, conclusion: 'success', avisos: [{ title: 'REUSO', message: '2020-01-01T00:00:00Z' }], de: 'rev/b', at: H0 }).get('uno').at === '2020-01-01T00:00:00Z');

// S3: las pruebas de verdad de ci.js, todas verdes en la revisión anterior
const ROOT = path.join(__dirname, '../..'), real = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return null; } };
const todas = [...real('tests/sim/ci.js').matchAll(/\{ name: '((?:[^'\\]|\\.)*)'[^\n]*?args: \['([^']+)'/g)].map((m) => ({ name: m[1], file: m[2] })), segs = require('./rapidas').tabla();
const baratas = new Set(todas.map((x) => x.file).filter((f) => segs[f] >= 0)), verdeT = new Map(todas.map((x) => [x.name, { de: 'rev/x', at: H0 }]));
const pesan = (cambiados, leerBase, extra) => { const af = afectadas(Object.assign({ guiones: [...new Set(todas.map((x) => x.file))], cambiados, mapa: null, base: 'b', edadH: 1, leer: real, leerBase, elige }, extra || {})); return af.todas ? ['TODAS ' + af.todas] : reparte(todas, verdeT, af, baratas, T(1)).corre.filter((x) => !baratas.has(todas.find((y) => y.name === x.name).file)).map((x) => x.name); };
const css = 'src/styles/nexo_theme.css', pc = pesan([css], (f) => (f === css ? real(f).replace(/min-height:\s*44px/, 'min-height:43px') : real(f)));
r.S3_css_pesan = pc.length; r.S3_total = todas.length;
ok('S3_GUARDIA_un_css_no_repite_todo', pc.length > 0 && pc.length < todas.length * 0.15, pc.length + ' de ' + todas.length + ' ' + (pc[0] || ''));
const lat = pesan(['tests/sim/latigo.js'], real); ok('S3_GUARDIA_una_prueba_solo_ella', lat.length === todas.filter((x) => x.file === 'latigo.js').length, lat.length + '');

// S4: x.js lo ejecutan todas menos una
const muchas = Array.from({ length: 200 }, (_, i) => 't' + i + '.js'), mM = { pruebas: Object.fromEntries(muchas.map((g, i) => [g, i ? { 'src/press.js': [1] } : { 'src/y.js': [1] }])), funciones: { 'src/press.js': 3 } };
const lM = (f) => (f === 'tests/sim/t7.js' ? "abre('press.js')" : f === 'src/press.js' ? 'export function installPress() {}' : ''), A = (arreglo) => afectadas({ guiones: muchas, cambiados: ['src/press.js'], mapa: mM, base: 'b0', edadH: 1, leer: lM, leerBase: lM, elige, arreglo }).cuales;
ok('S4_arreglo_quien_mira_y_muestra', A(true).get('t7.js') === 'mira press.js' && A(true).size > 8 && A(true).size < 45, A(true).size + '');
ok('S4_apk_nueva_todas', A(false).size === 199);

// S5: ci.js de verdad
const fSal = path.join(require('os').tmpdir(), 'nx_salta_' + process.pid + '.json');
const nom = todas.find((x) => x.file === 'tamano.js'); fs.writeFileSync(fSal, JSON.stringify([nom && nom.name.replace(/\\(.)/g, '$1')]));
const s5 = (salta) => require('child_process').spawnSync(process.execPath, ['ci.js', 'builds/wip'], { cwd: __dirname, encoding: 'utf8', env: Object.assign({}, process.env, { CI_ONLY: 'tamano.js', CI_SHARD: '', CI_LISTA: '', CI_ORDEN: '', CI_TOPE_HASTA: '', CI_COBERTURA: '', CI_SALTA: salta }) }).stdout || '';
const con = s5(fSal), sin = s5(''); try { fs.unlinkSync(fSal); } catch (e) { /* */ }
ok('S5_no_corre_lo_verde', /conservan su verde/.test(con) && /pasaron \(0\)/.test(con) && /pasaron \(1\)/.test(sin), con.slice(-200));
ok('S6_misma_regla_en_local', /SR\.afectadas\(/.test(real('tests/sim/prepush.js')) && /ZONA_RONDA/.test(real('tests/sim/zona.js')) && /require\('\.\/solo_rojo'\)/.test(real('tests/sim/reuso_ci.js')) && /CI_SALTA: \$\{\{ steps\.reuso\.outputs\.salta \}\}/.test(real('.github/workflows/build-apk.yml')));

const wf = fs.readFileSync(path.join(__dirname, '../../.github/workflows/build-apk.yml'), 'utf8');
const trabajo = (n) => (wf.split(new RegExp('\\n  ' + n + ':\\n'))[1] || '').split(/\n  [a-z_]+:\n/)[0];
ok('R7_flujo', /name: Reusar lo ya verde[\s\S]*name: Pruebas Kotlin \(JVM\)/.test(trabajo('kotlin')) && /name: Reusar lo ya verde[\s\S]*name: Chromium para/.test(trabajo('tests')) &&
  /steps\.reuso\.outputs\.kotlin != 'reusa'/.test(wf) && (wf.match(/if: steps\.reuso\.outputs\.sim != 'reusa'/g) || []).length === 4 &&
  /actions: read[\s\S]*name: Reusar lo ya verde/.test(wf));
const esp = fs.readFileSync(path.join(__dirname, 'espera.js'), 'utf8');
ok('S7_registro_con_colores', /--allow-escape-sequences/.test(real('tests/sim/reuso_ci.js')));
ok('S7_conectado', /verdesPorAvisos\(/.test(real('tests/sim/reuso_ci.js')) && /title=REUSO::/.test(real('tests/sim/reuso_ci.js')) && /title=ROJA::/.test(real('tests/sim/ci.js')) && /checks: read[\s\S]*name: Reusar lo ya verde/.test(wf));
ok('R12_descarga_con_tope', (wf.match(/timeout -k 10 90 npx playwright install --with-deps/g) || []).length === 2);
// R15: Chromium se baja mientras se decide qué reusar; el paso «Chromium» espera a que acabe y, si salió mal o no acabó, lo instala como antes. Se
// corren los dos pasos de verdad del flujo con un npx de mentira
{
  const cp = require('child_process'), os = require('os'), paso = (n) => { const m = new RegExp('- name: ' + n + '\\n[\\s\\S]*?\\n        run: \\|\\n((?:          .*\\n|\\n)+)').exec(trabajo('tests')); return m ? m[1].replace(/^          /gm, '') : ''; };
  const corre = (rc) => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nx_r15_')), b = path.join(d, 'bin'); fs.mkdirSync(b); fs.mkdirSync(path.join(d, 'tests/sim'), { recursive: true });
    const pon = (n, t) => fs.writeFileSync(path.join(b, n), '#!/bin/bash\n' + t, { mode: 0o755 });
    pon('npx', 'echo x >> ' + d + '/veces; sleep 1; [ "$(wc -l < ' + d + '/veces)" -gt 1 ] && exit 0; exit ' + rc); pon('node', 'exit 0'); pon('sudo', 'exit 0');
    const env = Object.assign({}, process.env, { PATH: b + ':' + process.env.PATH, RUNNER_TEMP: d }), sh = (t, cwd) => cp.spawnSync('bash', ['-e', '-c', t.replace(/\$\{\{ matrix\.shard \}\}/g, '1')], { cwd, env, encoding: 'utf8', timeout: 30000 });
    const t0 = Date.now(), a = sh(paso('Reusar lo ya verde'), d), ms = Date.now() - t0, c = sh(paso('Chromium para las pruebas de videollamada'), path.join(d, 'tests/sim'));
    let v = 0; try { v = fs.readFileSync(d + '/veces', 'utf8').trim().split('\n').length; } catch (e) { /* no se llamó */ }
    fs.rmSync(d, { recursive: true, force: true }); return { a: a.status, espera: ms < 900, c: c.status, v };
  };
  const bien = corre(0), mal = corre(1);
  ok('R15_chromium_a_la_vez', JSON.stringify(bien) === '{"a":0,"espera":true,"c":0,"v":1}' && JSON.stringify(mal) === '{"a":0,"espera":true,"c":0,"v":2}', JSON.stringify([bien, mal]));
}
ok('R8_rojo_temprano', /function trabajoRojo\(/.test(esp) && /ROJO TEMPRANO/.test(esp) && /actions\/runs\/" \+ id \+ "\/jobs/.test(esp));

const { parteDe } = require('./ci_partes'), nombres = [...fs.readFileSync(path.join(__dirname, 'ci.js'), 'utf8').matchAll(/\{ name: '((?:[^'\\]|\\.)*)'[^\n]*?args: \[/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
const PARTES = require('./ci_partes.json').partes, cuenta = Array(PARTES + 1).fill(0); nombres.forEach((n) => { cuenta[parteDe(n, PARTES)]++; });
ok('R9_una_parte_cada_una', nombres.length > 800 && !cuenta[0] && cuenta.slice(1).every((c) => c > 0) && cuenta.reduce((a, b) => a + b, 0) === nombres.length, cuenta.join(','));
ok('R9_nueva_estable', parteDe('una prueba que no está en la tabla', PARTES) === parteDe('una prueba que no está en la tabla', PARTES, { partes: PARTES, de: { x: 3 } }) && parteDe('a', 4) <= 4);
ok('R10_build_rev', /needs: sello\n/.test(trabajo('build_rev')) && /github\.ref != 'refs\/heads\/NEXOCHAT'/.test(trabajo('build_rev')) && /steps: \*pasos_build/.test(trabajo('build_rev')) && !/contents: write/.test(trabajo('build_rev')));
ok('R11_medir_no_compite', /-ge 20 \]/.test(wf) && /startswith\("rev\/"\)/.test(wf) && /\$\{n:-0\}" -eq 0/.test(wf));
// R13: el flujo corre todas las partes de la tabla, una vez cada una; si dijeran cuentas distintas, habría pruebas que no corren y nadie lo vería
const sinNotas = (x) => x.replace(/^\s*#.*$/gm, ''), tj = trabajo('tests'), n13 = (re) => (re.exec(tj) || [])[1], lista = String(n13(/\n        shard: \[([\d, ]+)\]/) || '').split(',').map(Number);
ok('R13_todas_las_partes', PARTES === 18 && lista.join() === Array.from({ length: PARTES }, (_, i) => i + 1).join() && Number(n13(/name: tests \(\$\{\{ matrix\.shard \}\}\/(\d+)\)/)) === PARTES &&
  Number(n13(/reuso_ci\.js \$\{\{ matrix\.shard \}\} (\d+)/)) === PARTES && Number(n13(/CI_SHARD: \$\{\{ matrix\.shard \}\}\/(\d+)/)) === PARTES, lista.join());
// R14: Kotlin en su trabajo: no espera a ninguna parte, corre cuando corren las pruebas y sin su verde no se publica
ok('R14_kotlin_aparte', /needs: sello\n/.test(trabajo('kotlin')) && /if: needs\.sello\.outputs\.pruebas == 'si'/.test(trabajo('kotlin')) && /reuso_ci\.js kotlin/.test(trabajo('kotlin')) && !/gradle/i.test(sinNotas(tj)) && !/continue-on-error/.test(sinNotas(trabajo('kotlin') + tj)));
ok('R10_nexochat_espera', /needs: \[sello, tests, kotlin\]/.test(trabajo('build')) && /needs\.kotlin\.result == 'success'/.test(trabajo('build')) && /github\.ref == 'refs\/heads\/NEXOCHAT' && !cancelled\(\)/.test(trabajo('build')) && /needs\.tests\.result == 'success'/.test(trabajo('build')));

// K: el trabajo Kotlin, clase por clase, con registros de mentira iguales a los de Gradle en el CI
{
  const T = (c, x) => 'import com.nexo.ble.*\nclass ' + c + ' {\n    @Test fun uno() { ' + (x || '') + ' }\n}\n', PL = 'plugins/nexo-ble/android/src/main/java/com/nexo/ble/';
  const kf = {
    [KD + 'ATest.kt']: T('ATest', 'Alfa.hace()'), [KD + 'BTest.kt']: T('BTest', 'sueltaDeBeta(File("../vectores/v.json"))') + T('BDosTest', ''),
    [KD + 'CTest.kt']: T('CTest', 'File("netbg_helper.mjs")'), [KD + 'DTest.kt']: T('DTest', 'File("../../plugins/nexo-ble/android/src/main").walkTopDown()'),
    [KD + 'Hecho.kt']: 'internal object Hecho { }\n', [PL + 'Alfa.kt']: 'object Alfa {\n}\n', [PL + 'Beta.kt']: 'class Beta\ninternal fun sueltaDeBeta(f: File) = 1\n', [PL + 'Gama.kt']: 'class Gama\n', [PL + 'PluginZ.kt']: 'class PluginZ\n',
    'tests/kotlin/build.gradle.kts': 'include("Alfa.kt", "Beta.kt", "Gama.kt")', 'src/net/net_link.js': "import { x } from './hondo.js';", 'src/net/hondo.js': '', 'src/ui/x.js': '',
    '.github/workflows/build-apk.yml': 'jobs:\n  kotlin:\n    a: 1\n  build:\n    b: 1\n',
  };
  const L = (f) => (f in kf ? kf[f] : null), ts = '2026-12-26T21:21:42.2540792Z ', AT = '2026-12-26T21:30:54Z', TODAS5 = ['ATest', 'BTest', 'BDosTest', 'CTest', 'DTest'];
  const reg = (rojas, o) => { const q = Object.assign({ corren: TODAS5, traen: [], fin: true }, o || {}); return q.traen.concat(q.corren.map((c) => c + ' > uno ' + (rojas.includes(c) ? 'FAILED' : 'PASSED')), ['    java.lang.NullPointerException'],
    !q.fin ? [] : rojas.length ? [q.corren.length + ' tests completed, ' + rojas.length + ' failed', 'BUILD FAILED in 11m 47s'] : ['BUILD SUCCESSFUL in 11m']).map((l) => ts + l).join('\r\n'); };
  const E = (cambiados, rojas, o) => eligeKotlin(Object.assign({ conclusion: rojas.length ? 'failure' : 'success', registro: reg(rojas), de: 'rev/base', at: AT, ahora: Date.parse(AT) + 36e5, cambiados, archivos: Object.keys(kf).filter((f) => f.startsWith(KD)).map((f) => path.basename(f)), leer: L, leerBase: L }, o || {}));
  const C = (...a) => { const e = E(...a); return e.todo ? 'TODO ' + e.todo : e.corre.map((c) => c.clase).join(); }, todo = (x, re) => /^TODO /.test(x) && re.test(x);
  ok('K1_roja_y_su_arreglo_solo_esa', C([KD + 'ATest.kt', 'docs/a.md', 'src/ui/x.js'], ['ATest']) === 'ATest', C([KD + 'ATest.kt'], ['ATest']));
  ok('K1_la_roja_corre_aunque_se_toque_otra', C([KD + 'BTest.kt'], ['ATest']) === 'ATest,BTest,BDosTest');
  ok('K2_kt_cambiado_sus_pruebas', C([PL + 'Alfa.kt'], []) === 'ATest,DTest' && C([PL + 'Beta.kt'], []) === 'BTest,BDosTest,DTest' && C([PL + 'PluginZ.kt'], ['CTest']) === 'CTest,DTest', C([PL + 'Beta.kt'], []));
  ok('K2_vector_quien_lo_lee', C(['tests/vectores/v.json'], ['ATest']) === 'ATest,BTest,BDosTest');
  ok('K2_codigo_de_la_app', C(['src/net/hondo.js'], ['ATest']) === 'ATest,CTest');
  const dudas = { gradle: C(['tests/kotlin/build.gradle.kts'], ['ATest']), ayudante: C([KD + 'Hecho.kt'], ['ATest']), androidmentira: C(['tests/kotlin/src/androidmentira/kotlin/Os.kt'], ['ATest']), helper: C(['tests/kotlin/netbg_helper.mjs'], ['ATest']),
    nadie: C([PL + 'Gama.kt'], ['ATest']), res: C(['plugins/nexo-ble/android/src/main/res/x.xml'], ['ATest']), muchos: C(Array.from({ length: 13 }, (_, i) => PL + 'P' + i + '.kt'), ['ATest']), regla: C(['tests/sim/kotlin_rojo.js'], ['ATest']),
    flujo: C(['.github/workflows/build-apk.yml'], ['ATest'], { leerBase: (f) => (/^\.github/.test(f) ? L(f).replace('a: 1', 'a: 2') : L(f)) }) };
  const sin = Object.keys(dudas).filter((k) => !todo(dudas[k], /./)); ok('K3_duda_todo', !sin.length, sin.join());
  ok('K3_otro_trabajo_del_flujo_no', C(['.github/workflows/build-apk.yml'], ['ATest'], { leerBase: (f) => (/^\.github/.test(f) ? L(f).replace('b: 1', 'b: 2') : L(f)) }) === 'ATest');
  ok('K4_sin_registro_o_cortada', todo(C([], ['ATest'], { registro: '' }), /sin decir/) && todo(C([], [], { registro: null }), /completo/) && todo(C([], ['ATest'], { conclusion: 'cancelled' }), /cort/) && todo(C([], ['ATest'], { registro: reg(['ATest'], { fin: false }) }), /sin decir/) &&
    todo(C([], ['ATest'], { registro: reg(['ATest']).replace('BTest > uno PASSED', 'pega') }), /no cuadra/) && todo(C([], ['ATest'], { registro: ts + "e: file.kt:3 Unresolved reference\n" + ts + 'BUILD FAILED in 40s' }), /sin decir/) && todo(C([], [], { registro: reg([], { fin: false }) }), /completo/));
  ok('K5_base_de_mas_de_un_dia', todo(C([], ['ATest'], { ahora: Date.parse(AT) + 25 * 36e5 }), /día/));
  // el verde pasa a la siguiente: la base corrió solo ATest (otra vez roja) y las demás las traía escritas, con su fecha
  const e1 = E([KD + 'ATest.kt'], ['ATest']), traen = e1.salta.map(lineaVerde), e2 = E([KD + 'ATest.kt'], ['ATest'], { registro: reg(['ATest'], { corren: ['ATest'], traen }), de: 'rev/dos', at: '2026-12-27T10:00:00Z', ahora: Date.parse('2026-12-27T11:00:00Z') });
  ok('K6_el_verde_pasa', e1.salta.length === 4 && e2.corre.length === 1 && e2.salta.length === 4 && e2.salta.every((x) => x.de === 'rev/base' && x.at === AT));
  ok('K6_y_vale_un_dia', E([], ['ATest'], { registro: reg(['ATest'], { corren: ['ATest'], traen }), de: 'rev/dos', at: '2026-12-27T21:00:00Z', ahora: Date.parse('2026-12-27T22:00:00Z') }).corre.length === 5);
  ok('K7_clase_nueva_corre', C([PL + 'PluginZ.kt'], [], { registro: reg([], { corren: ['ATest', 'BTest', 'CTest', 'DTest'] }) }) === 'BDosTest,DTest');
  const kj = trabajo('kotlin');
  ok('K8_flujo_usa_lo_elegido', /KT_PRUEBAS: \$\{\{ steps\.reuso\.outputs\.pruebas \}\}/.test(kj) && /build\.sh wip\) && gradle --no-daemon test \$KT_PRUEBAS\n/.test(kj));
}

r.fallos = fallos;
r.resultado = fallos.length ? 'FALLO' : 'OK';
console.log('REUSOCI ' + JSON.stringify(r));
process.exit(fallos.length ? 1 : 0);
