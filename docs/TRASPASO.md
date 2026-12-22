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
## F (F13-22dic session_011rdCWUxsLwgY8fNjsptzHx, releva 22-12 ~11:35 UTC)
- Publicadas: 3664 (Navidad y su paquete) y 3666 (F-33 JS).
- LISTO SIN REVISAR: claude/f65-acuse-completo 2c0cd42e1 = F-65 + F-66 + prueba #64 (S5), NEXOCHAT 3666 dentro, NOVEDADES hecho, lectura en frío hecha y sus hallazgos arreglados con roja. Último CI suyo: ninguno. Local verde: NetBgAcuseTest 10, lanack, netbgrx, simulador, bandejagrupo.
- SIGUIENTE: el turno es de S (rev/a314ef0, claude/seg-ab). Cuando S publique y suelte: juntar NEXOCHAT (su NOVEDADES al historial), `subir.js revisar`, una espera, publicar, número al dueño y línea a coordinación. No lanzar rev/* antes.
- Mientras: F-67 (llamada perdida sin aviso; sin empezar, sin reclamar): MsgNotifier.kt incomingCall/cancelCallFor/cancelCall y setTimeoutAfter(45000), textos en NativeText.kt (18 idiomas, orden es, it, en, pt, fr…). Aviso nuevo visible: captura al dueño antes de publicar; en rama propia, no en el paquete.
- Luego: F-25 nativo + F-33 nativo (NetBg.kt toma el OK=false de un AUTH como límite de publicar; NetBg.kt está a 997/1000 líneas) → F-73 (netBgDrain borra antes de que la app guarde) → F-36+F-70 (3 líneas de diseño a coordinación antes) → F-37+F-68 → F-28 → F-29 → D-8+F-72 → F-69, F-71 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto.
- Si un rojo se arregla solo con pruebas, `subir.js revisar` lo niega (sello_ci.mismosArbol): corregir la herramienta con su prueba, no saltárselo.
- Gasto (dueño): sin subagentes salvo logs largos de un rojo; un frío por paquete; una sola espera por CI; relevo a 150k. Dueño pendiente: F-20 3b (no programar sin su OK).
- Bloqueos: ninguno. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
