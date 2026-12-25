// PASO 2 de docs/REVISION.md (dueño 08-12: «reglas inquebrantables… bloqueos reales»): las pruebas de la ZONA de lo que cambiaste,
// AL MOMENTO, antes de cada commit con código. Corre prepush.js con base = HEAD (elige por la misma regla fija, pero solo con lo que
// aún no está en un commit) y, en verde, sella la carpeta. El gancho de Bash (gancho_bash.js) NIEGA `git commit` con código si la
// carpeta no tiene este sello o cambió después. PORQUÉ: el 08-12 la sesión de arreglos 3247 tocó ~100 archivos y probó solo al final
// (revisión de 2 h): los fallos salieron de uno en uno, 4 vueltas de 2 h y ninguna APK en toda la noche.
// Uso antes de subir: node tests/sim/zona.js --cambio   (con `git fetch origin NEXOCHAT` hecho)
// Uso: node tests/sim/zona.js   (en la carpeta del repo o de un worktree; nada que probar = sella igual)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync, execSync } = require('child_process');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');
// ZONA COMPLETA SOLO EN CI (dueño 21-12): en local solo la prueba de la tarea → `node tests/sim/zona.js <prueba>.js` (una sola, nombrada).
// Sin argumento o con varias, fuera del CI se niega al momento, antes de tocar nada. La revisión completa es el CI de rev/* (subir.js).
const SOLO = process.argv.slice(2).filter((a) => !a.startsWith('-')).map((a) => path.basename(a));
const EN_CI = process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true';
// --cambio (dueño 23-12): ANTES de subir a rev/*, las pruebas que toca TODO lo de la rama frente a NEXOCHAT (también lo ya commiteado) y las
// rápidas, con tope de 10 min; lo que quede sin correr, el CI. PORQUÉ: 23-12, 4 rojas en 5 revisiones; dos caían en pruebas de < 1 s
// (wakeopen, nombresweb) y otra en 3 más (traducciones y vectores): 20-30 min de CI cada una.
const CAMBIO = process.argv.includes('--cambio');
if (!EN_CI && SOLO.length !== 1 && !CAMBIO) { console.log('✗ zona.js completo solo en CI (dueño 21-12). En local, solo la prueba de tu tarea: node tests/sim/zona.js <prueba>.js; antes de subir: node tests/sim/zona.js --cambio'); process.exit(1); }
if (SOLO.length === 1 && !fs.existsSync(path.join(__dirname, SOLO[0]))) { console.log('✗ la prueba ' + SOLO[0] + ' no existe en tests/sim/'); process.exit(1); }
require('./zona_deps').asegura(ROOT); // «sin deps» (21-12): contenedor nuevo → instala antes, sin rojo falso

const cambios = execSync('git status --porcelain --untracked-files=all', { cwd: ROOT, encoding: 'utf8' }).split('\n')
  .map((l) => l.slice(3).replace(/^.* -> /, '').trim()).filter(HU.cuenta);
// lo nuevo sin seguimiento también entra en la comparación con HEAD (git add -N solo lo anuncia; no cambia el contenido)
const nuevos = execSync('git ls-files --others --exclude-standard', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(HU.cuenta);
if (nuevos.length) execSync('git add -N -- ' + nuevos.map((f) => JSON.stringify(f)).join(' '), { cwd: ROOT });
// B20 (10-12, causa medida): UNA zona a la vez. Dos juntas se roban la máquina y dan rojas falsas por carga (TRASPASO 10-12); ese día
// una sesión lanzó dos por error (13:57 UTC) y otra vez a las 14:08 (el comando de antes ya la había lanzado).
const otra = execSync('ps -eo pid=,args=', { encoding: 'utf8' }).split('\n').map((l) => l.trim().split(/\s+/))
  .find((t) => Number(t[0]) !== process.pid && /(^|\/)node$/.test(t[1] || '') && /(^|\/)zona\.js$/.test(t[2] || ''));
if (otra) { console.log('✗ Ya corre otra zona (pid ' + otra[0] + '): una a la vez (B20). Espérala con `node tests/sim/espera.js` y vuelve a correr esta.'); process.exit(1); }
const h0 = HU.huella(ROOT);
let ok = true;
if (cambios.length || SOLO.length === 1 || CAMBIO) {
  const base = CAMBIO ? execSync('git merge-base HEAD origin/NEXOCHAT', { cwd: ROOT, encoding: 'utf8' }).trim() : 'HEAD';
  console.log(CAMBIO ? 'Zona del cambio: ' + base.slice(0, 7) + ' → ahora, tope 10 min' : SOLO.length === 1 ? 'Zona: solo ' + SOLO[0] + ' (' + cambios.length + ' archivo(s) sin commit)' : 'Zona: ' + cambios.length + ' archivo(s) de código sin commit → pruebas de su zona (prepush.js --base HEAD)');
  // TOPE DE 5 MIN (dueño 12-12 20:05: «zona local con tope de 5 min: solo pruebas de los archivos tocados + compileKotlin +
  // compileTestKotlin; el resto lo corre el CI»): pasada la hora ci.js no empieza ninguna prueba más (CI_TOPE_HASTA); van primero las
  // que ejecutan lo cambiado y las rápidas (orden de prepush). Las que quedan sin correr las corre la revisión del CI (rev/*, 12 partes).
  const env = Object.assign({}, process.env, { CI_TOPE_HASTA: String(Date.now() + (Number(process.env.ZONA_TOPE_MIN) || (CAMBIO ? 10 : 5)) * 60e3) });
  if (CAMBIO) { env.PREPUSH_SIGUE = '1'; env.ZONA_CAMBIO = '1'; if (!cambios.length) env.ZONA_RONDA = path.resolve(ROOT, execSync('git rev-parse --git-dir', { cwd: ROOT, encoding: 'utf8' }).trim(), 'nexo_ronda.json'); } // todas las rojas de una vez, no solo la primera
  if (SOLO.length === 1) { env.PREPUSH_SOLO = SOLO[0]; env.PREPUSH_SIN_CACHE = '1'; delete env.CI_TOPE_HASTA; } // la prueba nombrada corre siempre (sin tope)
  const r = spawnSync(process.execPath, [path.join(__dirname, 'prepush.js'), '--base', base], { cwd: ROOT, stdio: 'inherit', env });
  ok = r.status === 0;
} else console.log('Zona: sin código cambiado desde el último commit.');
// 15-12 (coordinador 19:19, rojo #3507: NetBg.kt 1001 líneas ya commiteado): las estáticas baratas (tamaño, nombres sin definir) corren
// SIEMPRE, haya o no código sin commit (arriba solo se prueba lo que cambió desde HEAD).
if (!require('./zona_estaticas').correr(ROOT).ok) ok = false;
// B21 (10-12, causa medida): Kotlin cambiado → se compilan sus tipos AQUÍ (tests/kotlin-android, sin SDK de Android). PORQUÉ: el 10-12
// el lado nativo de (b)8 se escribió sin compilar; un error de Kotlin solo salía en el CI (~40 min) o en la APK. Sin red para Gradle
// (ese día Maven respondía 429) no se puede comprobar: se dice fuerte y el sello lo anota; un error de compilación deja la zona en rojo.
let kotlin = null;
// 12-12 20:05 (dueño): también compileTestKotlin de tests/kotlin (las pruebas JVM del CI: #3306 cayó por BigFileTest.kt)
// 13-12 (dueño, causa medida): rev/0a606b9 y rev/b7c0e2a cayeron en el CI por LinkFsmTest/LinkDialTest (vector link_dial.json viejo
// tras cambiar el gemelo link_fsm.js; DUP_RSSI_DB fuera de la lista de constantes): compilar no basta, las pruebas JVM que leen los
// vectores comunes o nombran la clase cambiada se CORREN aquí cuando cambian src/, tests/vectores, tests/sim (gemelos) o Kotlin.
const kotlinTests = (() => {
  const dirT = path.join(ROOT, 'tests/kotlin/src/test/kotlin');
  let files = [];
  try { files = fs.readdirSync(dirT).filter((f) => /Test\.kt$/.test(f)); } catch (e) { return []; }
  const kts = cambios.filter((c) => /\.kt$/.test(c)).map((c) => path.basename(c, '.kt'));
  const vecs = cambios.filter((c) => /^tests\/vectores\//.test(c)).map((c) => path.basename(c));
  const gemelo = cambios.some((c) => /^src\/|^tests\/sim\/.*\.js$|^tests\/vectores\//.test(c));
  return files.filter((f) => {
    if (cambios.includes('tests/kotlin/src/test/kotlin/' + f)) return true;
    const txt = fs.readFileSync(path.join(dirT, f), 'utf8');
    if (kts.some((k) => new RegExp('\\b' + k + '\\b').test(txt))) return true;
    if (vecs.some((v) => txt.includes(v))) return true;
    return gemelo && /vectores\//.test(txt); // vectores comunes con un gemelo JS: si cambia src o el gemelo, se comprueban
  }).map((f) => path.basename(f, '.kt'));
})();
if (ok && (kotlinTests.length || cambios.some((c) => /\.kt$|^plugins\/.*\/android\/|^tests\/kotlin\//.test(c)))) {
  const pruebas = kotlinTests.length ? ['test'].concat(...kotlinTests.map((t) => ['--tests', t])) : ['compileTestKotlin'];
  for (const [dir, tarea] of [['tests/kotlin-android', ['compileKotlin']], ['tests/kotlin', pruebas]]) {
    let est = null;
    for (let i = 0; i < 3 && est !== 'ok' && est !== 'error'; i++) {
      if (i) execSync('sleep ' + (15 << i));
      const k = spawnSync('gradle', ['--no-daemon', '-q'].concat(tarea), { cwd: path.join(ROOT, dir), encoding: 'utf8', timeout: 20 * 60e3 });
      const txt = (k.stdout || '') + (k.stderr || '');
      if (k.status === 0) est = 'ok';
      else if (/^e: /m.test(txt)) { est = 'error'; console.log(dir + ' ' + tarea[0] + ':\n' + txt.split('\n').filter((l) => /^e: /.test(l)).slice(0, 8).join('\n')); }
      else if (/There were failing tests|tests completed, \d+ failed/.test(txt)) {
        est = 'error';
        const rd = path.join(ROOT, dir, 'build/test-results/test');
        let det = [];
        try {
          for (const f of fs.readdirSync(rd).filter((x) => /\.xml$/.test(x))) {
            const x = fs.readFileSync(path.join(rd, f), 'utf8');
            for (const m of x.matchAll(/<testcase name="([^"]*)" classname="([^"]*)"[^>]*>\s*<failure message="([^"]{0,200})/g)) det.push(m[2] + ' > ' + m[1] + ': ' + m[3]);
          }
        } catch (e) { /* sin informe */ }
        console.log(dir + ' test (falla):\n' + (det.slice(0, 8).join('\n') || txt.split('\n').filter((l) => /failed|FAILED/.test(l)).join('\n')));
      }
      else est = 'sin red';
    }
    kotlin = kotlin === 'error' || est === 'error' ? 'error' : kotlin === 'sin red' || est === 'sin red' ? 'sin red' : est;
  }
  if (kotlin === 'ok') console.log('✓ Kotlin: compilan los tipos del plugin (tests/kotlin-android) y las pruebas JVM (tests/kotlin)' + (kotlinTests.length ? '; pasan ' + kotlinTests.join(', ') : '') + '.');
  else if (kotlin === 'error') { console.log('✗ Kotlin NO compila o una prueba JVM falla (arriba los errores).'); ok = false; }
  else console.log('⚠ KOTLIN SIN COMPILAR (Gradle no bajó sus dependencias): el CI lo compila; revisa a mano los tipos y dilo en el commit.');
}
if (!ok) { console.log('✗ ZONA EN ROJO: no hay sello; arreglar y volver a correr node tests/sim/zona.js <prueba>.js (el commit de código queda negado).'); process.exit(1); }
if (HU.huella(ROOT) !== h0) { console.log('✗ El código cambió mientras corrían las pruebas: sin sello; volver a correr node tests/sim/zona.js.'); process.exit(1); }
fs.mkdirSync(path.dirname(HU.ZONA(ROOT)), { recursive: true });
fs.writeFileSync(HU.ZONA(ROOT), JSON.stringify(Object.assign({ huella: h0, at: new Date().toISOString(), archivos: cambios.length }, kotlin ? { kotlin } : {})));
require('./candado').refrescar(ROOT); // B7: el candado sigue vivo mientras la sesión trabaja
console.log('✓ ZONA EN VERDE: sellada (' + h0.slice(0, 10) + '). Ya se puede hacer el commit (sin tocar nada más).');
