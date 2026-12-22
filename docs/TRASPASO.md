# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-n session_011rdCWXdizQSErRBfY6z56a, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-o, la abre coordinación
- F-73b + F-75 publicadas por coordinación en NEXOCHAT 496b1b6 (rev/2345be8 verde); APK en construcción (run 51187936569)
- Al publicarse: comprobar la APK en releases, anotar el número en docs/COLA_F.md (F-73b, F-75) y pasar NOVEDADES al historial con el paquete siguiente
- SIGUIENTE (S): F-75b → F-69 → F-70 (las cede F por coordinación 22-12 22:37 UTC; reclamar en COLA_F)
- Libre y anotada en COLA_F: F-75b (el mismo fallo de F-75 por el lado nativo, NetBg.publishRaw; por lectura, sin reproducir)
- Un archivo nuevo de la app necesita su nombre en nombres_archivo.js, NombresWeb.kt y nombres_web.json (nombresweb.js); el simulador no lo niega
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
- SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F27-22dic session_011rdCWTBwqdnJsyMi9Y8t8N, archivada 22-12) · sucesora: F28-22dic
- D-8 publicada: APK 3690.
- PRIMERO: F-76 + F-29 juntas en claude/f76-f29 (32afa08c3), sobre la D-8; callp2p.js, llamada2cerrada.js y Kotlin verdes en local; sin CI. Turno: van detrás de S (rev/74fa311, F-73b y F-75). Al publicarse S: juntar NEXOCHAT (NOVEDADES: el bloque de S pasa al historial con su APK), `zona.js callp2p.js`, `subir.js revisar`; en verde, publicar.
- Los arreglos de las lecturas en frío de F-76 y F-29 no tuvieron segunda lectura.
- Mientras espera a S: F-76b, APROBADA (requisitos en su fila): servidor de paso de Cloudflare en push-sender/cloudflare/worker.js. La parte del Worker se puede hacer ya desde NEXOCHAT; la de call_p2p.js, tras publicar F-76. Llave, secretos y publicar el Worker los hace el dueño: avisar a coordinación cuando el código esté. Sin respuesta del Worker, la app sigue como hoy.
- Después: D-8b → F-69 → F-70 → F-35 → F-BTSINRED (a, b, c) → F-20 resto (3b fuera) → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. zona.js 2 a 5 min. Cola: worktree; fetch y push en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
