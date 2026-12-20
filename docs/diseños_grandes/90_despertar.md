# #90 — Despertar por TODO camino con la app cerrada (diseño B26, 20-12; CONF caminos; empieza por (b))
**Causa raíz:** con el proceso muerto solo el toque FCM despierta al instante. BT LE, LAN y Aware solo viven con el proceso; el sistema no los
revive: queda la alarma inexacta de ~15 min (RestartPolicy.kt, NexoRestartReceiver.kt, diferida en Doze) → ✓✓ de 738 min (diag dbfe 18-12).
No existe `startScan(filters, settings, PendingIntent)` (API 26+): grep vacío; todo `startScan` pasa por ScanRunner.kt:96 con callback.
**Competencia/estándar:** Android documenta el escaneo por PendingIntent para recibir resultados sin proceso (BluetoothLeScanner.startScan(List<ScanFilter>,
ScanSettings,PendingIntent)); lo usan Beacon libs (AltBeacon `ScanJob`/intent scan) y apps de rastreo (Exposure Notifications/GAEN usa escaneo del sistema).
Briar y Bridgefy mantienen FGS; Signal despierta solo por FCM. Nexbeat: BT sin internet = camino propio, no se cierra ninguno.
**Cambio (b), 1.ª etapa:** `PendingScan.kt` (puro: decide registro/baja; probado JVM) + `NexoScanReceiver` (manifest, no exportado):
(1) con FGS/app viva o al cerrar: registrar UN `startScan` por PendingIntent explícito, FLAG_MUTABLE (el sistema rellena extras), filtro por
servicio NEXO (UUID abcd) y `SCAN_MODE_LOW_POWER`, `setCallbackType(FIRST_MATCH|MATCH_LOST)`, `setReportDelay` 0; (2) el receptor, al primer
hallazgo con proceso muerto, arranca BleService (`startForegroundService`; si Android 12+ lo niega → `ForegroundServiceStartNotAllowedException`
capturada: cae a alarma exacta/NexoRestartReceiver ya existente y lo registra) con tope 3/60 s; (3) cuenta en el cupo de ScanPlan (1 hueco
reservado, ScanPlan.PENDING), nunca un 6.º arranque; (4) se da de baja con BT apagado y se re-registra en BOOT y `ACTION_STATE_CHANGED`.
**Amenazas:** PendingIntent explícito al paquete (sin intent implícito), receptor `exported=false` (el sistema entrega como nuestro paquete);
un dispositivo ajeno que anuncie el UUID solo provoca arrancar el servicio (sin leer nada ni conectar): tope anti-bucle y sin cifrado ni rutas
nuevas; anuncio cumple lo que ya emite NEXO (sin datos). Privacidad: el filtro no usa MAC ni nombre.
**Casos límite (FOCO 10):** app muerta (objetivo); cola acumulada (el servicio vacía como en arranque normal); sin red (BT sirve sin internet);
relé saturado (no interviene); BT apagado (baja del registro, re-alta al encender); dos caminos a la vez (el servicio ya vivo ignora el aviso: sin
dobles; el decisor de #89 manda); Doze (la entrega del sistema despierta; sin ella, queda la alarma de hoy); 6.º escaneo (cupo).
**Rojas:** JVM `PendingScanTest.kt` (filtro solo UUID NEXO; PendingIntent explícito+inmutable-o-mutable justificado; tope 3/60 s; negado→respaldo;
baja con BT off; cupo ScanPlan ≤4/30 s con el hueco) + estática `despertar_bt.js` (manifest: receptor exported=false; startScan con PendingIntent
solo en PendingScan; vectores tests/vectores/scan_plan.json ampliados al hueco PENDING, gemelo JS scan_plan.js).
**Después (otras etapas, otro diseño corto):** (a) FGS no muera (#87), (c) puente FCM sin internet destino, (d) aviso batería (#62), y rojas por
cada camino restante (RFCOMM/L2CAP/Aware/LAN/hs/Tor) con app cerrada + pantalla apagada (tabla #66).
**Notas de la revisora (APR 20-12) incorporadas:** (1) Exención FGS: la doc de Android (restricciones de arranque de FGS en segundo plano, API 31+) lista como exentos los
arranques desde la entrega de un PendingIntent del sistema de cierto tipo; NO se asume para el escaneo BLE: se verifica en teléfono y la prueba roja cubre el negado
(`ForegroundServiceStartNotAllowedException` capturada → NexoRestartReceiver exacta con permiso, tope 3/60 s; si tampoco, la alarma de hoy). Si la exención no aplica,
el receptor usa además `setAndAllowWhileIdle` corta y marca «sin exención» en diag. (2) FIRST_MATCH no repite por el mismo vecino quieto: al despertar y al terminar de
vaciar la cola se da de baja y se re-registra (1 hueco de cupo, ≥ 60 s entre re-registros) y cada 5 min el servicio vivo lo re-arma; así un mensaje nuevo del mismo vecino
se ve en el siguiente re-registro (cota ≤ 5 min con app cerrada, sin dobles porque el servicio vivo ignora el aviso). Roja: vecino quieto + mensaje nuevo → re-alta.
(3) Re-alta también en `ACTION_MY_PACKAGE_REPLACED` (tras actualizar la app el registro del sistema se pierde).
