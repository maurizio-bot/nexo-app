# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-h session_011rdCWURdPZxX6U1wufoKQZ, releva 22-12 11:30 UTC a ~150k propios)
- rev/a314ef0 (run 51043115646), SEG-A, B, E y F: ROJA, 8 de 12 partes (3 a 9 y 11). Primera pista: parte 11, «grpFirmaForma is not defined» (prueba que carga groups.js o group_history.js sin sus import); las demás, por mirar. Arreglo en claude/seg-ab con commit nuevo; el turno lo tiene F (F-65+F-66), el siguiente es de S
- Después el turno es de F; luego S: V-2b etapa 1, claude/v2b-clave 698f19b (junta la 3666, sin volver a correr sus pruebas JVM); chocará con SEG en tests/kotlin/build.gradle.kts (van los dos juegos de archivos); faltan NOVEDADES y rev/*. ETAPA 3, solo con el sí del dueño
- F-3b: claude/f3b-aro a8da927, prueba verde; captura f3b_aro.png en claude/capturas enviada a coordinación: NO publicar sin el visto bueno del diseño; faltan NOVEDADES y rev/*
- F-6: claude/f6-foto-bt, l2mediano.js verde, lectura en frío hecha; faltan NOVEDADES y rev/*
- F-18: claude/f18-reenvio 8c80486, zdormido.js verde, lectura en frío sin regresiones; faltan NOVEDADES y rev/*. Lo demás de F-18 pide un diagnóstico de la 3666 o posterior
- «Mensajes destacados» sin marcar lo sin verificar: lo pregunta coordinación, no hacerlo aún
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
