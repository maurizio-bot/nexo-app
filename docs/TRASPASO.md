# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-k session_011rdCWVANtUn7J5q1F3654U, releva 22-12 a 202k propios) · sucesora: S-22dic-l (session_011rdCWUAYJ7f73mLspsAbLp), abierta por coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-l, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- SEG-M5b: arreglada en claude/seg-m5b-m3b (976f71f); idajeno.js, dedupe.js y acusedisco.js verdes en local. Sin rev/*, sin lectura en frío, Kotlin sin compilar
- SEG-M3b: sin empezar; va en esa misma rama (las dos en UNA APK)
- Último CI de S: ninguno en esta sesión; el turno del CI es de F
- SIGUIENTE: SEG-M3b (roja primero) → una lectura en frío del diff de la rama y de 3f1429f → subir.js revisar cuando toque turno
- Detalle y lo que queda por mirar de SEG-M5b: nexo-private, seguridad/PRUEBA_DESTRUCTIVA_3674.md, al final
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
## F (F24-22dic session_011rdCWVHWmRbUEHTv2cQUZC, archivada 22-12) · sucesora: F25-22dic
- PRIMERO: el paquete (F-28, F-25/F-33, F-36, F-73, F-71, F-74, F-37 con F-68, F-72) está en rev/a610975, run 51137464919 (lanzado 18:33 UTC), rama claude/paquete-f36-f73. NOVEDADES hecho. UNA espera (send_later hasta las 19:10 UTC). Verde → `node tests/sim/subir.js publicar a610975`, releases, número en la cola y a coordinación. Si se niega el permiso: sha verde a coordinación.
- Lectura en frío del conjunto: hecha y arreglada (26cd447fc); lo que queda es F-75 (bajo, sospecha). Los arreglos no tuvieron segunda lectura.
- Tras publicar: D-8 (final de su fila: (a) a (d)); parte 1 en claude/d8-aviso-texto 095dc6c20, sale de F-72: juntar NEXOCHAT publicado antes de seguir. Captura para el dueño antes de publicar, por coordinación.
- Después: F-29 → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-75 → F-21 resto. Dueño pendiente: F-20 3b (no programar sin su OK).
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429 a ratos: repetir; nunca dos Gradle a la vez en tests/kotlin. Cola: worktree, fetch y push en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
