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
## F = B en TANDAS (F37-23dic, releva 23-12 07:25 UTC, tope de contexto) · sucesora: F38-23dic
- F-84 LISTA y verde en local: claude/f84-clave-miembro @ 9e0f1f714 (ver su fila). Va en la APK siguiente a F-86 (EN CI: rev/58d2e97, run 51273509449, de A).
- PRIMERO: cuando F-86 se publique, merge de NEXOCHAT en esa rama (NOVEDADES: queda el bloque de F-84; el de lo publicado, 3712 y F-86, al historial con su número), repetir miembropuerta, miembrolista, grupomiembro y accionesgrupo, y `subir.js revisar`. Si F-86 sale roja y el turno queda libre, sube F-84 sola. El verde lo publica coordinación.
- MIENTRAS TANTO: F-80b en claude/f82-reanuda @ 54d98446d. Verla roja antes de nada: apertura.js y su fila de ci.js sobre NEXOCHAT limpio. Luego merge de NEXOCHAT en la rama, verde, la regla 6 y las pruebas viejas (lista en su fila), y F-82.
- ORDEN (coordinación): F-84, F-82 + F-80b, F-90, F-91, F-89, F-18; F-84b y F-84c después. Leer la fila de cada una al tomarla.
- D-8b: sin comprobar si su APK salió (rev/e58fb51, verde); si salió, su fila a hecha.
- zona.js: una a la vez, en segundo plano y sin tocar el árbol; tras los resultados sigue con Gradle. NetBg.kt, net_link.js, vault_messages.js y NexoBlePlugin.kt: 999 líneas (tope 1000).
- A: S-23dic-i session_011rdCWW4gN6RFDuiNKmdXiE (F-87). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
