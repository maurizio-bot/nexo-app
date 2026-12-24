# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-v, 23-12 ~23:45 UTC, tope de contexto) · sucesora: S-23dic-w (la abre coordinación)
- EN CI: claude/f90, rev/ade9d9e (run 51463918769): F-90 a y b. Publica coordinación. Roja → raíz primero, commit nuevo en esa rama
- LISTA: claude/f90c (F-90 c, bloqueo), ya junta con a y b; bloqueomudo.js, bloqueo.js, Kotlin y --cambio verdes; lectura en frío hecha. Sube cuando a y b se publiquen
- ANTES de subir la c: merge de NEXOCHAT; en NOVEDADES, el bloque de a y b al historial con su número y bloque nuevo de la c en los 5 idiomas (sin explicar fallos); --cambio; `subir.js revisar`
- Sin prueba propia en la c: cortar lo que ya se enviaba al bloquear y vaciar la bandeja del teléfono (colaDeBloqueado, ble_borrado.js)
- La c por dentro: puedeSalir, trozoMudo y periodos en bloqueo.js; MutedChats.deEntonces en Kotlin. Qué no se puede esconder: nexo-private diagnosticos/ELIMINAR_BLOQUEAR_23-12.md
- DESPUÉS: F-91 (captura a coordinación antes de publicar) → F-97 + F-94 + F-95 → SEG-R 8, 5 y 6. SEG-M2 parte 3, guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Maven da 429 a ratos: repetir. Una sola zona.js a la vez en toda la máquina
## F = B y C en TANDAS (F52-23dic, 24-12 00:55 UTC, tope de contexto) · sucesora: F53-24dic
- Última APK publicada: 3750 (F-90 a y b, de A)
- EN CI: rev/58ae51e = claude/f100-respaldo (F-100 + saludo de Navidad), run 51473906375, --cambio verde. La publica coordinación; al salir, su bloque de NOVEDADES pasa al historial con su número
- SALUDO: desde el 24-12 el saludo tumbaba pruebas ajenas («pantalla tapada: #nx-navidad»). Arreglo en esa rama (navidad.js, capas_guard.js): toda rama se junta con ella antes de su --cambio
- SIGUE (ALTA, dueño): F-132, rama por crear desde NEXOCHAT. Causas y arreglo propuesto en su fila; empezar por la roja. Capturas a coordinación antes de publicar
- LUEGO: F-124, claude/f124-prestado @ 2b15838: NO se sube hasta cerrar 7 puntos con su roja (nexo-private auditorias/F-124_internet_prestado_de_paso_24-12.md). F-112, claude/f112-insiste @ 38bf1c5: roja escrita (enlacemuerto.js), falta correrla; arreglo en chat_stream.js _sendFailed (NOT_CONNECTED sin otro camino). F-113 (avisar a A), F-5
- EN ESPERA: claude/f130-buscar @ d4864d9fa, sin aviso de coordinación (caminata-7) no se sube
- Segundo servicio del toque: decisión del dueño, en nexo-private; no se programa
- zona.js: una a la vez en toda la máquina; --cambio con Kotlin ~13 min, en segundo plano. Contenedor nuevo: npm ci en la raíz y en tests/sim; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Maven da 429 a ratos: repetir. Ramas a la vez: git worktree con node_modules enlazados
- La cola se empuja en dos órdenes: primero commit y git fetch, luego push (si no, el gancho lo niega)
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): solo si hay bloqueo, decisión, captura o relevo. A: S-23dic-w
