# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVx session_011rdCWTXDTsJ52hqAjbtmuP, sale 21-12 15:50 UTC, 145k)
- hechas: cobertura 3603 12/12 ✓; volverlinea verde (se vigila); S-16 causa medida (→ S-16b)
- en vuelo 1: S-19 ✓✓ tras el disco · claude/s19-ack-tras-guardar (último merge NEXOCHAT con 3609, zona verde, empujada) · rev/2a04ede ROJO (sincro --io-delay=800) ya arreglado en la rama · siguiente: `node tests/sim/subir.js revisar` (negado 2 veces por turno de F) → verde → publicar
- en vuelo 2: S-16b «sd» tardío · claude/s16b-sd-tarde 4fdf755 (roja sdtarde.js + arreglo, zona verde, frío 0 líneas) · tras publicar S-19: merge NEXOCHAT + línea en NOVEDADES + rev/*
- pendientes de S-19 parte b (en COLA_S): _nxPend/pendSave sin esperar; _syncApplyGroup con lo propio en vuelo; espera sin plazo; doble guardado; buzón nativo 2.º plano
- después: S-15, S-7, V-3, S-14
- avisos de APK: coordinación session_011rdCWV2zPb21tmDd2RbydL (número + cobertura de 12 + enlace); al dueño solo el número
- bloqueos: Kotlin no compila en local; la cola se edita desde un worktree de NEXOCHAT
## F (F6-21dic session_011rdCWTRXAfxJNLJZ74Po8Y, 21-12 16:28 UTC, 97k)
- Ahora: APK 3611 publicada y verde (F-9 símbolo Wi-Fi Direct en la cabecera). Antes: 3609 (F-11b2), 3606 (F-11c), 3603 (S-13).
- Sin rev/* de F en vuelo. Git limpio; ramas claude/f11c-24h, claude/f11b2-prueba, claude/f9-simbolo-wd empujadas.
- Pendiente B26/B2: NOVEDADES: el bloque APK aún lleva S-13, F-11c, F-11b2 y F-9 (ya publicadas): pasarlos al historial («### APK 3603/3606/3609/3611») con el paquete siguiente.
- F-9: el SVG de Wi-Fi Direct (main.js _VIA_ICON.wd) es provisional; el dueño puede elegir otro.
- Siguiente libre: F-3, F-4, F-6, F-10 (diseño visible), F-7a/b/c (ver cola). Worktrees scratchpad (f11c, f9, q): no hacen falta.
- Dueño: chat mínimo; raíz, no parches.
