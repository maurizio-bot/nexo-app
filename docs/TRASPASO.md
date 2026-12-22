# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-h session_011rdCWURdPZxX6U1wufoKQZ, releva 22-12 11:30 UTC a ~150k propios)
- EN CI: rev/a314ef0 (run 51043115646), SEG-A, B, E y F, de claude/seg-ab a314ef0; el turno es de S. Verde → `subir.js publicar a314ef0`, comprobar la release y avisar a coordinación; rojo → arreglo en claude/seg-ab con commit nuevo
- Después el turno es de F; luego S: V-2b etapa 1, claude/v2b-clave 698f19b (junta la 3666, sin volver a correr sus pruebas JVM); chocará con SEG en tests/kotlin/build.gradle.kts (van los dos juegos de archivos); faltan NOVEDADES y rev/*. ETAPA 3, solo con el sí del dueño
- F-3b: claude/f3b-aro a8da927, prueba verde; captura f3b_aro.png en claude/capturas enviada a coordinación: NO publicar sin el visto bueno del diseño; faltan NOVEDADES y rev/*
- F-6: claude/f6-foto-bt, l2mediano.js verde, lectura en frío hecha; faltan NOVEDADES y rev/*
- F-18: claude/f18-reenvio 8c80486, zdormido.js verde, lectura en frío sin regresiones; faltan NOVEDADES y rev/*. Lo demás de F-18 pide un diagnóstico de la 3666 o posterior
- «Mensajes destacados» sin marcar lo sin verificar: lo pregunta coordinación, no hacerlo aún
- NOVEDADES al juntar: el bloque de NEXOCHAT pasa al historial con su número y queda el de la rama
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD; abre ella a la sucesora S
## F (F12-22dic session_011rdCWWzqUdHFsPvXJqFugv, releva 22-12 ~10:20 UTC)
- EN CI: rev/1601bb7 (run 51031233428, lanzado 10:13 UTC) = claude/f21-reofrece: Navidad + F-21 p1 + F-25 JS + F-20 3a + F-22 + F-34. NAVIDAD SALE EL 23-12 A MÁS TARDAR (hora de México). Verde → `subir.js publicar 1601bb7`, comprobar la release, número al dueño y línea a coordinación.
- Si sale rojo: arreglo en commit nuevo. OJO: si el arreglo solo toca pruebas, `subir.js revisar` lo niega («ya salió ROJO»): sello_ci.mismosArbol compara solo la app; no saltárselo, corregir la herramienta con su prueba o avisar a coordinación.
- NOVEDADES de ese paquete no nombra F-22: al pasarlo al historial, añadir «Eliminar para todos, editar y reaccionar le llegan al otro aunque vuelva días después».
- Siguiente APK: F-33 lista en claude/f33-auth c9f26613b (falta UN frío del diff, juntar NEXOCHAT, NOVEDADES, revisar); mirar la espera de hasta 120 s de su fila. Su parte nativa (NetBg.kt) queda pendiente.
- Luego: F-65 (pérdida con ✓✓ dormida; la primera, sin empezar) → F-66 → F-67 (captura al dueño) → F-25 nativo → F-36+F-70 (3 líneas de diseño a coordinación antes) → F-37+F-68 → F-28 → F-29 → D-8+F-72 → F-69, F-71 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto y lo demás. F-65…F-72 salen de la matriz F-35, por lectura: comprobar con la roja.
- Gasto (dueño 22-12, vía coordinación): sin subagentes salvo logs largos de un CI rojo; un frío por paquete; CI con una sola espera; ítems chicos juntos en una APK.
- Dueño pendiente: F-20 3b. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD (solo publicar, rojo, bloqueo, permiso negado o relevo).
