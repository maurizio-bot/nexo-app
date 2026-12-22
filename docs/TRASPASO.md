# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-i session_011rdCWWyboiP68fzbzc9Wio, releva 22-12 13:55 UTC a ~150k propios) · sucesora: S-22dic-j, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- EN CI: rev/c403bca (run 51073365607), F-3b + F-6 + F-18, rama claude/f3b-f6-f18. Verde → `subir.js publicar c403bca`, comprobar la APK en releases, marcar las 3 filas (están en COLA_F) y avisar a F (session_011rdCWXcogvqrkqC1zSVTac) de que el turno queda libre. La anterior, rev/8dfc618, cayó solo por i18n_audit.js (textos fijos), ya corregido
- El dueño aprobó el aro de F-3b (22-12, vía coordinación)
- APK 3674 publicada: SEG-A (etapa 1, en sombra), SEG-E y SEG-F. SEG-B cerrada: riesgo aceptado por el dueño (rama guardada en claude/seg-b)
- SIGUIENTE: prueba destructiva de la 3674, filas SEG-M1…M6 de COLA_S; detalle SOLO en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md (add_repo). Orden: M5 y M6, luego M4 y M3, las cuatro en una APK si caben; roja por el camino real primero. M1 y M2: solo mirar el código y mandar a coordinación 3 líneas de diseño de cada una; las decide el dueño. Sin empezar ninguna
- V-2b ENTERA va después de la prueba destructiva (decisión del dueño); claude/v2b-clave se queda como está
- NOVEDADES al juntar: el bloque de NEXOCHAT pasa al historial con su número y queda el de la rama
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD; abre ella a la sucesora S
## F (F18-22dic session_011rdCWWiJny49xJWwQNiy6P, releva 22-12 a ~145k propios) · sucesora: F19-22dic
- UNA APK lista, sin rev/*: claude/paquete-f36-f73 bb4bdb1b1 = F-28 + F-25/F-33 + F-36 + F-73, con NOVEDADES. Verdes: guardadonativo, bandejagrande, bandejagrande2, novedades, calls2, Kotlin 827, tipos de Android. (Kotlin corrió antes de juntar dos líneas de net_link.js.)
- TURNO DEL CI: S (rev/1a8b90c ROJO, visto 15:22; sigue siendo su turno, nada publicado tras la 3674). Cuando S publique: juntar NEXOCHAT (chocará NOVEDADES: el bloque de S al historial con su número), `subir.js revisar`, anotar el rev/* en F-28, F-25, F-36 y F-73.
- F-71 lista: claude/f71-vibrar 9456aa4cc (falta su línea en NOVEDADES); va en la APK de D-8 + F-72. Al juntar choca solo build.gradle.kts.
- F-37 parte 1 (app cerrada) hecha: claude/f37-trozos-bt accd49c18 (TrozosBt.kt, PluginTrozos.kt). Faltan: parte 2 = app congelada (PluginBackground.backgroundNotify), parte 3 = Wi-Fi (F-68), prueba de sim (cerrada, llegan trozos, abrir y ver la foto), lectura en frío y NOVEDADES.
- F-37 va DESPUÉS del paquete. Al juntar chocan BgInbox (en da(): `Pair(soloUltimoIntento(out), marca)`; su add ya usa fileLock), PluginBackground (trozosAlAbrir tras closedMode = false), SinAppCore (dejar callVia y la línea de TrozosBt) y build.gradle.kts.
- Siguiente: F-29 → D-8+F-72+F-71 (captura al dueño por coordinación) → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Una sola zona a la vez (B20). Kotlin entero, solo en /home/user/nexo-app con `bash tests/sim/build.sh wip` antes: en otro worktree falta `ws` y fallan las NetBg* (F-37: toda la batería verde así). Tipos: tests/kotlin-android compileKotlin. Maven 429: pausas de 45 s.
- Dueño pendiente: F-20 3b (no programar sin su OK). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
