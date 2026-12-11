# Parte 2 de docs/parches/metodo_10-12.md: cambios en archivos de los bloqueos (B5) que la sesión de revisión no podía escribir.
# Uso (desde la raíz del repo, sesión en modo «Default»): python3 docs/parches/metodo_10-12_ganchos.py
# Cada cambio comprueba que el texto de origen esté tal cual; si algo no cuadra, para sin escribir nada.
import sys

def cambia(p, pares):
    s = open(p, encoding='utf-8').read()
    for viejo, nuevo in pares:
        if s.count(viejo) != 1:
            sys.exit('✗ ' + p + ': no encuentro (o hay más de uno): ' + viejo[:80])
        s = s.replace(viejo, nuevo, 1)
    return s

salidas = {}

# ---------- tests/sim/gancho_bash.js: B18 (esperas con sleep) y B19 (pruebas aflojadas) ----------
salidas['tests/sim/gancho_bash.js'] = cambia('tests/sim/gancho_bash.js', [
("""//   B7 `git commit` con código si esta sesión no tiene el candado de código""",
"""//   B18 esperas con bucles de `sleep` o sleep ≥ 30 s (se espera con tests/sim/espera.js);
//   B19 `git commit` que cambia comprobaciones de pruebas existentes sin «Prueba-cambiada: <porqué medido>» en el mensaje;
//   B7 `git commit` con código si esta sesión no tiene el candado de código"""),
("""// B1: commit con código sin la zona sellada
function revisarCommit(x) {""",
"""// B19 (10-12, causa medida): comprobaciones de pruebas que YA existían cambiadas o quitadas. PORQUÉ: el 10-12 una sesión cambió
// `=== 3` por `>= 3` en bgcupo.js para verla verde, sin buscar de dónde salía el 4.º sobre (14:13 UTC). Cambiar una comprobación puede
// ser correcto (el dueño cambió el comportamiento, la prueba medía mal), pero entonces el porqué MEDIDO va en el commit, a la vista.
const CHECK = /===|!==|<=|>=|[^=!<>]==[^=]|\\bok\\s*\\(|\\bassert|\\bexpect\\(|\\bchecks\\s*:|\\.test\\(|\\bresultado\\b|\\bfallos\\b/;
function pruebasCambiadas(raiz) {
  let out = ''; try { out = sh('git diff HEAD -U0 --diff-filter=M -- tests/sim tests/kotlin tests/kotlin-android tests/vectores', raiz); } catch (e) { return []; }
  const res = []; let f = '';
  for (const l of out.split('\\n')) {
    if (l.startsWith('+++ ')) { f = l.replace(/^\\+\\+\\+ b\\//, ''); continue; }
    if (!l.startsWith('-') || l.startsWith('---')) continue;
    const t = l.slice(1).trim();
    if (!t || t.startsWith('//') || t.startsWith('#') || t.startsWith('*')) continue;
    if (CHECK.test(t)) res.push(f + ': ' + t.slice(0, 90));
  }
  return res;
}
function mensajeDe(x, cmd) {
  const i = x.args.findIndex((a) => a === '-F' || a === '--file');
  if (i >= 0 && x.args[i + 1]) { try { return fs.readFileSync(path.resolve(x.dir, quita(x.args[i + 1])), 'utf8'); } catch (e) { /* */ } }
  return String(cmd || '');
}

// B1: commit con código sin la zona sellada
function revisarCommit(x, cmd) {"""),
("""  if (sinCandado) return { no: 'commit con código negado: ' + sinCandado + '.' };
  if (guard.length)""",
"""  if (sinCandado) return { no: 'commit con código negado: ' + sinCandado + '.' };
  const aflojadas = pruebasCambiadas(raiz);
  if (aflojadas.length && !/Prueba-cambiada:\\s*\\S[^\\n]{19,}/.test(mensajeDe(x, cmd))) {
    return { no: 'commit negado (B19, docs/REVISION.md): cambia o quita comprobaciones de pruebas que ya existían (' + aflojadas.slice(0, 2).join(' · ') +
      (aflojadas.length > 2 ? ' …' : '') + '). Una prueba NO se afloja para que pase: busca la causa del valor que da. Si de verdad cambió el comportamiento ' +
      '(decisión del dueño) o la prueba medía mal, pon el porqué MEDIDO en el mensaje: -m "…" -m "Prueba-cambiada: <qué se midió y por qué el valor nuevo es el correcto>".' };
  }
  if (guard.length)"""),
("""  const gs = gits(cmd, cwd);
  for (const x of gs) if (x.sub === 'commit') { const r = revisarCommit(x); if (r) return r; }""",
"""  // B18 (10-12, causa medida): esperar con bucles de `sleep` hacía ver el aviso del CI hasta 19 min tarde; se espera con espera.js,
  // que corta en cuanto la zona o el CI terminan
  if (/\\b(for|while|until)\\b[\\s\\S]*\\bsleep\\s+\\d/.test(cmd) || /\\bsleep\\s+(\\d{3,}|[3-9]\\d)\\b/.test(cmd)) {
    return { no: 'espera negada (B18, docs/REVISION.md): no se espera con bucles de sleep ni sleep ≥ 30 s. Usa `node tests/sim/espera.js [--log <registro de la zona>]`: ' +
      'corta en cuanto termina la zona o un CI (y dice qué hacer), con tope de 9 min. Mientras corre la zona, adelanta el paquete siguiente.' };
  }
  const gs = gits(cmd, cwd);
  for (const x of gs) if (x.sub === 'commit') { const r = revisarCommit(x, cmd); if (r) return r; }"""),
])

# ---------- tests/sim/zona.js: B20 (una zona a la vez) y B21 (Kotlin compila en la zona) ----------
salidas['tests/sim/zona.js'] = cambia('tests/sim/zona.js', [
("""const h0 = HU.huella(ROOT);
let ok = true;""",
"""// B20 (10-12, causa medida): UNA zona a la vez. Dos juntas se roban la máquina y dan rojas falsas por carga (TRASPASO 10-12); ese día
// una sesión lanzó dos por error (13:57 UTC) y otra vez a las 14:08 (el comando de antes ya la había lanzado).
const otra = execSync('ps -eo pid=,args=', { encoding: 'utf8' }).split('\\n').map((l) => l.trim().split(/\\s+/))
  .find((t) => Number(t[0]) !== process.pid && /(^|\\/)node$/.test(t[1] || '') && /(^|\\/)zona\\.js$/.test(t[2] || ''));
if (otra) { console.log('✗ Ya corre otra zona (pid ' + otra[0] + '): una a la vez (B20). Espérala con `node tests/sim/espera.js` y vuelve a correr esta.'); process.exit(1); }
const h0 = HU.huella(ROOT);
let ok = true;"""),
("""} else console.log('Zona: sin código cambiado desde el último commit.');""",
"""} else console.log('Zona: sin código cambiado desde el último commit.');
// B21 (10-12, causa medida): Kotlin cambiado → se compilan sus tipos AQUÍ (tests/kotlin-android, sin SDK de Android). PORQUÉ: el 10-12
// el lado nativo de (b)8 se escribió sin compilar; un error de Kotlin solo salía en el CI (~40 min) o en la APK. Sin red para Gradle
// (ese día Maven respondía 429) no se puede comprobar: se dice fuerte y el sello lo anota; un error de compilación deja la zona en rojo.
let kotlin = null;
if (ok && cambios.some((c) => /\\.kt$|^plugins\\/.*\\/android\\//.test(c))) {
  for (let i = 0; i < 3 && kotlin !== 'ok' && kotlin !== 'error'; i++) {
    if (i) execSync('sleep ' + (15 << i));
    const k = spawnSync('gradle', ['--no-daemon', '-q', 'compileKotlin'], { cwd: path.join(ROOT, 'tests/kotlin-android'), encoding: 'utf8', timeout: 20 * 60e3 });
    const txt = (k.stdout || '') + (k.stderr || '');
    if (k.status === 0) kotlin = 'ok';
    else if (/^e: /m.test(txt)) { kotlin = 'error'; console.log(txt.split('\\n').filter((l) => /^e: /.test(l)).slice(0, 8).join('\\n')); }
    else kotlin = 'sin red';
  }
  if (kotlin === 'ok') console.log('✓ Kotlin: los tipos del plugin compilan (tests/kotlin-android).');
  else if (kotlin === 'error') { console.log('✗ Kotlin NO compila (arriba los errores).'); ok = false; }
  else console.log('⚠ KOTLIN SIN COMPILAR (Gradle no bajó sus dependencias): el CI lo compila; revisa a mano los tipos y dilo en el commit.');
}"""),
("""fs.writeFileSync(HU.ZONA(ROOT), JSON.stringify({ huella: h0, at: new Date().toISOString(), archivos: cambios.length }));""",
"""fs.writeFileSync(HU.ZONA(ROOT), JSON.stringify(Object.assign({ huella: h0, at: new Date().toISOString(), archivos: cambios.length }, kotlin ? { kotlin } : {})));"""),
])

# ---------- docs/REVISION.md: los bloqueos nuevos y los pasos que cambian ----------
salidas['docs/REVISION.md'] = cambia('docs/REVISION.md', [
("""3. **Tren:** mientras revisa, la sesión sigue con el paquete siguiente en su rama (`rev/<n>` no se mueve; el CI no se cancela).""",
"""3. **Tren:** mientras revisa, la sesión sigue con el paquete siguiente en su rama (`rev/<n>` no se mueve; el CI no se cancela).
   **Publicar antes de revisar otra (B17, 10-12):** `revisar` se niega si hay otra revisión verde sin publicar o en curso que no va dentro
   de esta: primero `publicar` (o `subir.js descartar <sha>` si ya no sirve), o se junta esa rama aquí y se revisa encima. PORQUÉ: el
   10-12 la calma se revisó 32 s antes de publicar la pausa Bluetooth; su CI verde (#3280) no se pudo publicar y se repitió entero."""),
("""3. **Esperar con un solo comando** que espera el hecho (`until grep … registro`) o con `send_later`; nunca preguntar cada minuto.""",
"""3. **Esperar solo con `node tests/sim/espera.js [--log <registro>]`** (B18): corta en cuanto termina la zona o un CI y dice qué hacer;
   los bucles de `sleep` se niegan. Mientras la zona corre (no otra zona: B20), se adelanta el paquete siguiente en otra carpeta.
   PORQUÉ (10-12): con bucles de 9,5 min el aviso del CI se vio 19 y 13 min tarde, y ~130 de 150 min fueron solo de espera."""),
("""Prueba de los bloqueos: `node tests/sim/ganchos.test.js` (también en el CI, `GANCHOS`).""",
"""| B16 | Mapa de cobertura | Que la zona elija sin mapa en silencio: el CI deja el mapa en la rama `mapa-cobertura` (se baja por git; el artefacto venía de un almacén que la red de las sesiones no alcanza) y, sin mapa, `prepush.js` lo dice en rojo | `build-apk.yml` + `cobertura_baja.js` + `prepush.js` |
| B17 | Publicar antes de revisar | `subir.js revisar` con otra revisión verde sin publicar o en curso que no va dentro de esta | `tests/sim/subir.js` |
| B18 | Esperas | Bucles de `sleep` o `sleep` ≥ 30 s: se espera con `tests/sim/espera.js` (corta al terminar la zona o el CI) | `gancho_bash.js` + `espera.js` |
| B19 | Pruebas aflojadas | Commit que cambia o quita comprobaciones de pruebas existentes sin `Prueba-cambiada: <porqué medido>` en el mensaje | `gancho_bash.js` |
| B20 | Una zona a la vez | Correr `zona.js` con otra zona corriendo (rojas falsas por carga) | `tests/sim/zona.js` |
| B21 | Kotlin en la zona | Sellar una zona con Kotlin cambiado que no compila (`tests/kotlin-android`); sin red para Gradle lo dice en el sello y en pantalla | `tests/sim/zona.js` |

**Por qué B16–B21 (medido el 10-12, sesión «parches 10-12», 05:44–08:14 México):** 1 APK en 2,5 h; ~130 min de espera: cada zona de
archivos comunes ~65 min porque `prepush.js` nunca tuvo mapa (regla D: 244 de 549 pruebas para 2 archivos); un CI verde tirado por
revisar antes de publicar; avisos del CI vistos 13–19 min tarde por esperar con `sleep`; dos zonas juntas por error; una prueba
aflojada (`=== 3` → `>= 3`) sin buscar la causa; Kotlin escrito sin compilar. Cada bloqueo cierra una de esas causas.

Prueba de los bloqueos: `node tests/sim/ganchos.test.js` (también en el CI, `GANCHOS`)."""),
])

if '--mostrar' in sys.argv:  # solo imprime cómo quedaría un archivo (para revisar su sintaxis sin escribirlo)
    sys.stdout.write(salidas[sys.argv[sys.argv.index('--mostrar') + 1]]); sys.exit(0)
if '--probar' in sys.argv:
    sys.exit('✓ todo cuadra (no escribí nada): ' + ', '.join(salidas))
for p, s in salidas.items():
    open(p, 'w', encoding='utf-8').write(s)
print('✓ aplicado en: ' + ', '.join(salidas))
