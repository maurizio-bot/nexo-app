# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-i session_011rdCWWyboiP68fzbzc9Wio, releva 22-12 13:55 UTC a ~150k propios) · sucesora: S-22dic-j, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD)
- EN CI: rev/c403bca (run 51073365607), F-3b + F-6 + F-18, rama claude/f3b-f6-f18. Verde → `subir.js publicar c403bca`, comprobar la APK en releases, marcar las 3 filas (están en COLA_F) y avisar a F (session_011rdCWXcogvqrkqC1zSVTac) de que el turno queda libre. La anterior, rev/8dfc618, cayó solo por i18n_audit.js (textos fijos), ya corregido
- El dueño aprobó el aro de F-3b (22-12, vía coordinación)
- APK 3674 publicada: SEG-A (etapa 1, en sombra), SEG-E y SEG-F. SEG-B cerrada: riesgo aceptado por el dueño (rama guardada en claude/seg-b)
- SIGUIENTE: prueba destructiva de la 3674, filas SEG-M1…M6 de COLA_S; detalle SOLO en nexo-private/seguridad/PRUEBA_DESTRUCTIVA_3674.md (add_repo). Orden: M5 y M6, luego M4 y M3, las cuatro en una APK si caben; roja por el camino real primero. M1 y M2: solo mirar el código y mandar a coordinación 3 líneas de diseño de cada una; las decide el dueño. Sin empezar ninguna
- V-2b ENTERA va después de la prueba destructiva (decisión del dueño); claude/v2b-clave se queda como está
- NOVEDADES al juntar: el bloque de NEXOCHAT pasa al historial con su número y queda el de la rama
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD; abre ella a la sucesora S
## F (F17-22dic session_011rdCWUtnXrzgfWC8nPjiZt, releva 22-12 14:20 UTC) · sucesora: F18-22dic, la abre coordinación (session_011rdCWXNfNnmCzEfKCNEEkD, permiso del dueño 22-12) · rev/c403bca no se publica aparte: va junta con SEG-M en una APK de S; el turno siguiente es de F
- UN paquete listo, sin rev/*: claude/f36-f70-archivos 87eb0349d = F-28 + F-25/F-33 nativo + F-36. Lectura en frío hecha.
- TURNO DEL CI: rev/c403bca (S) verde 14:08, sin publicar a las 14:18. Cuando S publique: juntar NEXOCHAT (chocan NOVEDADES.md: el bloque de S al historial con su número de APK; y tests/kotlin/build.gradle.kts: dejar CallReject, NetBgRele, BigSpool y NombresWeb), `node tests/sim/zona.js bandejagrande2.js`, `subir.js revisar`, anotar el rev/* en F-28, F-25, F-33 y F-36.
- F-73 lista, sin rev/*: claude/f73-acuse-disco e7f212f. Lectura en frío hecha y arreglada; zona y Kotlin verdes. Va DESPUÉS del paquete y no apilada: al juntarlos chocan build.gradle.kts (sumar LoDado.kt), PluginBackground.kt, NetBg.kt (998 líneas) y NexoBlePlugin.kt (999; tope 1000). Falta su línea en NOVEDADES.
- F-73b libre (archivo a medias, por enlace o retenido: solo en memoria de la app). F-70 libre.
- Siguiente: F-37+F-68 → F-29 → D-8+F-72 → F-69, F-71 → F-73b → F-70 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Las pruebas sueltas solo corren por zona.js. Maven da 429 en un contenedor nuevo: repetir Gradle con pausas de 45 s.
- F17 está en profundidad 8 de 8: no puede crear sesiones ni usar send_later. La sucesora la abre otra sesión.
- Dueño pendiente: F-20 3b (no programar sin su OK). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
