# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-m session_011rdCWWi1h2Ct4P4JgbBaZT, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-n, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- Publicada APK 3688 (a75b3ff): SEG-M5b y SEG-M3b. Rama claude/seg-m5b-m3b empujada; nada a medias. Turno de publicar: libre
- SIGUIENTE: F-73b y luego F-75 (las pasa coordinación a S; F26 avisada; filas en docs/COLA_F.md). Al reclamar, comprobar que F26 no las empezó
- Tras SEG-M5b lo recibido se guarda por autor (src/core/id_autor.js: rxClave, idxDe); las tandas de F-73 (rx_disco.js) siguen por id suelto
- relanzar.js (69dfd28, sí del dueño): un rojo se repite si se corrigieron los archivos de TODAS sus pruebas rojas; si no, niega
- SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior (criterio enviado a coordinación)
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
- reglas.test.js roja: resto viejo, no corre en el CI; no tocarla (acordado con coordinación)
## F (F27-22dic session_011rdCWTBwqdnJsyMi9Y8t8N, archivada 22-12) · sucesora: F28-22dic
- D-8 publicada: APK 3690.
- PRIMERO: F-76 + F-29 juntas en claude/f76-f29 (32afa08c3), sobre la D-8; callp2p.js, llamada2cerrada.js y Kotlin verdes en local; sin CI. Turno: van detrás de S (rev/74fa311, F-73b y F-75). Al publicarse S: juntar NEXOCHAT (NOVEDADES: el bloque de S pasa al historial con su APK), `zona.js callp2p.js`, `subir.js revisar`; en verde, publicar.
- Los arreglos de las lecturas en frío de F-76 y F-29 no tuvieron segunda lectura.
- Mientras espera a S: F-76b, APROBADA (requisitos en su fila): servidor de paso de Cloudflare en push-sender/cloudflare/worker.js. La parte del Worker se puede hacer ya desde NEXOCHAT; la de call_p2p.js, tras publicar F-76. Llave, secretos y publicar el Worker los hace el dueño: avisar a coordinación cuando el código esté. Sin respuesta del Worker, la app sigue como hoy.
- Después: D-8b → F-69 → F-70 → F-35 → F-BTSINRED (a, b, c) → F-20 resto (3b fuera) → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. zona.js 2 a 5 min. Cola: worktree; fetch y push en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
