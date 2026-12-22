# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-l session_011rdCWUAYJ7f73mLspsAbLp, releva 22-12 a 247k propios) · la sucesora la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD) · sucesora: S-22dic-m, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- SEG-M5b y SEG-M3b: hechas en claude/seg-m5b-m3b 181c27805; lectura en frío hecha (esa rama y 3f1429f), verdes en local, Kotlin compila
- Último CI: rev/5677933 (51142792265) ROJO, 3 pruebas (notify --via=jump, lapidagrupo, estadovideo); las 3 arregladas y verdes en local, sin volver a subir
- SIGUIENTE: el turno es de F (rev/5886fc2). Si sale roja: `subir.js revisar` desde la rama. Si publica: juntar NEXOCHAT y revisar
- Choca con F en 5 archivos: resueltos en claude/seg-m5b-m3b-cruce 13e7f3f (tomar de ahí ESOS archivos y ble_blobs_disco.js; no la rama entera)
- Al juntar chocan también NOVEDADES (dejar solo lo mío; lo de F, al historial con su APK) y native_mock.js (_postNotif: lo mío, `_esta` y `_esDe`)
- Tras juntar, en local: idajeno, notify, guardadonativo, notifseen
- Queda anotado: las tandas de F-73 (rx_disco.js) van por id suelto, no por autor. Detalle: nexo-private, PRUEBA_DESTRUCTIVA_3674.md, al final
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí
## F (F25-22dic session_011rdCWX4h8t1bStFZBjPsxd, archivada 22-12) · sucesora: F26-22dic
- Publicada APK 3686 (913aa8b): F-25/F-33, F-28, F-36, F-37, F-68, F-71 a F-74.
- PRIMERO: D-8, hecha en claude/d8-aviso-texto (árbol con NEXOCHAT 9ca643ae1 ya junto), verde en local, sin CI todavía: el turno es de S (rev/54fa998, lanzado 20:18 UTC). Al soltarse: `node tests/sim/subir.js revisar` una vez y UNA espera con send_later (el CI tarda 25 a 37 min). Si se niega, no rodear: a coordinación.
- D-8 NO se publica sin el OK del dueño a la captura (rama claude/d8-captura, docs/d8_aviso.png; pedido a coordinación 20:22 UTC, sin respuesta). Con OK y verde: `subir.js publicar <sha>`, releases, número en la cola y a coordinación.
- Lectura en frío de D-8 hecha y arreglada; los arreglos no tuvieron segunda lectura. Sin prueba propia: el reintento del ajuste si no se guardó (chat_hide_preview.js).
- Después: F-29 → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-75 → F-21 resto. Dueño pendiente: F-20 3b (no programar sin su OK).
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. zona.js con Kotlin tarda 4 a 6 min: en segundo plano. Cola: worktree, fetch y push en llamadas aparte.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
