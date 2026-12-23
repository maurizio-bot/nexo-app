# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-v, 23-12 ~23:45 UTC, tope de contexto) · sucesora: S-23dic-w (la abre coordinación)
- EN CI: claude/f90, rev/ade9d9e (run 51463918769): F-90 a y b. Publica coordinación. Roja → raíz primero, commit nuevo en esa rama
- LISTA: claude/f90c (F-90 c, bloqueo), ya junta con a y b; bloqueomudo.js, bloqueo.js, Kotlin y --cambio verdes; lectura en frío hecha. Sube cuando a y b se publiquen
- ANTES de subir la c: merge de NEXOCHAT; en NOVEDADES, el bloque de a y b al historial con su número y bloque nuevo de la c en los 5 idiomas (sin explicar fallos); --cambio; `subir.js revisar`
- Sin prueba propia en la c: cortar lo que ya se enviaba al bloquear y vaciar la bandeja del teléfono (colaDeBloqueado, ble_borrado.js)
- La c por dentro: puedeSalir, trozoMudo y periodos en bloqueo.js; MutedChats.deEntonces en Kotlin. Qué no se puede esconder: nexo-private diagnosticos/ELIMINAR_BLOQUEAR_23-12.md
- DESPUÉS: F-91 (captura a coordinación antes de publicar) → F-97 + F-94 + F-95 → SEG-R 8, 5 y 6. SEG-M2 parte 3, guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Maven da 429 a ratos: repetir. Una sola zona.js a la vez en toda la máquina
## F = B y C en TANDAS (F51-23dic, 23-12 23:52 UTC, tope de contexto) · sucesora: F52-23dic
- PUBLICADA la 3748 (F-120, F-121, F-122)
- LISTA PARA SUBIR: claude/f100-respaldo (F-100): --cambio verde 23:51 (35 pruebas; por el tope quedaron 606 para el CI, wakebt.js entre ellas), NOVEDADES escritas. El turno lo tiene A (rev/ade9d9e, F-90): al quedar libre, juntar NEXOCHAT, pasar su bloque de NOVEDADES al historial con su número, --cambio y subir
- EN ESPERA: claude/f130-buscar (F-130) @ d4864d9fa, con NEXOCHAT junto y el número 3748. Coordinación la mide en ciudad/caminata-7 y avisa; sin su aviso no se sube. Choca con F-100 solo en NOVEDADES
- DESPUÉS (coordinación: primero mensajes, seguridad y EDC): F-124 (leer su fila: falta decidir qué ve un desconocido), F-113 (toca ble_receive, que tiene A: avisarle), F-112, F-5. F-126 espera dato del dueño
- Segundo servicio del toque: decisión del dueño, en nexo-private; no se programa
- zona.js: una a la vez en toda la máquina; un --cambio con Kotlin tarda ~15 min: en segundo plano. Una prueba nueva solo corre si está en ci.js. Kotlin suelto: gradle test --tests X en tests/kotlin
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; si Gradle no baja algo, repetir
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): solo si hay bloqueo, decisión, captura o relevo. A: S-23dic-v
