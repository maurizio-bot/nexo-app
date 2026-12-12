// PASO 2 de docs/REVISION.md (dueño 08-12: «reglas inquebrantables… bloqueos reales»): las pruebas de la ZONA de lo que cambiaste,
// AL MOMENTO, antes de cada commit con código. Corre prepush.js con base = HEAD (elige por la misma regla fija, pero solo con lo que
// aún no está en un commit) y, en verde, sella la carpeta. El gancho de Bash (gancho_bash.js) NIEGA `git commit` con código si la
// carpeta no tiene este sello o cambió después. PORQUÉ: el 08-12 la sesión de arreglos 3247 tocó ~100 archivos y probó solo al final
// (revisión de 2 h): los fallos salieron de uno en uno, 4 vueltas de 2 h y ninguna APK en toda la noche.
// Uso: node tests/sim/zona.js   (en la carpeta del repo o de un worktree; nada que probar = sella igual)
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync, execSync } = require('child_process');
const HU = require('./huella');
const ROOT = path.resolve(__dirname, '../..');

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
if (cambios.length) {
  console.log('Zona: ' + cambios.length + ' archivo(s) de código sin commit → pruebas de su zona (prepush.js --base HEAD)');
  // TOPE DE 5 MIN (dueño 12-12 20:05: «zona local con tope de 5 min: solo pruebas de los archivos tocados + compileKotlin +
  // compileTestKotlin; el resto lo corre el CI»): pasada la hora ci.js no empieza ninguna prueba más (CI_TOPE_HASTA); van primero las
  // que ejecutan lo cambiado y las rápidas (orden de prepush). Las que quedan sin correr las corre la revisión del CI (rev/*, 12 partes).
  const env = Object.assign({}, process.env, { CI_TOPE_HASTA: String(Date.now() + (Number(process.env.ZONA_TOPE_MIN) || 5) * 60e3) });
  const r = spawnSync(process.execPath, [path.join(__dirname, 'prepush.js'), '--base', 'HEAD'], { cwd: ROOT, stdio: 'inherit', env });
  ok = r.status === 0;
} else console.log('Zona: sin código cambiado desde el último commit.');
// B21 (10-12, causa medida): Kotlin cambiado → se compilan sus tipos AQUÍ (tests/kotlin-android, sin SDK de Android). PORQUÉ: el 10-12
// el lado nativo de (b)8 se escribió sin compilar; un error de Kotlin solo salía en el CI (~40 min) o en la APK. Sin red para Gradle
// (ese día Maven respondía 429) no se puede comprobar: se dice fuerte y el sello lo anota; un error de compilación deja la zona en rojo.
let kotlin = null;
// 12-12 20:05 (dueño): también compileTestKotlin de tests/kotlin (las pruebas JVM del CI: #3306 cayó por BigFileTest.kt)
if (ok && cambios.some((c) => /\.kt$|^plugins\/.*\/android\/|^tests\/kotlin\//.test(c))) {
  for (const [dir, tarea] of [['tests/kotlin-android', 'compileKotlin'], ['tests/kotlin', 'compileTestKotlin']]) {
    let est = null;
    for (let i = 0; i < 3 && est !== 'ok' && est !== 'error'; i++) {
      if (i) execSync('sleep ' + (15 << i));
      const k = spawnSync('gradle', ['--no-daemon', '-q', tarea], { cwd: path.join(ROOT, dir), encoding: 'utf8', timeout: 20 * 60e3 });
      const txt = (k.stdout || '') + (k.stderr || '');
      if (k.status === 0) est = 'ok';
      else if (/^e: /m.test(txt)) { est = 'error'; console.log(dir + ' ' + tarea + ':\n' + txt.split('\n').filter((l) => /^e: /.test(l)).slice(0, 8).join('\n')); }
      else est = 'sin red';
    }
    kotlin = kotlin === 'error' || est === 'error' ? 'error' : kotlin === 'sin red' || est === 'sin red' ? 'sin red' : est;
  }
  if (kotlin === 'ok') console.log('✓ Kotlin: compilan los tipos del plugin (tests/kotlin-android) y las pruebas JVM (tests/kotlin).');
  else if (kotlin === 'error') { console.log('✗ Kotlin NO compila (arriba los errores).'); ok = false; }
  else console.log('⚠ KOTLIN SIN COMPILAR (Gradle no bajó sus dependencias): el CI lo compila; revisa a mano los tipos y dilo en el commit.');
}
if (!ok) { console.log('✗ ZONA EN ROJO: no hay sello; arreglar y volver a correr node tests/sim/zona.js (el commit de código queda negado).'); process.exit(1); }
if (HU.huella(ROOT) !== h0) { console.log('✗ El código cambió mientras corrían las pruebas: sin sello; volver a correr node tests/sim/zona.js.'); process.exit(1); }
fs.mkdirSync(path.dirname(HU.ZONA(ROOT)), { recursive: true });
fs.writeFileSync(HU.ZONA(ROOT), JSON.stringify(Object.assign({ huella: h0, at: new Date().toISOString(), archivos: cambios.length }, kotlin ? { kotlin } : {})));
require('./candado').refrescar(ROOT); // B7: el candado sigue vivo mientras la sesión trabaja
console.log('✓ ZONA EN VERDE: sellada (' + h0.slice(0, 10) + '). Ya se puede hacer el commit (sin tocar nada más).');
