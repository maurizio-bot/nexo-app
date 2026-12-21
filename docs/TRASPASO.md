# TRASPASO S-011rd → sucesora S (session_011rdCWTFkoJWp7sHTHZiuNp) · 21-12 ~06:10 UTC

## S-11 (ráfaga al abrir el chat; orden del dueño, lo más importante)
- Rama `claude/s11-rafaga`: roja 804b3bb (tests/sim/s11rafaga.js, tag S11RAFAGA en ci.js) + arreglo 2976b08 → **rev/2976b08 corriendo** (run 50740052112).
- Prueba local: `node tests/sim/s11rafaga.js` FALLO antes, OK después (R1 sincronía con partes «sd i» desordenadas, R1b reabrir/reiniciar, R2 ✓✓ repetido cierra GUARDADO, R3 caducos y ya-✓✓ sin «un envío más», R4 entregados sobreviven al reinicio).
- Cambios: ble_sync.js (partes «sd i» con k/t dentro del cuerpo firmado: se esperan todas; día incompleto no se compara; `_syncResent` persistido en localStorage `nexo_sync_resent`, tope 3000/6 h); ble_ack.js:~845 (✓✓ repetido sin envío esperando → solo `ble.net.calAcuse`); net_cal.js (`state.calOk` guardado/recargado hasta CAL_CADUCA_MS, `_calPurga`, `calContactoApp` cierra lo que el chat ya tiene con ✓✓).
- **FALTA revisión en frío** (el contador da 13: el cuerpo firmado de «sd» cambia). Subagente nuevo con solo `git diff origin/NEXOCHAT...claude/s11-rafaga -- src` + esta descripción; lo que halle, roja + arreglo con commit nuevo.
- Con rev verde y frío OK → `subir.js publicar 2976b08` (o el sha final) y dar al dueño solo el número de APK.
- No confirmado en código: el «suelo >1900» del diagnóstico (ambos lados dan el mismo suelo); la causa vista es el desorden de partes «sd i» entre relés. Parte b pendiente: sockets nativos sin pong (WsClient.kt:83/156, NetBg.kt:633) y FCM que no reanima (NetBgHome.kt:291).
- Diagnóstico completo: privado `diagnosticos/DIAG_21-12_rafaga_al_abrir.md`.

## Resto: ver bloque TRASPASO al final de docs/COLA_S.md (V-0 número de APK, V-2, V-3, S-6 rojo, S-7 frío).
