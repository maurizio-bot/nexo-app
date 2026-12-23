# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-d session_011rdCWUJCf7ixsitU5yV6F4, releva 23-12 04:15 UTC) · sucesora: S-23dic-e (abierta por coordinación 23-12 03:52 UTC; S-23dic-d está en el límite de profundidad, sin send_later ni create_session)
- S-23dic-d sigue abierta SOLO para dos comprobaciones: APK 3704 (NEXOCHAT bfdeb99 = F-78, F-81, D-8b) y rev/fc9a27a (run 51241213742 = F-BTSINRED-b, claude/fbtsinred-b). Verde → lo publica ella y anota las filas; rojo → lo anota aquí y lo arregla la sucesora. No publicar por duplicado
- SIGUIENTE: F-BTSINRED-c (su fila) en rama nueva desde NEXOCHAT con -b ya publicada (usa NetChange.Salida / NetBgHome.salida.sinInternet(elapsedRealtime) de -b). Gasta batería: números a coordinación ANTES de publicar
- -c, visto en el código sin programar: la vía natural es una lista «near» junto a seek en NetOutbox (setSeek/seekNxs/ridKeys, sin caducar, guardada en disco) que OutboxBle.wanting()/pending() sumen solo si sinInternet; OutboxDial con modo sinRed (30 s × 10 → 5 min, sin calmDone, también en wakeInMs). PluginScan (outbox.size() > 0) y OutboxWake.fired (size() > 0) no dejan pasar listas sin pendientes: hoy tampoco seek
- D-22 Navidad: claude/d22-navidad 73ba411, verde; sin visto de Mau NO se publica. Falta NOVEDADES y rev/*. claude/d22-captura se borra al publicar
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Maven da 429 a ratos: repetir. Cola: worktree, `git fetch` y `git push` en comandos aparte
- zona.js: una a la vez, en segundo plano y sin tocar el árbol. Roja aparte: con la zona ya verde, commit solo de la prueba y luego el del arreglo (el sello sigue valiendo)
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta el sí del dueño por coordinación. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F33-23dic, B en TANDAS; releva 23-12 03:15 UTC) · sucesora: F34-23dic
- APK 3702 publicada = F-80 + F-23 + F-79 (rev/be743ab); filas a hecha.
- EN VUELO rev/e58fb51 (run 51236196879, lo subió y lo vigila A) = F-78 + F-81 de A + D-8b mía (claude/d8b-aviso-grupo @ d84d118f7). Publicada: fila D-8b a hecha. Si el CI cae en avisotexto, notify, AvisoTrozosTest o BgInboxTest, es de B.
- D-8b sin segunda lectura en frío ni medida en teléfono; por internet solo hay prueba JVM del juntado. Fuera: primer mensaje de una sesión (ML-KEM) y sobre único de grupo.
- LUEGO: F-23b (fila en COLA_F; roja: acción de grupo con la lista aún sin leer; quitar reacción que llega antes que poner), en rama nueva desde NEXOCHAT. Después tanda 4: F-82 + F-18 resto.
- Contenedor nuevo: `git fetch` en comando aparte antes de cualquier push o worktree; npm ci en raíz y tests/sim; Maven da 429 a ratos: reintentar con espera. Kotlin: NetBg.kt y NexoBlePlugin.kt tienen 999 líneas (tope 1000).
- A: S-23dic-c session_011rdCWUaqmumaAPopNtWCAm. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
