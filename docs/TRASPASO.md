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
## F = B en TANDAS (F40-23dic, releva 23-12 10:10 UTC, tope de contexto) · sucesora: F41-23dic
- F-80b + F-82 LISTAS en UNA rama: claude/f82-sigue @ be32ef0d8, sin rev/*. PRIMERO: el turno lo tiene A (rev/ba73883). En cuanto quede libre: juntar NEXOCHAT (NOVEDADES: lo publicado al historial), repetir bigresumefx, bigxtira_unit, usodatos_unit, apertura y acusedisco, y `subir.js revisar` (la cabeza SIN [skip ci]). El verde lo publica coordinación.
- Falta: segunda lectura en frío de f3f7fd808 (los arreglos de la primera). Pídela antes de subir.
- La 1.ª subida de F-80b (rev/14ba7d3) salió roja por 5; arregladas, causa en su fila. claude/f82-reanuda ya está dentro de f82-sigue: no subirla aparte.
- ORDEN (Mau, vía coordinación): F-98 → F-40 + F-41 → F-90 → F-91 → F-89 → F-94 a F-97 → F-18. F-98 no espera al CI: rama nueva desde NEXOCHAT; su fila dice cómo.
- zona.js: una a la vez; con src sin commit añade ~4 min de Gradle: commit [skip ci] antes de correr. vault_messages.js, fenix.js y net_link.js: 997-999 líneas (tope 1000).
- A: S-23dic-j session_011rdCWVZJn4euKXx8ynTzaE. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD. Profundidad de la cadena: F41 es la 7; la 8 la abre coordinación.
