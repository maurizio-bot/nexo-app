# Diag. 3278 (10-12 06:50 Vivo y 06:52 S24, cambio_camino lan↔ble) — P7 · Carga tomada por «mala señal» del Wi-Fi local

Análisis de `session_011rdCWUubQAvXXUcQSaTGzW` (solo lectura; registro en el privado). Comprobar las líneas con grep antes de tocar.

## Hechos
1. Los dos en la MISMA Wi-Fi con buena señal (S24 −56 dBm, Vivo −50 dBm). Aun así el lan entre ellos sube y baja: 26 cambios de
   camino hoy en el S24, 10 en el Vivo; «Señal Wi-Fi mala con … (ida y vuelta 1794 / 2375 / 3572 ms, 1–2 s sin recibir)».
2. Cada caída coincide con una transferencia GRANDE en uno de los dos, NO por ese enlace:
   - Vivo 06:44:03–06:45:19 baja la APK 3278 (UPDATER) → lan b→i 06:44:15, i→m 06:44:45 (2375 ms), m→i 06:45:30 (al acabar).
   - S24 06:49:5x–06:51:07 manda 2 archivos de 26 MB a la tablet (…ab2f) por Wi-Fi local a 1,7 MB/s → en el Vivo lan b→m 06:50:09
     (3572 ms) y un texto suyo por Wi-Fi tardó 8,3 s con 5 reintentos; en el S24 lan=m hasta 06:51:52 (vuelve con rtt 145 ms).
3. «sin recibir» nunca pasó de 2 s: el enlace estaba vivo; lo que subió fue la cola.

## Causa
- El filtro de carga de 2975 / hallazgo 2 (`lan.js` `_carga()` ~211 → `senal()`) solo quita la ida y vuelta si hay transferencia por
  ESE enlace (`hasActiveTransferOn('lan:'+nx)`). No ve: (a) carga por OTRO enlace del mismo teléfono (archivo a la tablet), (b) otra
  carga del teléfono (descarga de la APK, relés), (c) carga del OTRO teléfono (su cola retrasa el latido de vuelta).
- Con eso calidad da lan=MALO (`core/ruta/calidad.js:11` rttMalo 1500 ms), lan.js degrada y `calidad.cambiar` manda texto→BT, gen y ARCHIVOS→net
  (CAMB tipo=file cam=NET 06:45:30 en el Vivo). Internet sale por la MISMA Wi-Fi congestionada y a buzón: para archivos es peor.
- Mover el TEXTO a BT sí tiene causa medida (8,3 s por Wi-Fi vs 0,3 s por BT); lo mal es el nombre («señal mala»), mover archivos y
  que el autodiag lo cuente como síntoma.

## Arreglo (zona: lan.js / calidad_live.js / route; sin APK nativa)
1. Separar CONGESTIÓN de SEÑAL con hechos: rtt alto con «sin recibir» < 3 s y MI Wi-Fi no DÉBIL (≥ −72 dBm, la misma escala que `diag_state.js:208` `pw.sig`) = «cargado», no
   «malo». Cada teléfono juzga con su propia señal y se combina «el peor de los dos» como hoy: si el otro tiene mala señal, él dirá m.
2. Con «cargado»: texto corto → BT si está listo (causa=carga); archivos y lo largo SIGUEN por lan (regla keepTooBig de 2975); nada a net
   por esto. Registro: «Wi-Fi local cargado con … (ida y vuelta N ms, señal −56 dBm): lo corto por BT», no «Señal Wi-Fi mala».
3. autodiag: cambio con causa=carga no es síntoma (como «mi red»).
4. `_carga()`: contar también cualquier transferencia por lan:/wd: de este teléfono (no solo la de ese contacto).
Prueba (`tests/sim/lanload.js`): (1) archivo a C por lan; latido con B 3500 ms, 1 s sin recibir, señal −56 → sin «Señal Wi-Fi mala», un
texto a B por BT con causa=carga y un archivo a B sigue por lan; (2) contraprueba: misma ida y vuelta con señal −82 dBm → malo y degrada
como hoy; (3) sin carga ni rtt alto → igual que hoy.

## Vecinos (chicos)
- P7b `ble_sync.js:154/335`: con la tablet (3266) «el chat difiere (131 vs 132) … le reenvío 0, me faltan 0» cada ~21 s sin cerrar.
  «me faltan 0» esconde lo ya pedido (`_syncWantFps`): registrar «me faltan N (ya pedidos M, el más viejo de hace X)»; la causa pide el
  diagnóstico de la tablet con 3278.
- P7c `net_relays.js:359`: «el envío salió hace NaN s» cuando el motivo es «deslizar abajo» (sin hora de envío) → omitir esa parte.
- P7d Al volver el lan (calidad m→b 06:51:52) lan.js sigue degradado hasta su tick (06:51:55): el archivo pasa WL→NET con causa=«caida»
  falsa. Que lan.js tome el cambio de calidad en el mismo momento (una medida, un reloj).
- P7e El aviso de calidad llega por 2–3 caminos y cada copia repite «lan MALO: cambio a net»: descartar el repetido por su número.
