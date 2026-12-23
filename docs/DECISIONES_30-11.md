# Decisiones del dueño 29/30-11 noche (plática en Opus) — MANDAN sobre `PLAN_BLUETOOTH_28-11.md` y `CONTRATO_CAMINOS_28-11.md` donde choquen

> **Estado del documento (04-12):** VIGENTE (§3–§7) · tipo: decisiones del dueño sobre caminos · prioridad 🔴 · hub del área: `docs/CAMINOS.md` · índice: `docs/INDICE.md`

## 1. Plan de la noche 29/30-11 — CUMPLIDO (texto en `docs/historial/DECISIONES_30-11_cumplido.md`)
## 2. Pruebas — integrado en `docs/ESTANDAR.md` §5.2 (texto original en `docs/historial/DECISIONES_30-11_cumplido.md`)

## 3. Escaneo Bluetooth (reemplaza la tabla de §5.4 del plan)
1. ~~Al abrir la app / llegar a los chats: **nada**~~ → **Dueño 01-12: al abrir / volver a la app, UNA mirada** (escaneo filtrado
   corto, máx. 1 cada 3 min) que ve quién está cerca **sin conectar**. PORQUÉ: «Nexbeat debe tener contexto para tomar decisiones»
   (llamar a alguien al lado sin internet, rutas Jump, cambio de caminos); lo que gastaba era escanear cada 15 s sin parar, no mirar
   una vez al abrir. Conectar sigue siendo solo cuando hace falta (llamar, mandar, abrir su chat).
2. «Buscar» / «Agregar»: escaneo.
3. **Primer mensaje de una plática** (≥ 15 min sin hablar con ese contacto, o tras un cambio de red): se manda por internet Y se
   escanea A LA VEZ, para saber si está cerca. Textos y acuses pueden salir por los dos (el receptor descarta repetidos por id:
   VERIFICARLO); archivos por UN camino.
4. Después solo se escanea si **falla internet** = sin red, o sin ✓✓ **del otro teléfono** (el ✓ del relé NO cuenta). Si el otro no
   está en línea, es falla al momento; si está en línea, se espera lo normal del ✓✓ y si no llega, falla.
5. Calendario mientras dure la falla: cada 30 s los primeros 5 min; luego separaciones de 1, 2, 3… hasta 10 min; luego PARA.
   Para antes si se entrega por cualquier camino. Se reinicia con: mensaje nuevo a ese contacto, abrir su chat, falla de un envío a
   ÉL, cambio de red (máx. 1 reinicio cada 5 min por este motivo). Sin escanear: si él se conecta a mí, por ese enlace salen mis
   pendientes; si aparece en cualquier escaneo, se le conecta y se entrega.
   **Historia:** 04-12 («esperas eternas»): en vez de parar, una vuelta cada 5 min sin tope mientras hubiera algo sin ✓✓.
   **DECISIÓN DEL DUEÑO 06-12: la búsqueda CALMADA PARA a los 30 min** (calendario de la app `scan_cal.js`: 30 s × 5 min, luego
   +1…+6 min, la última a los 25,5 min; bandeja nativa `OutboxDial.CALM_MAX_MS`). Lo demás igual: se vuelve a buscar con una ocasión
   nueva (abrir/volver a la app —también la bandeja nativa empieza racha nueva al volver a ocultarse—, abrir su chat, enviar, cambio
   de red, Bluetooth encendido, alguien nuevo en la lista seek del nativo); con prisa (nada aceptado por un relé) la bandeja nativa
   sigue sin tope. Costo aceptado: si el otro vuelve anunciándose sin que haya ocasión nueva, no se le ve hasta la siguiente
   ocasión (o hasta que él conecte). Pruebas: `scancal` C1, `esperas` E1 (contraprueba `--antes --var para`), `SinAppDialTest`.
   **DECISIÓN DEL DUEÑO 21-12 (vía coordinación, F-BTSINRED): SIN INTERNET se busca por Bluetooth a los contactos aunque no haya nada
   pendiente, y no se para a los 30 min** (cambia, solo sin internet, los puntos 4–6). Parte a (app a la vista, 22-12): UNA entrada
   común del calendario (`scan_cal.js` SCAN_CAL_NONET, no una por contacto): 30 s × 10 y luego una vuelta cada 5 min mientras siga
   sin internet y haya algún contacto sin enlace; se quita al volver internet; una red que parpadea no reinicia la ráfaga (5 min).
   Gasto: 21 vueltas la 1.ª hora y 12/h después (antes, sin pendientes: 0). Con internet, igual que antes. Prueba: `btsinred`.
   Parte b (23-12): el Wi-Fi conectado sin salida cuenta como sin red: relés configurados y ninguno abierto durante 12 s a la vista (60 s
   con Tor siempre); los relés se siguen reintentando a su ritmo. Prueba: `wifisinsalida`.
   Parte c (23-12): igual con la app oculta o cerrada: la app da al teléfono sus contactos (`near`, en disco, sin caducar) y él los busca
   mientras no haya internet (`OutboxDial.cercaGapMs`: 30 s × 10, luego cada 5 min; en reposo profundo Android lo espacia a ~9 min);
   conecta como «cerca» y el enlace se queda. Gasto: 20–21 escaneos la 1.ª hora, 12/h después, ~5,5 s despierto cada uno. Prueba: `sinredoculta`.
6. Fuera de eso, nada (ni «re-búsqueda + presencia» cada 15 s: el diagnóstico del S23 30-11 la muestra con la lista VACÍA `[]`,
   también con la app oculta: 83 escaneos en ~1 h).
PORQUÉ: el Bluetooth es el camino de respaldo y el de cercanía; recibir no necesita escanear (anuncio + servidor GATT). Parar a la
hora no pierde nada: el mensaje está en el relé. El paso 3 ya hecho (congelado 10/20/40/60) se ajusta a este calendario, y la lista
de «deseos» (`setLinkWants`) debe salir de estas reglas (pendientes sin ✓✓ + sondeo del primer mensaje): revisarlo al verificar el paso 3.

## 4. Caminos (reemplaza la 3079 para textos y la regla 4 del 23-10 para lo cercano)
1. Los dos en la MISMA Wi-Fi: Wi-Fi local (prioridad; margen 2–5 s sin brincar, como el 12-11).
2. Cerca: **texto por Bluetooth** (enlace verificado LISTO; dueño: «desde ya»); fotos/audios medianos por L2CAP; vídeos y archivos
   grandes por Wi-Fi Direct; el corte por VELOCIDAD MEDIDA, no por tamaño fijo. Si falla (sin ✓✓) → internet (pieza `6dc5c341`,
   rama `ccr-cca1a24c-2c3nqi`: revisarla y meterla).
3. Lejos: internet.
PORQUÉ: «Wi-Fi primero» = gratis para los DOS. Si solo uno tiene Wi-Fi, internet le cobra datos al otro: cerca conviene lo directo.
Ojo Wi-Fi Direct: en muchos teléfonos tumba la Wi-Fi normal mientras dura; grupo preparado y reutilizado; no funciona con la app oculta.

## 5. Plan de producto del dueño «Proof of Reliability» (pasado en la plática; se adopta con ajustes)
Base ligera con lo que ya existe; etapas 1–4 juntas guiadas por la lista P0; tortura con los teléfonos reales; EDC = prueba de
densidad, no lanzamiento. PENDIENTE del dueño: qué se congela (foto de grupo grande, donaciones, videollamadas). Nombre: **Nexbeat**
(confirmado por el dueño 30-11). Guardar el plan en `nexo-private/negocio/` cuando lo confirme.

## 6. Diagnósticos 29-11 noche (S23 nx1e50c95d, S24 nx1n36c283, build 3185)
1. **Vídeo de TikTok que salió DOS veces (S23 → S24), causa CONFIRMADA en el código:** el HD (`msg…qmdvt_hd`, 2750 KB) fue por el
   buzón de archivos. El receptor solo aplica la mejora a HD en `nexo:ble:fileComplete` (`main_chats.js:306`); el buzón entrega el
   archivo como mensaje de chat normal (`ble_blobs.js` `_blobComplete` → `_handlePayload`), que no mira `meta.hdFor` → burbuja nueva.
   Arreglo: en `_blobComplete`, si `meta.hdFor`, llamar a la mejora (`_applyHdUpgrade`) en vez de crear mensaje (y confirmar). Prueba:
   un escenario de vídeo con HD por el buzón → una sola burbuja. **Dueño 30-11:** la 1.ª burbuja (previa) se ve mal y la 2.ª (HD)
   bien y a pantalla completa → confirma que la 2.ª es el HD sin juntar; la que debe quedar es la HD, en el lugar de la previa.
2. Foto de 291 KB tardó 59 s (4,9 KB/s): salió detrás del HD con el cupo de relés «uno cada 2 s». Lo chico debe adelantar a lo grande.
3. relay.damus.io: castigos repetidos (S24: 23/359 OK, 50 castigos en 24 h) y «files on nostr is dumb»: lo pesado a damus debe
   apagarse para siempre, no 10 min. offchain.pub «not in web of trust» ×3: pasarlo a solo escucha fijo.
4. nostr.oxtr.dev (nativo S24): abre y cierra cada 5 min durante horas (intento 72): espaciar más tras muchos fallos.
5. Zombi del vivo Y en el S24: «Enlace recuperado … medio muerto, lo rehago» = M8, lo quitan los pasos 2/3/5.
6. Red de seguridad de Bluetooth armada en un texto por internet (`22grnwsj`): el aviso «sin confirmar por Bluetooth» es falso; el
   repetido lo frenó «ya está guardado». Bajo.
7. Al volver a la app (S24) marca a todos «fuera de internet» y 1 s después «en línea»: parpadeo cosmético.
Apuntar en `nexo-private/diagnosticos/diagnosticos.json` (no se clonó en esta plática).

## 7. Cambio entre caminos por calidad medida (dueño 30-11, tras «tocar Llamar sin enlace no hace nada»)
Regla: ante una falla, primero la solución robusta; el parche del síntoma solo al final (CLAUDE.md).
Propuesta del dueño: medir la calidad de cada conexión en tiempo real y actuar por rangos:
1. **Bueno**: todo sigue igual.
2. **Intermedio**: avisar al otro teléfono (por el enlace que aún funciona) y, entre los dos, preparar la mejor alternativa disponible
   (Wi-Fi local, internet, Wi-Fi Direct, otro Bluetooth, puente). Si no hay ninguna: avisar a los dos de la mala conexión.
3. **Malo**: cambiar al camino ya preparado («preparar antes de soltar»), sin corte.
Pendiente de diseño (Claude): qué se mide (RSSI suavizado + ida y vuelta del `lp` + confirmaciones perdidas + velocidad real), umbrales
con margen para no brincar, y el coste de preparar (escaneo, Wi-Fi Direct tumba el Wi-Fi normal). El parche «Conectando…» de la
llamada queda guardado como último recurso (cuando ningún aviso previo fue posible: caída brusca sin internet).

**Orden del dueño (30-11, tarde):** 1) terminar los arreglos pendientes de cada camino (Bluetooth —escalón 3—, Wi-Fi Direct, internet);
2) el cambio entre caminos (switcheo) con los rangos de arriba; 3) con eso listo, la llamada que cambia de camino sin cortarse. PORQUÉ:
cada paso se apoya en el anterior; la llamada viva es el último uso del switcheo, no un arreglo suelto.
