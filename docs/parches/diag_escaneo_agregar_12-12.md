# Diagnóstico: tras borrarse, en «Agregar» no se ven (y queda «medio-contacto») — 12-12 (revisora)

Falla real del dueño (APK 3318, 00:05): tablet nx1e29ab2f ↔ S24 nx1n36c283 se borran los dos; en «Agregar» no aparecen; luego
«[ADD] Nombre de nx1e29ab2f» por el grupo «3» y el contacto no sale ni en Agregar ni en Contactos.

## Causa raíz (medida en el código, base origin/urg-borrado)
1. **Un mensaje de GRUPO recrea al borrado como contacto** — `src/main_chats.js:227-228`:
   `if (msg.senderNexoId) vaultGetOrCreateContact(msg.senderNexoId, msg.senderName || 'NEXO')` corre también con `msg.groupId`
   (el grupo ya se resolvió en :186-195). El ex-contacto sigue en el grupo «3» → su primer mensaje de grupo crea en la libreta
   un registro con nombre genérico ('NEXO'/ID). Desde ahí `_isBLEContact(nx)` = true:
   - `onDeviceFound` (ble_conn_scan.js:79) lo trata como contacto y **nunca** lo mete en `foundDevices` → no sale en Agregar;
   - `renderNewDeviceBar` (ble_ui.js:864) lo filtra por `inBook`; `_noteKxPeer`/`_listKnownNearby`/`_anonIsContact` igual;
   - el kx siguiente le pone nombre (`_notePeerName`, ble_send.js:26 → el «[ADD] Nombre de…» del registro).
   Es el punto (2) abierto del TRASPASO y explica también el «no se ven» aunque el arreglo `_knownHere` esté puesto.
2. **Segundo hueco del mismo tipo** — `src/ui/ble_receive.js:501-503`: los paquetes de control (`chat_meta`, `chat_chunk`,
   `file_meta`, `file_chunk`… = textos largos y archivos, también de grupo) de un NO contacto con `senderName` saltan la bandeja
   de Solicitudes (:493 exige `!isControl`) y llaman `_addBLEContact` → contacto completo sin aceptar (rompe la decisión 7A).
3. **Borrar no limpia el estado por dirección** — `removeContact` (ble_contacts.js:163) deja `_macToNexoId`/`_nexoIdToMac`
   apuntando al borrado. `_knownHere` (rev/ac3a74b) lo tapa en 2 consumidores; quedan ~59 lecturas de `_macToNexoId`.

## Arreglo de raíz propuesto (lo hace el ejecutor; prueba roja antes → verde)
- (1) main_chats.js: crear/actualizar el registro del remitente **solo si no es de grupo y ya es contacto** (los de grupo usan
  `groups.memberName`; los 1:1 de no contactos ya van a Solicitudes en ble_receive). Nunca crear contacto con nombre genérico.
- (2) ble_receive.js:501: `_addBLEContact` solo si `!isControl`; un control de un no contacto no agrega a nadie.
- (3) removeContact: borrar de `_macToNexoId`/`_nexoIdToMac` las entradas de ese nx (un solo punto) — `_knownHere` queda de red.
- Candado: prueba que recorra `src/` y falle si `_addBLEContact`/`vaultGetOrCreateContact` se llama fuera de los caminos de
  aceptar (near_req `_nearAddContact`, solicitudes aceptadas, unir reinstalado).
- Prueba sim: A y B contactos y en el grupo «3» → se borran los dos → B manda un mensaje al grupo → A abre Agregar: B debe salir
  con su nombre y A no debe tener a B en la libreta. Hoy: roja (B en la libreta con nombre genérico, fuera de Agregar).
- Limpieza para quien ya lo tiene: al arrancar, registro sin nombre real, sin clave aceptada y sin chat 1:1 creado por grupo → fuera
  (o marcar `fromGroup` al crearlo). Decidirlo con la prueba; no borrar chats con mensajes.

Tamaño: chico (3 sitios + 2 pruebas). Va DESPUÉS de publicar rev/ac3a74b, como «(2) medio-contacto» de la Cola.
