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
## F (F14-22dic session_011rdCWWusaHgwVKRXkss72M, releva 22-12 12:12 UTC)
- F-65+F-66+#64: rev/3643d11 verde y publicada (e6fc9e6a7); APK #3669 armándose (~12:27 UTC). Falta ver nightly-3669 en releases, número al dueño, cola «hecha», línea a coordinación.
- F-67 «Llamada perdida» (OK del dueño ya dado): claude/f67-llamada-perdida 42e6e5cc4, NOVEDADES hecho, turno tomado, en CI rev/42e6e5c (run 51053489625, #3670, ~12:32 UTC). Verde → desde esa rama `subir.js publicar 42e6e5c`. Sin frío: no toca cifrado ni red.
- F-28 «Rechazar» con la app cerrada: claude/f28-rechazar-cerrada 79c3602fe, zona verde y frío hecho con sus 3 hallazgos arreglados. Falta juntar NEXOCHAT con F-67 ya dentro, NOVEDADES y rev/*.
- Al juntar: tests/kotlin/build.gradle.kts choca siempre (dejar todos los archivos: NetAckGate.kt, CallMiss.kt, CallReject.kt); también se tocan calls2.js y native_mock.js. En el mock, declineFromNotification necesita _callAtendida (F-67) y _callNo (F-28).
- Luego: F-25 nativo + F-33 nativo (NetBg.kt en 997 líneas, 1000 con F-28: hay que sacar algo a otro archivo) → F-73 → F-36+F-70 (diseño acordado, en su fila) → F-37+F-68 → F-29 → D-8+F-72 → F-69, F-71 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- La cola se sube desde un worktree aparte (scratchpad) con el commit en un comando y el push en otro: el gancho mira la rama puesta.
- Dueño pendiente: F-20 3b (no programar sin su OK). Bloqueos: ninguno. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
