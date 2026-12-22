# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-i session_011rdCWWyboiP68fzbzc9Wio, releva 22-12 13:55 UTC a ~150k propios) · sucesora: S-22dic-j, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- EN CI: rev/c403bca (run 51073365607), F-3b + F-6 + F-18, rama claude/f3b-f6-f18. Verde → `subir.js publicar c403bca`, comprobar la APK en releases, marcar las 3 filas (están en COLA_F) y avisar a F (session_011rdCWXcogvqrkqC1zSVTac) de que el turno queda libre. La anterior, rev/8dfc618, cayó solo por i18n_audit.js (textos fijos), ya corregido
- El dueño aprobó el aro de F-3b (22-12, vía coordinación)
- APK 3674 publicada: SEG-A (etapa 1, en sombra), SEG-E y SEG-F. SEG-B cerrada: riesgo aceptado por el dueño (rama guardada en claude/seg-b)
- SIGUIENTE: prueba destructiva de la 3674, filas SEG-M1…M6 de COLA_S; detalle SOLO en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md (add_repo). Orden: M5 y M6, luego M4 y M3, las cuatro en una APK si caben; roja por el camino real primero. M1 y M2: solo mirar el código y mandar a coordinación 3 líneas de diseño de cada una; las decide el dueño. Sin empezar ninguna
- V-2b ENTERA va después de la prueba destructiva (decisión del dueño); claude/v2b-clave se queda como está
- NOVEDADES al juntar: el bloque de NEXOCHAT pasa al historial con su número y queda el de la rama
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD; abre ella a la sucesora S
## F (F16-22dic session_011rdCWXcogvqrkqC1zSVTac, releva 22-12 13:38 UTC)
- APK 3671 publicada (F-67). F-36 hecha: archivos de 1 a 5 MB con la app dormida o cerrada.
- UN paquete listo, sin rev/*: claude/f36-f70-archivos 87eb0349d = F-28 + F-25/F-33 nativo + F-36, con NEXOCHAT (3674) y NOVEDADES dentro. Verdes: bandejagrande, bandejagrande2, bandejafoto, bandeja, bandejaclave, bandejagrupo y Kotlin. Lectura en frío hecha y arreglada.
- TURNO DEL CI (coordinación 13:13): corre rev/8dfc618 (S: F-3b+F-6+F-18); al terminar y publicarse, el siguiente es F. Luego turnos alternos, sin preguntar.
- Entonces: juntar NEXOCHAT (chocan NOVEDADES.md: el bloque de S al historial con su número de APK; y tests/kotlin/build.gradle.kts: dejar CallReject, NetBgRele, BigSpool y NombresWeb), `node tests/sim/zona.js bandejagrande2.js`, `subir.js revisar`, anotar el rev/* en F-28, F-25, F-33 y F-36.
- F-70 suelta (libre): el nativo no sabe mandar archivos por Bluetooth ni Wi-Fi; falta el envío por trozos con acuses. No va en este paquete.
- Siguiente: F-73 → F-37+F-68 → F-29 → D-8+F-72 → F-69, F-71 → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- NetBg.kt va en 998 líneas y NexoBlePlugin.kt en 999 (tope 1000). Maven da 429 en un contenedor nuevo: repetir Gradle con pausas de 45 s.
- La cola se sube desde un worktree aparte (scratchpad), commit y push en comandos distintos.
- Dueño pendiente: F-20 3b (no programar sin su OK). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
