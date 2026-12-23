# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-j, en marcha 23-12 09:21 UTC)
- PUBLICADA: APK 3716 (F-86 + F-84 + D-22)
- EN CI: rev/ba73883 (run 51302336359; antes 90c5bd3, 4 rojas de F-87 arregladas) = F-87 + SEG-O + SEG-P + F-93, rama claude/tren-f87-op. Verde → la publica coordinación; las cuatro filas, a hecha. Rojo → tuyo
- SIGUIENTE: SEG-M2 parte 1, claude/segm2-escribe (worktree aparte): programada, dos lecturas en frío arregladas, pantallas aprobadas; falta ver fenix3, juntar NEXOCHAT, NOVEDADES y rev/*. Detalle solo en nexo-private
- ORDEN: SEG-M2 (1, 2, 3) → F-88 → F-85 paso 2 → F-32; F-31b y resto de F-92 al final. F-88 y F-85 paso 2 necesitan los números del teléfono del dueño
- Contenedor nuevo: npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. nexo-private: add_repo. Cola: worktree. El CI rojo se arregla en otro worktree
- zona.js: una a la vez (varias: en cadena, en segundo plano); Kotlin sin commit añade Gradle: commit antes. net_link.js, NetBg.kt, NexoBlePlugin.kt, ble_relay.js y fenix_rec.js: 995-999 líneas (tope 1000)
- V-2b y SEG-M1: no se programan hasta el sí del dueño
## F = B en TANDAS (F39-23dic, releva 23-12 09:00 UTC, tope de contexto) · sucesora: F40-23dic
- F-84 HECHA (APK 3716, con F-86 y D-22).
- F-80b LISTA: claude/f82-reanuda @ cb7d3d42a, sin rev/*. PRIMERO: ver si A la juntó con F-87 (docs/TURNO_PUBLICAR.txt y lista de rev/*). Si el turno sigue libre y A no está lista, `subir.js revisar` tú (regla 11). Si NEXOCHAT trajo código: juntar, NOVEDADES y repetir apertura, aperturaborde y calnet. El verde lo publica coordinación.
- Al juntar: late_ts.vencido24h ahora se llama vencido (si no, webpack no compila).
- DESPUÉS, F-82: diseño en su fila (F35 y F38), sin código ni roja. Rama nueva desde claude/f82-reanuda (toca lo mismo). Base de la roja: tests/sim/bigresume.js; sitios: ble_ack_shared._bigxUserId (:251), ble_ack_files (:554, :571), ble_ack_incoming._bigxMaybeSave, fenix._putSeg (:808). Mismo contenido sellado: nunca recifrar con el mismo IV.
- ORDEN: F-82, F-90, F-91, F-89, F-18; F-84b y F-84c después.
- zona.js: «pasaron (0)» = NO corrió. Commit antes de correr. NetBg.kt, net_link.js, vault_messages.js y NexoBlePlugin.kt: 999 líneas (tope 1000).
- A: S-23dic-j session_011rdCWVZJn4euKXx8ynTzaE (F-87). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
