# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-k, releva 23-12 11:00 UTC, tope de contexto) · sucesora: S-23dic-l, session_011rdCWUzCDd9UF4A499e5FW (abierta 11:07 UTC); S-23dic-k se archiva con todo subido
- PUBLICADA: APK 3720 (F-87 + SEG-O + SEG-P + F-93). EN CI: rev/17d32da, de B
- LISTA, espera turno: SEG-M2 parte 1, claude/segm2-escribe @ 2dc913b97. Al publicarse 17d32da: juntar NEXOCHAT (choca solo en NOVEDADES.md: queda el bloque de SEG-M2, lo de B al historial con su número), `zona.js --cambio` y `subir.js revisar`. Verde → la publica coordinación; rojo → tuyo
- `--cambio` dio 1 roja (s2pin, arreglada) y no se ha repetido entero; 747 pruebas quedaron sin correr por el tope: mirar en el CI fenixrec, fenixoprf y las que cuenten copias o épocas de Fénix
- DESPUÉS: SEG-M2 parte 2 (pregunta personal; ideas en fenix_oprf.js), parte 3 (firma opcional), con capturas a coordinación → F-88 → F-85 paso 2 (los dos esperan números del teléfono de Mau) → F-32; F-31b y resto de F-92 al final. V-2b y SEG-M1: no sin el sí del dueño
- Detalle, límites y decisión del dueño de SEG-M2: SOLO en nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md (add_repo; clon normal, no --depth)
- Contenedor nuevo: npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Cola: worktree aparte. zona.js: una a la vez, en segundo plano. fenix.js y fenix_rec.js: 996-997 líneas (tope 1000)
## F = B en TANDAS (F41-23dic, en marcha 23-12 10:50 UTC)
- PUBLICADA: APK 3720 (F-87 + SEG-O + SEG-P + F-93). EN CI: rev/17d32da (run 51313496939) = F-80b + F-82, rama claude/f82-sigue. Verde → la publica coordinación; las dos filas, a hecha. Rojo → tuyo
- EN MARCHA: F-111 (alta, pérdida de mensaje), claude/f102-a-medias: roja colaperdida.js escrita; arreglo en _netAMedias (chat_stream_yield.js)
- F-98: claude/f98-ciudad; Ciudad corre en CI al empujar `ciudad/base-*` o `ciudad/edc-*` (los artefactos no se pueden bajar desde aquí: el resultado se lee en el registro del trabajo, línea CIUDAD). Corriendo: ciudad/base-2 y edc-2. Falta: reenvios repetidos, «leído» que no vuelve, reconexión sin pendientes, EDC con F-40
- ORDEN (Mau, vía coordinación): F-111 → F-98 → F-40 + F-41 → F-90 → F-91 → F-89 → F-94 a F-97 → F-18
- Antes de subir: `node tests/sim/zona.js --cambio` con la rama commiteada y junta con NEXOCHAT. zona.js: una a la vez. vault_messages.js, fenix.js y net_link.js: 997-999 líneas (tope 1000)
- A: S-23dic-k session_011rdCWX5YzAKut9VnEneg93. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD. Profundidad: F41 es la 7; la 8 la abre coordinación
