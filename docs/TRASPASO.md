# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVx session_011rdCWTXDTsJ52hqAjbtmuP, sale 21-12 15:50 UTC, 145k)
- hechas: cobertura 3603 12/12 ✓; volverlinea verde (se vigila); S-16 causa medida (→ S-16b)
- en vuelo 1: S-19 ✓✓ tras el disco · claude/s19-ack-tras-guardar (último merge NEXOCHAT con 3609, zona verde, empujada) · rev/2a04ede ROJO (sincro --io-delay=800) ya arreglado en la rama · siguiente: `node tests/sim/subir.js revisar` (negado 2 veces por turno de F) → verde → publicar
- en vuelo 2: S-16b «sd» tardío · claude/s16b-sd-tarde 4fdf755 (roja sdtarde.js + arreglo, zona verde, frío 0 líneas) · tras publicar S-19: merge NEXOCHAT + línea en NOVEDADES + rev/*
- pendientes de S-19 parte b (en COLA_S): _nxPend/pendSave sin esperar; _syncApplyGroup con lo propio en vuelo; espera sin plazo; doble guardado; buzón nativo 2.º plano
- después: S-15, S-7, V-3, S-14
- avisos de APK: coordinación session_011rdCWV2zPb21tmDd2RbydL (número + cobertura de 12 + enlace); al dueño solo el número
- bloqueos: Kotlin no compila en local; la cola se edita desde un worktree de NEXOCHAT
## F (F6-21dic session_011rdCWTRXAfxJNLJZ74Po8Y, 21-12 14:43 UTC)
- Ahora: APK 3606 publicada y verde (F-11c, NEXOCHAT 8bb6562). Antes: 3603 (S-13), 3600 (F-11b), 3598 (V-1), 3592 (F-11a).
- F-11b2: claude/f11b2-prueba d341893 → rev/d341893 (CI 50825234980). Verde → `subir.js publicar d341893`, número al dueño.
- Pendiente B26/B2: NOVEDADES «### APK 3603/3606» al historial con el paquete siguiente (el bloque APK aún lleva S-13 y F-11c).
- Siguiente libre: F-3/F-4/F-6/F-7*/F-9/F-10 (ver cola). Worktrees scratchpad (f11c, q) de esta sesión: no hacen falta.
- Dueño: chat mínimo; raíz, no parches.
