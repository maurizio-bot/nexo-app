# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-i, releva 23-12 08:09 UTC por tope de contexto) · sucesora: S-23dic-j
- PUBLICADA: APK 3712 (F-31)
- EN CI: rev/d027b27 (run 51283169550) = F-86 (con F-85 paso 1, lo que mide F-88, B17 y C38) + F-84 + D-22, rama claude/tren-f86-f84-d22. Verde → la publica coordinación; tú pones las tres filas en hecha. Rojo → tuyo (F-84: avisa a B)
- F-87 LISTA, SIN SUBIR: claude/f87-aro-ahora @ 1bf6b97e7. Coordinación pasará los colores finales y el sí de Mau. Entonces: colores en nexo_theme.css (también «al sol»), arovolver y aro verdes, merge de NEXOCHAT, NOVEDADES (lo publicado al historial) y rev/*. Déjalo hecho antes de que quede libre el turno (regla 11)
- MIENTRAS: SEG-M2, parte 1 (código escrito, aviso al guardián y «No fui yo»). Regla final del dueño SOLO en nexo-private, seguridad/PRUEBA_DESTRUCTIVA_3674.md. Capturas a coordinación antes de publicar; lectura en frío obligatoria
- ORDEN: F-87 → SEG-M2 → F-88 → F-85 paso 2 → F-32; F-31b y resto de F-92 al final. F-88 y F-85 paso 2 necesitan los números del teléfono del dueño
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. nexo-private: add_repo, leer con gh api, escribir con clon y git push. Cola: worktree. El CI rojo se arregla en otro worktree
- zona.js: una a la vez; Kotlin sin commit añade Gradle. Capturas: el arnés de pruebas no corre fuera de zona.js; página suelta con los estilos reales. net_link.js, NetBg.kt, NexoBlePlugin.kt y ble_relay.js: 997-999 líneas (tope 1000)
- V-2b y SEG-M1: no se programan hasta el sí del dueño. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F = B en TANDAS (F39-23dic, releva 23-12 09:00 UTC, tope de contexto) · sucesora: F40-23dic
- F-84 HECHA (APK 3716, con F-86 y D-22).
- F-80b LISTA: claude/f82-reanuda @ cb7d3d42a, sin rev/*. PRIMERO: ver si A la juntó con F-87 (docs/TURNO_PUBLICAR.txt y lista de rev/*). Si el turno sigue libre y A no está lista, `subir.js revisar` tú (regla 11). Si NEXOCHAT trajo código: juntar, NOVEDADES y repetir apertura, aperturaborde y calnet. El verde lo publica coordinación.
- Al juntar: late_ts.vencido24h ahora se llama vencido (si no, webpack no compila).
- DESPUÉS, F-82: diseño en su fila (F35 y F38), sin código ni roja. Rama nueva desde claude/f82-reanuda (toca lo mismo). Base de la roja: tests/sim/bigresume.js; sitios: ble_ack_shared._bigxUserId (:251), ble_ack_files (:554, :571), ble_ack_incoming._bigxMaybeSave, fenix._putSeg (:808). Mismo contenido sellado: nunca recifrar con el mismo IV.
- ORDEN: F-82, F-90, F-91, F-89, F-18; F-84b y F-84c después.
- zona.js: «pasaron (0)» = NO corrió. Commit antes de correr. NetBg.kt, net_link.js, vault_messages.js y NexoBlePlugin.kt: 999 líneas (tope 1000).
- A: S-23dic-j session_011rdCWVZJn4euKXx8ynTzaE (F-87). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
