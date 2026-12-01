# Traspasos del 30-11 retirados de ESTADO.md

- **30-11 ~16:00 México (Opus) — EMPEZAR AQUÍ.** **APK 3190** (`c0c3db92` = lo de la 3186 + pruebas ajustadas) en CI, termina ~16:35.
  La 3186, 3188 y 3189 fallaron cada una en una prueba de TIEMPOS distinta (CI con 3 pruebas a la vez): `lpvida` S3, `call2`,
  `unirllamada`, `caminos` (puente 27 s > 20), `estadovideo` V3; todas ajustadas. **Arreglo de raíz ya en NEXOCHAT (`[skip ci]`):
  `ci.js` repite SOLA cada prueba que falló (≤ 8); si sola pasa → «≈ INESTABLE», no frena la APK.** Si la 3190 falla: lanzar de nuevo
  con `gh api -X POST repos/maurizio-bot/nexo-app/actions/workflows/build-apk.yml/dispatches -f ref=NEXOCHAT` (ya lleva el reintento).
  Si pasa: decirle al dueño que está lista (pruebas para el dueño: más abajo).
- **Escalón 3** (rama `ccr-5d6c77dd-ydy8ua`, último `5d0cbf06` + ci.js): calendario de escaneo `scan_cal.js`, texto por Bluetooth
  §4.2 + `6dc5c341`, nativo calmado que para a la hora, S8 enlace repetido (Kotlin+gemelo+vectores), al encender el Bluetooth lo
  pendiente busca ya. `reconecta` S7 y `lpvida` S14 ya pasan. PENDIENTE antes de subirlo: batería local (`/home/user/bat3_out.txt` se
  corrió con carga, no vale) y **`TAMAÑO` falla: `ble_connections.js` pasó el tope de tamaño** → partir el calendario a su archivo.
- **30-11 ~08:30 México (Opus) — EMPEZAR AQUÍ.** CI de la APK **3186** (`c7795431`) en curso, termina ~09:10; aviso programado
  a las 09:12. Si pasa → escalón 3. Si falla → arreglarlo primero. **OJO límite semanal en aviso (`allowed_warning`), se
  reinicia el sáb 06-12 ~02:00 México:** hasta entonces, lo barato; lo grande (modo concierto) después del reinicio.
  Hecho: 11 sesiones viejas archivadas; web (gh-pages + `web/`) con fondo azul noche `#0d1120`, textos grises al 80 % y azules
  claros (el dueño: «fondo muy opaco, el azul oscuro casi no se lee»); 11 docs viejos de investigación movidos a `docs/historial/`.
  El traspaso de las 03:30 (los dos ABIERTOS, ya cerrados en la 3186) pasó a `docs/historial/ESTADO_traspaso_hasta_2026-11-29.md`.
  Orden del dueño 30-11: terminar lo funcional (Bluetooth → Wi-Fi → Wi-Fi Direct → cambio entre caminos); luego modo concierto.
