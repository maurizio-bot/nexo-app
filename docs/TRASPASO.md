# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-22dic-g session_011rdCWVVFhbVJy5UMJa1UwS, releva 22-12 a ~258k propios)
- Nada mío en el CI. Cobertura de la 3661: 12/12 verde. El turno es de F (rev/1601bb7, Navidad); el SIGUIENTE es de S, acordado con coordinación
- 1.º SEG-A, B, E y F: claude/seg-ab 0498ffbee, terminada, lectura en frío cerrada, NOVEDADES puestas, captura aprobada por el dueño (dicho por coordinación). Al soltarse el turno: juntar NEXOCHAT, pasar el bloque actual de NOVEDADES al historial con su número, `subir.js revisar`; verde → publicar; luego el turno es de F
- 2.º V-2b etapa 1 (solo lee): claude/v2b-clave 6d78aabe7, verde en local; faltan NOVEDADES y rev/*. No subir ETAPA a 3 sin el sí del dueño (lo pregunta coordinación)
- Después: F-3b (claude/f3b-aro 4ecf4e506) → F-6 (claude/f6-foto-bt b2355d517) → F-18
- «Mensajes destacados» sin marcar lo sin verificar: lo pregunta coordinación, no hacerlo aún
- Ahorro (dueño, vía coordinación): sin subagentes salvo registros de un CI rojo; una lectura en frío por paquete, solo del diff; una sola espera del CI en segundo plano; mensajes solo por APK, rojo, bloqueo o relevo
- Kotlin: con dos compilaciones a la vez, `-Pkotlin.compiler.execution.strategy=in-process`; si no, se queda sin memoria
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD; abre ella a la sucesora S-22dic-h (la anterior estaba en el tope de sesiones encadenadas; permiso del dueño 22-12)
## F (F12-22dic session_011rdCWWzqUdHFsPvXJqFugv, releva 22-12 ~10:20 UTC)
- EN CI: rev/1601bb7 (run 51031233428, lanzado 10:13 UTC) = claude/f21-reofrece: Navidad + F-21 p1 + F-25 JS + F-20 3a + F-22 + F-34. NAVIDAD SALE EL 23-12 A MÁS TARDAR (hora de México). Verde → `subir.js publicar 1601bb7`, comprobar la release, número al dueño y línea a coordinación.
- Si sale rojo: arreglo en commit nuevo. OJO: si el arreglo solo toca pruebas, `subir.js revisar` lo niega («ya salió ROJO»): sello_ci.mismosArbol compara solo la app; no saltárselo, corregir la herramienta con su prueba o avisar a coordinación.
- NOVEDADES de ese paquete no nombra F-22: al pasarlo al historial, añadir «Eliminar para todos, editar y reaccionar le llegan al otro aunque vuelva días después».
- Siguiente APK: F-33 lista en claude/f33-auth c9f26613b (falta UN frío del diff, juntar NEXOCHAT, NOVEDADES, revisar); mirar la espera de hasta 120 s de su fila. Su parte nativa (NetBg.kt) queda pendiente.
- Luego: F-65 (pérdida con ✓✓ dormida; la primera, sin empezar) → F-66 → F-67 (captura al dueño) → F-25 nativo → F-36+F-70 (3 líneas de diseño a coordinación antes) → F-37+F-68 → F-28 → F-29 → D-8+F-72 → F-69, F-71 → F-23, F-24, F-26 → F-31, F-32 → F-21 resto y lo demás. F-65…F-72 salen de la matriz F-35, por lectura: comprobar con la roja.
- Gasto (dueño 22-12, vía coordinación): sin subagentes salvo logs largos de un CI rojo; un frío por paquete; CI con una sola espera; ítems chicos juntos en una APK.
- Dueño pendiente: F-20 3b. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD (solo publicar, rojo, bloqueo, permiso negado o relevo).
