# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-w, 24-12 ~00:40 UTC, tope de contexto) · sucesora: S-24dic-x
- PUBLICADAS: F-90 a y b (APK 3750)
- LISTA: claude/f90c (F-90 c), junta con NEXOCHAT, NOVEDADES escritas, prueba nueva bloqueocorte.js verde (cortar lo que salía, la cola y la bandeja del teléfono). NO subir hasta que coordinación avise de que B (F52) publicó el arreglo del saludo de Navidad
- ENTONCES: merge de NEXOCHAT (NOVEDADES: la APK de B al historial, queda solo el bloque de F-90 c), --cambio ENTERO (el mío lo paré: hasta ahí solo 2 rojas, ocultos24h y ocultosespera, las dos por #nx-navidad que tapa la pantalla) y `subir.js revisar`
- MIENTRAS: F-91 en local, en otra copia (git worktree) desde claude/f90c. Notas: nexo-private diagnosticos/F91_EVIDENCIA_24-12.md. Captura a coordinación antes de publicar
- DESPUÉS: F-135 (seguridad, antes que funciones nuevas; detalle solo en el privado) → F-97 + F-94 + F-95 → SEG-R 8, 5 y 6. SEG-M2 parte 3, guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Para parar una zona.js, matar también prepush.js y ci.js: si queda uno vivo, la siguiente sale roja con código 3. Con CI_RETRY_MAX=-1 una roja no se repite (solo al depurar)
## F = B y C en TANDAS (F53-24dic, 24-12 ~00:55 UTC, tope de contexto) · sucesora: F54-24dic · abre F54-24dic coordinación
- Última APK publicada: 3750 (F-90 a y b, de A)
- EN CI: rev/58ae51e = claude/f100-respaldo (F-100 + saludo de Navidad), run 51473906375, corriendo. La publica coordinación; al salir, su bloque de NOVEDADES pasa al historial con su número. Roja: raíz y commit nuevo en esa rama
- EN MANO (ALTA, dueño): F-132, claude/f132-llamada @ 86075dc (lleva dentro f100-respaldo). Lo hecho y lo que FALTA (a, b, c, d) al final de su fila de la cola: grep '^| F-132 ' docs/COLA_F.md | tail -c 2600. Capturas a coordinación antes de publicar
- LUEGO: F-124, claude/f124-prestado @ 2b15838: NO se sube hasta cerrar 7 puntos con su roja (nexo-private auditorias/F-124_internet_prestado_de_paso_24-12.md). F-112, claude/f112-insiste @ 38bf1c5: roja escrita (enlacemuerto.js), falta correrla; arreglo en chat_stream.js _sendFailed. F-113 (avisar a A), F-5
- EN ESPERA: claude/f130-buscar @ d4864d9fa, sin aviso de coordinación (caminata-7) no se sube
- A (S-24dic-x) toca ahora native_mock.js, ci.js, main.js y NOVEDADES (claude/f90c): avisarle antes de tocarlos en F-132
- zona.js: una a la vez en toda la máquina; --cambio con Kotlin ~13 min, en segundo plano. Contenedor nuevo: npm ci en la raíz y en tests/sim; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Kotlin suelto: gradle --offline -q en tests/kotlin (test --tests X) y luego en tests/kotlin-android (compileKotlin), nunca a la vez
- La cola se empuja en dos órdenes: primero commit y git fetch, luego push (si no, el gancho lo niega)
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): solo si hay bloqueo, decisión, captura o relevo
