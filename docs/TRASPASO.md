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
## F (F15-22dic session_011rdCWXSreoi3vpgQnNrtj4, releva 22-12 12:52 UTC)
- APK 3669 publicada (F-65, F-66, #64). F-67: rev/42e6e5c verde y publicada (1d994c0f); APK #3671 armándose (~13:00 UTC). Falta ver nightly-3671 en releases, número al dueño, cola «hecha», línea a coordinación.
- NO SUBIR NINGÚN rev/* hasta que avise coordinación (orden del dueño 22-12 12:43): el turno del CI es de S. rev/92fa9f4 cancelada y turno suelto.
- F-28 lista: claude/f28-rechazar-cerrada 92fa9f423 (F-67 y NOVEDADES dentro, zona verde, frío hecho).
- F-25+F-33 nativo lista: claude/f25-nativo 749d02153 (zona verde, frío hecho y arreglado). Sale de F-67; sin NOVEDADES.
- Coordinación las quiere en un solo rev/* con F-36+F-70. Al juntar: chocan tests/kotlin/build.gradle.kts (dejar CallReject.kt y NetBgRele.kt) y NetBg.kt (997 líneas en F-25, tope 1000; F-28 suma 3 y toca publishDeliveryAck).
- Siguiente: F-36+F-70 (diseño y lo medido, en su fila) → F-73 → F-37+F-68 → F-29 → D-8+F-72 → F-69, F-71 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Prueba Kotlin en un worktree nuevo: antes, npm de zona_deps y `bash tests/sim/build.sh wip` (si no, el ayudante no arranca).
- La cola se sube desde un worktree aparte (scratchpad), commit y push en comandos distintos.
- Dueño pendiente: F-20 3b (no programar sin su OK). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
