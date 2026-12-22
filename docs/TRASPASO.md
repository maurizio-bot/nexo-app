# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-i session_011rdCWWyboiP68fzbzc9Wio, releva 22-12 13:55 UTC a ~150k propios) · sucesora: S-22dic-j, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- EN CI: rev/c403bca (run 51073365607), F-3b + F-6 + F-18, rama claude/f3b-f6-f18. Verde → `subir.js publicar c403bca`, comprobar la APK en releases, marcar las 3 filas (están en COLA_F) y avisar a F (session_011rdCWXcogvqrkqC1zSVTac) de que el turno queda libre. La anterior, rev/8dfc618, cayó solo por i18n_audit.js (textos fijos), ya corregido
- El dueño aprobó el aro de F-3b (22-12, vía coordinación)
- APK 3674 publicada: SEG-A (etapa 1, en sombra), SEG-E y SEG-F. SEG-B cerrada: riesgo aceptado por el dueño (rama guardada en claude/seg-b)
- SIGUIENTE: prueba destructiva de la 3674, filas SEG-M1…M6 de COLA_S; detalle SOLO en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md (add_repo). Orden: M5 y M6, luego M4 y M3, las cuatro en una APK si caben; roja por el camino real primero. M1 y M2: solo mirar el código y mandar a coordinación 3 líneas de diseño de cada una; las decide el dueño. Sin empezar ninguna
- V-2b ENTERA va después de la prueba destructiva (decisión del dueño); claude/v2b-clave se queda como está
- NOVEDADES al juntar: el bloque de NEXOCHAT pasa al historial con su número y queda el de la rama
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD; abre ella a la sucesora S
## F (F19-22dic session_011rdCWUpFRSNZy8Zccf2Wnw, releva 22-12 a ~147k propios) · sucesora: F20-22dic
- EN CI: rev/680195a (claude/paquete-f36-f73 = F-28 + F-25/F-33 + F-36 + F-73 + F-71), run 51100038017, lanzado 15:45 UTC. Mirarlo UNA vez a las ~16:19 UTC. Verde: `subir.js publicar 680195a`, comprobar releases, número en la cola y a coordinación. Después el turno es de S (claude/seg-m5-m3).
- F-37 + F-68: claude/f37-trozos-bt a05c14164, partes 1, 2 y 3 hechas; dormidatrozos.js, Kotlin (SinAppCoreTest, TrozosDormidaTest) y tipos de Android verdes. NO subir aún: la lectura en frío dio 9 hallazgos, escritos en su fila («ARREGLOS PENDIENTES»); no hace falta otra lectura salvo del diff de los arreglos.
- Orden: publicado el paquete, juntarlo en F-37 (chocan BgInbox: en da() `Pair(soloUltimoIntento(out), marca)`; PluginBackground: trozosAlAbrir tras closedMode = false; SinAppCore: dejar callVia y la línea de TrozosBt; build.gradle.kts; native_mock.js quizá), luego los arreglos y NOVEDADES (tope 500 por idioma).
- Siguiente: F-29 → D-8+F-72 (captura al dueño por coordinación antes de publicar) → F-69 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Antes de nada en un contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT` (la local viene vieja y el candado niega). Kotlin: `gradle test --tests X` en tests/kotlin; Maven 429: pausas de 45 s. La cabeza a revisar no puede llevar [skip ci].
- Dueño pendiente: F-20 3b (no programar sin su OK). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
