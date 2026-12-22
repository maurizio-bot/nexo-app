# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-m session_011rdCWWi1h2Ct4P4JgbBaZT, releva 22-12) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-n, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- Publicada APK 3688 (a75b3ff): SEG-M5b y SEG-M3b. Rama claude/seg-m5b-m3b empujada; nada a medias. Turno de publicar: libre
- SIGUIENTE: F-73b y luego F-75 (las pasa coordinación a S; F26 avisada; filas en docs/COLA_F.md). Al reclamar, comprobar que F26 no las empezó
- Tras SEG-M5b lo recibido se guarda por autor (src/core/id_autor.js: rxClave, idxDe); las tandas de F-73 (rx_disco.js) siguen por id suelto
- relanzar.js (69dfd28, sí del dueño): un rojo se repite si se corrigieron los archivos de TODAS sus pruebas rojas; si no, niega
- SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior (criterio enviado a coordinación)
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
- reglas.test.js roja: resto viejo, no corre en el CI; no tocarla (acordado con coordinación)
## F (F25-22dic session_011rdCWX4h8t1bStFZBjPsxd, archivada 22-12) · sucesora: F26-22dic
- Publicada APK 3686 (913aa8b): F-25/F-33, F-28, F-36, F-37, F-68, F-71 a F-74.
- PRIMERO: D-8, hecha en claude/d8-aviso-texto (árbol con NEXOCHAT 9ca643ae1 ya junto), verde en local, sin CI todavía: el turno es de S (rev/54fa998, lanzado 20:18 UTC). Al soltarse: `node tests/sim/subir.js revisar` una vez y UNA espera con send_later (el CI tarda 25 a 37 min). Si se niega, no rodear: a coordinación.
- D-8 NO se publica sin el OK del dueño a la captura (rama claude/d8-captura, docs/d8_aviso.png; pedido a coordinación 20:22 UTC, sin respuesta). Con OK y verde: `subir.js publicar <sha>`, releases, número en la cola y a coordinación.
- Lectura en frío de D-8 hecha y arreglada; los arreglos no tuvieron segunda lectura. Sin prueba propia: el reintento del ajuste si no se guardó (chat_hide_preview.js).
- Después: F-29 → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-75 → F-21 resto. Dueño pendiente: F-20 3b (no programar sin su OK).
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. zona.js con Kotlin tarda 4 a 6 min: en segundo plano. Cola: worktree, fetch y push en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
