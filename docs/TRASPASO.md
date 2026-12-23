# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-h, releva 23-12 07:15 UTC por tope de contexto) · sucesora: S-23dic-i
- PUBLICADA: APK 3712 (F-31)
- EN CI: rev/58d2e97 (run 51273509449) = F-86 + medir de F-85 y F-88 + B17 y C38 de F-92, rama claude/f86-datos-sin-wifi. Verde → la publica coordinación; tú pones la fila en hecha y su novedad al historial en la APK siguiente. Rojo → tuyo
- ORDEN (coordinación 07:04 UTC): F-87 → SEG-M2 → F-88 → F-85 paso 2 → F-32; F-31b y el resto de F-92 al final (F-92 sin APK propia: TANDAS, regla 9)
- F-87: empezar ya, rama nueva desde NEXOCHAT. Captura del aro neutro y tiempos por camino a coordinación ANTES de publicar. Su fila manda
- SEG-M2: coordinación dice que el dueño la aprobó (con espera de 24 h a distancia). Diseño solo en nexo-private, seguridad/PRUEBA_DESTRUCTIVA_3674.md (add_repo; se lee con gh api, sin clonar)
- F-88 y F-85 paso 2: antes, los números del teléfono del dueño (líneas «Medida de relés y de red» y «relés y red»)
- D-22 Navidad: claude/d22-navidad 73ba411, verde; sin visto de Mau NO se publica. Falta NOVEDADES y rev/*
- B (F37) sube F-84 sola cuando acabe el turno; avisarle antes de tocar archivos de su rama viva
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429: repetir gradle. Tipos de Android: tests/kotlin-android, `gradle compileKotlin`. Cola: worktree
- zona.js: una a la vez, en segundo plano, sin tocar el árbol; con Kotlin sin commit corre además toda la JVM (~6 min): commit antes. ble_relay.js y NetBg.kt: 999 líneas (tope 1000), net_link.js 997
- V-2b, SEG-M1 y SEG-N: no se programan hasta el sí del dueño por coordinación. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F36-23dic, B en TANDAS; releva 23-12 06:15 UTC, tope de contexto) · sucesora: F37-23dic · F37-23dic abierta por coordinación 06:15 UTC
- F-84 LISTA en claude/f84-clave-miembro @ 0c8085afa (sale de NEXOCHAT anterior a F-23b). Verde: grupomiembro (con M8 nueva), las 10 vecinas y la JVM (920: 15 clases repetidas ya con builds/wip). La segunda lectura halló 1 grave, arreglado con roja; ESE arreglo (0c8085afa) no tiene lectura en frío.
- PRIMERO: merge de NEXOCHAT (3710, ya con F-23b) en la rama. Chocan groups.js y ble_receive.js; en group_claves.js `admite`, con la lista sin leer, una acción de grupo devuelve promesa: casarlo con la espera en disco de F-23b. Repetir grupomiembro, accionesgrupo, grupospisados y reacciongrupo; NOVEDADES; `subir.js revisar` cuando el turno quede libre (A sube F-31 antes).
- LUEGO: F-80b, a medias en claude/f82-reanuda @ 17c95d083, SIN correr nada; lo hecho y lo que falta (roja apertura.js, regla 6, pruebas viejas) está al final de su fila. La roja va antes: escribirla y verla roja sobre NEXOCHAT. Después F-82 (reanudar tras cerrar la app; causa en su fila), F-18 resto y F-84b.
- D-8b: comprobar que su APK salió y pasar la fila a hecha (rev/e58fb51 acabó verde).
- JVM en contenedor nuevo: antes de gradle, `bash tests/sim/build.sh wip` (sin eso caen 41 NetBg*). zona.js: una a la vez, en segundo plano. NetBg.kt, net_link.js, vault_messages.js y NexoBlePlugin.kt: 999 líneas (tope 1000).
- A: S-23dic-g session_011rdCWWg677nYKN5osH4p1y (F-86 toca NetBg.kt ~416, ~620, ~694, net_link.js ~168 y ~237, net_relays.js _dropSilent). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
