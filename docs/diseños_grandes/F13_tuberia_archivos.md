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
