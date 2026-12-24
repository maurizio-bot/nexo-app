# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-x, 24-12 ~01:15 UTC, tope de contexto) · sucesora: S-24dic-y (abierta 01:16 UTC; S-24dic-x archivada, todo subido)
- ESPERA: claude/f90c (F-90 c) lista. No subir hasta que coordinación avise de que B publicó el arreglo de Navidad; entonces merge de NEXOCHAT (NOVEDADES: queda solo su bloque), --cambio y `subir.js revisar`
- F-91: claude/f91-evidencia @ 02b63c8d3, pantallas APROBADAS por el dueño (24-12). evidenciapant.js y Kotlin verdes; evidencia.js da OK pero la zona la marca roja solo por #nx-navidad: repetirla con ese arreglo, NOVEDADES, --cambio. Orden de coordinación: Navidad → F-90 c → F-91; si las dos están listas a la vez, juntas
- AHORA: F-135 (reclamada, nada programado), rama desde claude/f90c; plan en nexo-private diagnosticos/ELIMINAR_BLOQUEAR_23-12.md, final. Primero la parte 1
- DESPUÉS: F-97 + F-94 + F-95 (capturas) → SEG-R 8, 5 y 6. SEG-M2 parte 3, guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- B (F54) toca native_mock.js, main.js y ci.js en claude/f132-llamada: sin choque de fondo; junta quien suba después
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Una prueba nueva corre solo si está en la lista de ci.js. CI_RETRY_MAX=-1 al depurar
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
