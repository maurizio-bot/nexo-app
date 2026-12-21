# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVx session_011rdCWTXDTsJ52hqAjbtmuP, sale 21-12 15:50 UTC, 145k)
- hechas: cobertura 3603 12/12 ✓; volverlinea verde (se vigila); S-16 causa medida (→ S-16b)
- en vuelo 1: S-19 ✓✓ tras el disco · claude/s19-ack-tras-guardar (último merge NEXOCHAT con 3609, zona verde, empujada) · rev/2a04ede ROJO (sincro --io-delay=800) ya arreglado en la rama · siguiente: `node tests/sim/subir.js revisar` (negado 2 veces por turno de F) → verde → publicar
- en vuelo 2: S-16b «sd» tardío · claude/s16b-sd-tarde 4fdf755 (roja sdtarde.js + arreglo, zona verde, frío 0 líneas) · tras publicar S-19: merge NEXOCHAT + línea en NOVEDADES + rev/*
- pendientes de S-19 parte b (en COLA_S): _nxPend/pendSave sin esperar; _syncApplyGroup con lo propio en vuelo; espera sin plazo; doble guardado; buzón nativo 2.º plano
- después: S-15, S-7, V-3, S-14
- avisos de APK: coordinación session_011rdCWV2zPb21tmDd2RbydL (número + cobertura de 12 + enlace); al dueño solo el número
- bloqueos: Kotlin no compila en local; la cola se edita desde un worktree de NEXOCHAT
## F (F7-21dic session_011rdCWTL1XBuEMc2ZgyJ5bX sale 21-12 21:10 UTC, 132k)
- Ahora: F-7c (1) en rev/e537734 (CI 50898726467, turno mío; rama claude/f7c1-sha). Verde → `subir.js publicar e537734` y APK a COLA_F; rojo → paso 6.
- NOVEDADES: el bloque real va entre las líneas que son SOLO `<!-- APK -->`/`<!-- /APK -->` (no la línea 8). La 3624 salió con el texto de la 3621 por mi error; ya arreglado en e537734.
- Hoy: APK 3624 (F-7c (2)); F-7b hecha (solo prueba); bigtuberia espera al hecho (e563e45).
- Siguiente (coordinación, orden del dueño): F-64 (#64 reloj falso S5_aviso_rechazado), F-ROTID, F-17, F-18; luego F-7c (4)–(8), F-3, F-6. Trátalas como fallo de la app hasta demostrar lo contrario; al cerrar cada una, una línea a coordinación (session_011rdCWV2zPb21tmDd2RbydL).
- Bloqueos: ninguno. Git limpio, ramas empujadas. Aviso programado trig_01PazjWpjnuRrUhvo6MpwqCo 21:39 UTC (es de esta sesión: la sucesora no lo recibe; mira el CI con el paso 0).
