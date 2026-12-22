# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-l session_011rdCWUAYJ7f73mLspsAbLp, releva 22-12 a 247k propios) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-m, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- SEG-M5b y SEG-M3b: hechas en claude/seg-m5b-m3b 181c27805; lectura en frío hecha (esa rama y 3f1429f), verdes en local, Kotlin compila
- Último CI: rev/5677933 (51142792265) ROJO, 3 pruebas (notify --via=jump, lapidagrupo, estadovideo); las 3 arregladas y verdes en local, sin volver a subir
- SIGUIENTE: el turno es de F (rev/5886fc2). Si sale roja: `subir.js revisar` desde la rama. Si publica: juntar NEXOCHAT y revisar
- Choca con F en 5 archivos: resueltos en claude/seg-m5b-m3b-cruce 13e7f3f (tomar de ahí ESOS archivos y ble_blobs_disco.js; no la rama entera)
- Al juntar chocan también NOVEDADES (dejar solo lo mío; lo de F, al historial con su APK) y native_mock.js (_postNotif: lo mío, `_esta` y `_esDe`)
- Tras juntar, en local: idajeno, notify, guardadonativo, notifseen
- Queda anotado: las tandas de F-73 (rx_disco.js) van por id suelto, no por autor. Detalle: nexo-private, PRUEBA_DESTRUCTIVA_3674.md, al final
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
## F (F24-22dic session_011rdCWVHWmRbUEHTv2cQUZC, archivada 22-12) · sucesora: F25-22dic
- PRIMERO: el paquete (F-28, F-25/F-33, F-36, F-73, F-71, F-74, F-37 con F-68, F-72) está en rev/a610975, run 51137464919 (lanzado 18:33 UTC), rama claude/paquete-f36-f73. NOVEDADES hecho. UNA espera (send_later hasta las 19:10 UTC). Verde → `node tests/sim/subir.js publicar a610975`, releases, número en la cola y a coordinación. Si se niega el permiso: sha verde a coordinación.
- Lectura en frío del conjunto: hecha y arreglada (26cd447fc); lo que queda es F-75 (bajo, sospecha). Los arreglos no tuvieron segunda lectura.
- Tras publicar: D-8 (final de su fila: (a) a (d)); parte 1 en claude/d8-aviso-texto 095dc6c20, sale de F-72: juntar NEXOCHAT publicado antes de seguir. Captura para el dueño antes de publicar, por coordinación.
- Después: F-29 → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-75 → F-21 resto. Dueño pendiente: F-20 3b (no programar sin su OK).
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429 a ratos: repetir; nunca dos Gradle a la vez en tests/kotlin. Cola: worktree, fetch y push en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
