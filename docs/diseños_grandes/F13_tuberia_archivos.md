# F13 (L3) — archivo grande en tubería + foto mediana por L2CAP binario (diseño corto, B21 16-12)

**Causa raíz.** (a) F3.2: big_file.js prepara/cifra todo (`prepare`, :171 `bytes:0`) y luego `send` vuelve a poner `bytes:0` (:246, :306): dos pasadas, dos barras, y el emisor no empieza a enviar hasta terminar de cifrar (~5 MB/s). (b) F3.3: la foto mediana (300 KB) viaja por GATT de texto (base64 360 letras, ventana 12): ~24 s; con MTU 23 se difiere 5 min (~0,5 KB/s). El receptor L2CAP binario ya existe (PayloadNet.kt `serve`, reanudación M10d) y BigFile.kt cifra por trozos de 512 KB (AES-GCM) y envía por socket/BluetoothSocket (`send`, :157).

**Competencia/estándares.** Signal (attachments: cifrado en streaming AES-CBC+HMAC por trozos, subida mientras se cifra), WhatsApp/Telegram (barra única subida+cifrado), SFrame/Noise (AEAD por trozo con nonce por contador). Cifrado ya es AES-GCM por trozo: no se cambia el formato (cero riesgo cripto nuevo).

**Cambio.**
1. Tubería: `BigFile.send` consume trozos cifrados conforme `append` los produce (cola acotada 2–4 trozos); una sola barra con total = tamaño del archivo; estado `preparing` y `sending` comparten `bytes` monótono (nunca vuelve a 0; el reinicio por `waitwifi`/reanudación parte del offset confirmado `from`). big_file.js: quitar los `bytes:0` de :246/:306.
2. Foto mediana (≤ ~1 MB, sin anuncio de camino rápido): ble_messages.js `sendFile` intenta primero L2CAP binario con el mismo sobre sellado (PluginFiles.l2PayloadHost/PayloadNet); si el par no tiene L2CAP o falla en 5 s, cae a GATT actual sin perder nada (todos los caminos siguen; cambio de camino con causa medida: el fallo). Sin tocar MTU-difiere: solo se evita cuando L2CAP sirve.
3. Sin cambio de formato de sobre ni de claves.

**Amenazas.** Un nonce por trozo no se repite (contador existente). Tubería: truncamiento/reordenamiento → ya cubierto por AEAD con índice de trozo (verificar en roja). Fallback: no degrada a texto plano (mismo sello). L2CAP sin autenticar del par: se usa la identidad ya validada del contacto (como PayloadNet hoy); sin cambio de superficie.

**Casos límite (FOCO 10).** App muerta a mitad: reanuda en offset confirmado, sin duplicar msgId. BT apagado: cola, sin pérdida. Dos caminos a la vez (L2CAP y GATT): un solo msgId, el receptor ignora el segundo trozo ya visto. Sin red: no aplica. Cola acumulada: la tubería no retiene más de 4 trozos en RAM.

**Pruebas rojas.** (R1) progreso nunca decrece de preparing a sending (big_file.js, JS). (R2) JVM real tests/kotlin: send consume trozos mientras append sigue; el AEAD detecta trozo reordenado/truncado. (R3) foto 300 KB: elige L2CAP si disponible; fallback a GATT si falla a los 5 s; un solo msgId. (R4) reanudación a mitad conserva monotonía.

**Archivos:** BigFile.kt, big_file.js, ble_messages.js, (PayloadNet.kt solo lectura). ETA (F3.5) y splash quedan fuera (dueño/texto).


## Corrección a CAMBIOS 04:50 (B21)
1. **F3.3 medido:** fuente «300 KB ≈ 24 s» = privado auditorias/3464_funcional.md:29 (diag 3464; l2_fast.js:6 estima ~18 s por L2CAP, 17 KB/s). GATT: ble_ack_shared.js:16 FILE_CHUNK_SIZE=360, :20 FILE_WINDOW_SIZE=12; difiere 5 min con MTU 23: ble_ack_shared.js:103-104 (BLE_TINY_MTU_DEFER_CHARS=300000, MTU_DEFER_MAX_WAIT_MS=300000) y chat_stream.js:156-170. OutboxBle.kt NO interviene (no se toca). **Hallazgo:** el envío L2CAP binario de fotos YA existe (l2_fast.js eligible() L2P_MIN_CHARS=60000, L2P_MIN_CHARS_MTU23=8000; ble_ack_files.js:168-180 `_sendFileL2OrJS`; PluginFiles.kt l2Adapter/l2InfoImpl). Por eso la parte (2) del diseño se reduce a: medir por qué una foto de 300 KB sigue por GATT (¿kx `l2=1` ausente, `l2Peers` vacío, o umbral?) y corregir esa causa; no se escribe un segundo camino. Candidato a causa raíz a medir en roja: el umbral/elegibilidad con MTU 23 y el difiere de 5 min corren ANTES de intentar L2CAP.
2. **Competencia (INVESTIGACION.md, fila nueva):** Signal adjuntos (cifrado en streaming + subida por trozos, una barra), Briar (sync por transporte, adjuntos solo cortos por BT), Bridgefy (solo texto/imagen pequeña por BLE mesh; sin tubería de archivos grandes), Telegram (cifra y sube por partes, barra única).
3. **L2CAP sin esperar 5 s:** se consulta l2Info (API≥29 vía l2Adapter, `l2Ok`) y `l2Peers.has(nx)` ANTES de intentar; sin ellos → GATT al instante. Roja R5.
4. **Dos caminos a la vez:** el receptor numera por OFFSET en bytes del .enc (BigNet from) y el id del archivo es el mismo; cada camino manda desde el offset confirmado y el receptor trunca a `from` (setLength) al reabrir: no hay registro n mandado dos veces. Roja R6: L2CAP cae a mitad → GATT/otro sigue desde el offset confirmado y el archivo resultante es idéntico (SHA del .enc).
5. **Reanudar:** BigNet.send salta `from` bytes del .enc ya cifrado en disco (FileInputStream.skip): nunca re-cifra el registro n. Roja R7 (JVM: reanudar a mitad de registro entrega bytes idénticos y no invoca cifrado).
6. **Rojas de casos límite:** app muerta a mitad (reanuda por `.part.ok`, sin msgId duplicado), BT apagado a mitad (cola intacta), cola en RAM ≤ 4 × 512 KB (tubería), MTU 23 con L2CAP elegible (no difiere). AEAD truncado/reorden = BigFileTest existente.
7. **Disco:** el .part/.enc es siempre cifrado (AES-GCM 512 KB, AAD id|n|último); el claro solo existe al abrir (PluginFiles.kt:550, cacheDir/nexo_open, borrado a 24 h). La tubería no añade ningún claro a disco; abort/app muerta dejan solo .part cifrado (barrido 24 h). Roja: escaneo del directorio tras abort sin bytes en claro.
