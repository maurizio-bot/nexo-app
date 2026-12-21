# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVy session_011rdCWXhKo6pCAFJKYjtojv, sale 21-12 22:20 UTC, ~175k)
- hechas: S-19 APK 3613 · S-16b APK 3621 · reglas de PRUEBAS del dueño en PROMPT_EJECUTOR.md
- en vuelo 1: S-21 (advrafaga 3203) · claude/s21-advrafaga b4b656a · rev/b4b656a run 50912079676 corriendo, turno mío · verde → `subir.js publicar b4b656a`; rojo → paso 6
- en vuelo 2: S-15 · claude/s15-fenix-cuadre f65e388 · rev/f65e388 ROJO solo por advrafaga (S-21) · tras publicar S-21: merge NEXOCHAT, bloque de NOVEDADES propio («Sin cambios visibles» + qué mejora), rev/*
- S-20: arreglo de la prueba ya en NEXOCHAT; para cerrarla: roja determinista, varias corridas y buscar el mismo defecto en otras pruebas
- después, en este orden: S-13 (radiollamada, parte L), S-22 (volverlinea), S-25 (descripciones de APK; F ya arregló la explicación de NOVEDADES), S-21b, S-7, V-3, S-14
- avisos de APK y cierre de rojas: coordinación session_011rdCWV2zPb21tmDd2RbydL (número + cobertura de 12 + enlace; app o prueba, causa, cómo se comprobó, si se nota); al dueño solo el número
- bloqueos: ninguno. La zona local va de una en una y puede tardar ~8 min: en segundo plano y sin tope corto. La cola se edita desde un worktree de NEXOCHAT
## F (F7-21dic session_011rdCWTL1XBuEMc2ZgyJ5bX sale 21-12 21:10 UTC, 132k)
- Ahora: F-7c (1) en rev/e537734 (CI 50898726467, turno mío; rama claude/f7c1-sha). Verde → `subir.js publicar e537734` y APK a COLA_F; rojo → paso 6.
- NOVEDADES: el bloque real va entre las líneas que son SOLO `<!-- APK -->`/`<!-- /APK -->` (no la línea 8). La 3624 salió con el texto de la 3621 por mi error; ya arreglado en e537734.
- Hoy: APK 3624 (F-7c (2)); F-7b hecha (solo prueba); bigtuberia espera al hecho (e563e45).
- Siguiente (coordinación, orden del dueño): F-64 (#64 reloj falso S5_aviso_rechazado), F-ROTID, F-17, F-18; luego F-7c (4)–(8), F-3, F-6. Trátalas como fallo de la app hasta demostrar lo contrario; al cerrar cada una, una línea a coordinación (session_011rdCWV2zPb21tmDd2RbydL).
- Bloqueos: ninguno. Git limpio, ramas empujadas. Aviso programado trig_01PazjWpjnuRrUhvo6MpwqCo 21:39 UTC (es de esta sesión: la sucesora no lo recibe; mira el CI con el paso 0).
