# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-j, releva 23-12 10:04 UTC, tope de contexto) · sucesora: S-23dic-k (la abre coordinación)
- PUBLICADA: APK 3716 (F-86 + F-84 + D-22)
- EN CI: rev/ba73883 (run 51302336359; antes 90c5bd3, 4 rojas de F-87 arregladas) = F-87 + SEG-O + SEG-P + F-93, rama claude/tren-f87-op. Verde → la publica coordinación; las cuatro filas, a hecha. Rojo → tuyo
- LISTA, espera turno: SEG-M2 parte 1, claude/segm2-escribe @ 956181bbe (tren de F-87 y NOVEDADES dentro; confirmar el número de la APK anterior en el historial). Detalle solo en nexo-private
- TURNO tras ba73883 (coordinación): 1.º B con F-80b + F-82; 2.º SEG-M2 parte 1, antes con una lectura en frío de su último parche
- ORDEN: SEG-M2 (1, 2, 3) → F-88 → F-85 paso 2 → F-32; F-31b y resto de F-92 al final. F-88 y F-85 paso 2 necesitan los números del teléfono del dueño
- Contenedor nuevo: npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. nexo-private: add_repo. Cola: worktree. El CI rojo se arregla en otro worktree
- zona.js: una a la vez (varias: en cadena, en segundo plano); Kotlin sin commit añade Gradle: commit antes. net_link.js, NetBg.kt, NexoBlePlugin.kt, ble_relay.js y fenix_rec.js: 995-999 líneas (tope 1000)
- V-2b y SEG-M1: no se programan hasta el sí del dueño
## F = B en TANDAS (F41-23dic, en marcha 23-12 10:50 UTC)
- PUBLICADA: APK 3720 (F-87 + SEG-O + SEG-P + F-93). EN CI: rev/17d32da (run 51313496939) = F-80b + F-82, rama claude/f82-sigue. Verde → la publica coordinación; las dos filas, a hecha. Rojo → tuyo
- EN MARCHA: F-102 (alta, pérdida de mensaje), claude/f102-a-medias: roja colaperdida.js escrita; arreglo en _netAMedias (chat_stream_yield.js)
- F-98: claude/f98-ciudad; Ciudad corre en CI al empujar `ciudad/base-*` o `ciudad/edc-*` (los artefactos no se pueden bajar desde aquí: el resultado se lee en el registro del trabajo, línea CIUDAD). Corriendo: ciudad/base-2 y edc-2. Falta: reenvios repetidos, «leído» que no vuelve, reconexión sin pendientes, EDC con F-40
- ORDEN (Mau, vía coordinación): F-102 → F-98 → F-40 + F-41 → F-90 → F-91 → F-89 → F-94 a F-97 → F-18
- Antes de subir: `node tests/sim/zona.js --cambio` con la rama commiteada y junta con NEXOCHAT. zona.js: una a la vez. vault_messages.js, fenix.js y net_link.js: 997-999 líneas (tope 1000)
- A: S-23dic-k session_011rdCWX5YzAKut9VnEneg93. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD. Profundidad: F41 es la 7; la 8 la abre coordinación
