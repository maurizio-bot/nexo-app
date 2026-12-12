# b) «Agregar» bimodal 0,5/1,5 s al abrir — causa probable (12-12, solo lectura de código; FALTA medirla)

**Prueba:** `tests/sim/addlento.js` L0 (líneas 109-112, tope 1,5 s en :147 y `ci.js:168`); parche = reintento «inestable» `ci.js:769-772`.

**Hipótesis (carrera):** ¿hay un escaneo de fondo en marcha al abrir?
- No → arranca de cero (tick a 80 ms, copia normal +350 ms) y `_newBarSoon` (≤ 1 cada 500 ms, `ble_ui.js:844`) pinta → ≈0,5 s.
- Sí → los anuncios vistos con el panel cerrado se tiraron (`ble_privacy.js:~436`, `_visibleUntil`=0) y la fila espera el siguiente
  aviso del intervalo de 1 s del nativo (`native_mock.js:1350`, igual que Kotlin SCAN_DEBOUNCE) → ≈1,0-1,6 s.
- Agravante: `_startUserScan` (`ble_ui.js:476`) va por `_doToggleScan`, que ALTERNA: puede parar el escaneo recién lanzado.

**Arreglo robusto propuesto:**
1. `setVisible(true)` (`ble_privacy.js:39`): sembrar `_anonSeen` con `relay.anon` visto < 3 s (no contactos, no `anonKnown`, `tok` sin
   `_kxTok`) y `_identifyNearby(deviceId, tok)`; luego `renderNewDeviceBar()` → filas al instante, sin depender de la fase del tick.
2. `_startUserScan` nunca apaga: `_userScanRequest()` en vez de `_doToggleScan`.
3. Prueba roja: en addlento, escaneo de presencia ya en marcha antes de abrir → hoy ~1,5 s; con el arreglo ≤ 0,5 s. Quitar el reintento.
