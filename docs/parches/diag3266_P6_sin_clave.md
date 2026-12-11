# Diag. 3266 (10-12 01:03 S24, pendiente_viejo a nx1k1431cb 674 min) — P6 · «Sin clave» reintentado a ciegas

Análisis de `session_011rdCWWQE7spuStumgGBDUB` (solo lectura; registro en el privado). Comprobar las líneas con grep antes de tocar.

## Hechos
1. Texto msg1796845749632wh3c4grl0 a Ivan Echeverria (nx1k1431cb, «build ?», agregado ~07-12) ⏳ 11 h. Él está EN LÍNEA por internet.
2. Al abrir: «nx1k1431cb sigue en el protocolo 1: le pido su paquete del 2» (01:02:25); en 1 min no llega el paquete.
3. «Sin clave pública de nx1k1431cb: el mensaje queda pendiente» a :30 :31 :37 :43 :56 01:03:09 :22 (cada 6–13 s); igual nx0682f0d0.
4. Las 3 piezas de 21 trozos a Jenny: «Rechazado por los relés: …web of trust» (offchain.pub) sin reserva → ya en P2 y (b)8/(b)9.

## Causa
- Lo que se ve es lo que se decidió (dueño 08-12, decisión A, `e2e_proto.js` E1_SEND_CUTOFF_MS): ya no se cifra con el protocolo 1;
  con quien no ha dado su paquete del 2 el mensaje queda ⏳ y su chat dice «usa una versión vieja» (`e2e_banner.js` chat_e2e_proto1_off).
  No se pierde nada. Hay dos explicaciones posibles y el diagnóstico no las separa: (a) su app es anterior a la 2712 (no tiene el 2);
  (b) su app es nueva pero dormida y el nativo no contesta el kx con rq. Para saberlo falta su build (sale «?») → ver arreglo 3.
- Lo que está MAL: NO_KEY entra en los reintentos con reloj de `_doSend` (`ble_ack.js` catch: `entry.retries < maxR` → setTimeout) y cada
  intento vuelve a `_ensurePeerKey`: kx con rq (tope 15 s, `_sendKx`) + 5 s esperando (:551). Se agotan los reintentos y la vuelta de
  reenvío (`_resendPendingMessages`) lo vuelve a tomar en cada flush. Reintentos sin la condición = la regla de P2 (esperar hechos).
  Coste: un kx a los relés cada 15 s por contacto en el 1 mientras la app está abierta (también gasta el tope del relé, (b)8).
- `pendiente_viejo` (`autodiag.js:282`) lo cuenta como fallo: «enlace internet» = alcanzable, pero sin clave no hay nada que mandar.

## Arreglo (zona: ble_ack.js / ble_messages.js / ble_keys.js / autodiag.js; sin APK nativa)
1. `_doSend` catch: si `err.code === 'NO_KEY'` y el contacto tiene `publicKey`, sin `pendingKey` y `proto !== 2` → igual que `_relayLimited`:
   sin reintento, `pending`, y apuntar `ble._e1Wait.add(nx)`.
2. `_resendPendingMessages(nx)`: si `_e1Wait.has(nx)` y `_target(null,nx)` sigue null → «espera su paquete del 2» y return (sin flush ni
   calendario). Despertar SOLO por el hecho: en `_markProto2` (ble_keys.js:434) `_e1Wait.delete(nx)` + `_resendPendingMessages(nx)` una vez.
   El pedido del paquete se queda en `_p2Upgrade` (1 cada 6 h y al aparecer), no en cada intento.
3. Diagnóstico: en «Contactos», «protocolo 1 (paquete pedido HH:MM, N veces, sin respuesta)»; `autoDiagScanPending` no cuenta lo de
   `_e1Wait` (o lo reporta como «espera_actualizar», una vez). Si el otro contesta el kx con su build, apuntarla (quita el «?»).
Prueba: tests/sim (modelo `auditcaminos.js`): contacto proto 1, cutoff adelantado (`NEXO_E1_SEND_CUTOFF`), 1 texto → 1 solo «Sin clave»
y 0 kx extra en 60 s; al llegar su b2 (`_notePeerBundle`) → sale una vez. Contraprueba: sin el arreglo, ≥ 4 «Sin clave» en 60 s.

## Hecho que faltaba (diag. 3283, 10-12 12:34 S24, mismo `pendiente_viejo` a nx1k1431cb, 1365 min)
- Sigue igual en la 3283: al abrir, 1 kx con rq a Ivan (build «?») sin respuesta; «Sin clave pública de nx1k1431cb» 7 veces en 40 s.
- **Separa (a) de (b):** Emmanuel …b0fe, **build 3213** (ya tiene el 2), también «sigue en el protocolo 1» y no contesta estando
  «en línea por internet». Así que (b) existe: app nueva DORMIDA. «En línea» lo da su nativo (NetBg contesta saludos), pero el
  nativo no contesta un kx con rq por internet (la tarjeta kx nativa, `PluginBackground.kt` setKxCard, es solo Bluetooth y sin rq).
  Su app lo contesta cuando se abre. Ivan puede ser (a) o (b); da igual para el arreglo.
- **Vecino:** a Ivan nunca se le hace el «toque» (ni una línea `[WAKE]` suya): NO_KEY no da de alta `_noteWakePending`.
- **4 (se añade al arreglo):** al apuntar un contacto en `_e1Wait`, `_noteWakePending(nx)` UNA vez (su pendiente es un texto que va a
  leer, así que `_wakeStuckPending` lo toca): su app despierta, contesta el rq y sale el mensaje por el punto 2. Prueba: contacto
  en `_e1Wait` con texto propio → 1 toque; con solo un sobre silencioso → 0.

## P6b — diag. 3299 (11-12 04:40 S24, `pendiente_viejo` a nx1103a362 Dhair, 91 min, «enlace internet»)
- **Hechos:** textos a Dhair (…a362) y As di Maja (…dbfe, build 3226, visto 06-12) desde 03:09–03:10 ⏳; los dos «en línea (datos)»
  solo por su nativo (04:40 am, app dormida). «Sin clave pública» + kx a los relés: a362 a :57 :02 :07 :26, dbfe :02 :07 :13 :19 :25 :30
  (cada 5–20 s). Hay `[WAKE]` a los dos (el punto 4 sí corre) pero ninguno contesta.
- **Causa:** mismo hecho que (b) (app dormida, el nativo no contesta un kx con rq por internet), pero el error sale por la rama
  GENÉRICA de `_ensurePeerKey` (`ble_ack.js`, «Sin clave de cifrado del contacto»), no la de `_e1Wait` → el contacto está en el
  protocolo 2 sin sesión ni paquete (`ratchetCanEncrypt` false) o sin clave. El arreglo 1–2 solo cubre `proto !== 2`: aquí sigue
  el reintento a ciegas y `pendiente_viejo` lo cuenta como fallo de camino (`autodiag.js` solo excluye `_e1Wait`).
- **Arreglo (misma zona):** generalizar `_e1Wait` a «espera su clave» para TODO `NO_KEY` sin `pendingKey` (proto 1 o 2): sin reintento
  con reloj, el pedido de clave 1 vez al apuntarlo y otra al «aparecer» (presencia nueva / enlace listo), y despertar solo por el
  hecho (llega su kx/paquete: `_notePeerBundle`, `_markProto2` o clave nueva aceptada) → `_resendPendingMessages(nx)` una vez.
  `autodiag.js:289` excluye el conjunto general. Prueba: contacto proto 2 sin sesión ni paquete, 1 texto → 1 «Sin clave» y ≤ 1 kx en
  60 s; llega su b2 → sale una vez. Contraprueba: sin el arreglo, ≥ 4 «Sin clave» en 60 s; proto 1 (P6) sigue igual.
- **Hueco del diagnóstico (mismo paquete):** «Contactos» corta en 30 (`diag_state.js` `.slice(0, 30)`) y había 33: el contacto del
  síntoma no salió. Ordenar primero el del síntoma y los que tienen pendientes (o resumir el resto en una línea), y añadir por
  contacto el estado de clave: «clave p2 (sesión/paquete/ninguno) · p1 · sin clave · kx pedido HH:MM ×N».
- **A verificar (vecino):** `[JUMP] Buscando camino hacia nx09acdb61` (contacto borrado el 05-12): si es un sobre ajeno de puente, bien;
  si es uno propio, lo pendiente de un contacto borrado debería irse con él.
