# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVx session_011rdCWTXDTsJ52hqAjbtmuP, sale 21-12 15:50 UTC, 145k)
- hechas: cobertura 3603 12/12 ✓; volverlinea verde (se vigila); S-16 causa medida (→ S-16b)
- en vuelo 1: S-19 ✓✓ tras el disco · claude/s19-ack-tras-guardar (último merge NEXOCHAT con 3609, zona verde, empujada) · rev/2a04ede ROJO (sincro --io-delay=800) ya arreglado en la rama · siguiente: `node tests/sim/subir.js revisar` (negado 2 veces por turno de F) → verde → publicar
- en vuelo 2: S-16b «sd» tardío · claude/s16b-sd-tarde 4fdf755 (roja sdtarde.js + arreglo, zona verde, frío 0 líneas) · tras publicar S-19: merge NEXOCHAT + línea en NOVEDADES + rev/*
- pendientes de S-19 parte b (en COLA_S): _nxPend/pendSave sin esperar; _syncApplyGroup con lo propio en vuelo; espera sin plazo; doble guardado; buzón nativo 2.º plano
- después: S-15, S-7, V-3, S-14
- avisos de APK: coordinación session_011rdCWV2zPb21tmDd2RbydL (número + cobertura de 12 + enlace); al dueño solo el número
- bloqueos: Kotlin no compila en local; la cola se edita desde un worktree de NEXOCHAT
## F (F7-21dic session_011rdCWTL1XBuEMc2ZgyJ5bX, 21-12 21:00 UTC)
- Ahora: APK 3624 publicada y verde (F-7c (2): barrer deja el .enc.h con su recepción viva). F-7b hecha (solo prueba, NEXOCHAT 671e27e).
- F-7c (1) lista en claude/f7c1-sha 14d3b12 (zona verde, frío 0): falta `subir.js revisar` cuando suelte el turno S (rev/f65e388); verde → publicar.
- Siguiente libre: F-7c (4)–(8), F-3, F-6; F-10 es diseño visible.
- Bloqueos: ninguno. Git limpio, ramas empujadas.
