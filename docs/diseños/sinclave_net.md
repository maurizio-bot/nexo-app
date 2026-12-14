# «Sin clave pública» con el contacto EN LÍNEA por internet — diseño A, 14-12

**Caso real** (diag. nx1n36c283, build 3363 04:15 UTC): …a362 se ve en línea por NET y sus pendientes fallan horas con «[E2E] Sin clave
pública de …a362: el mensaje queda pendiente» (igual …5928, …5117, …f0d0). Rama P6c de `_ensurePeerKey` (src/ui/ble_ack.js:~585):
contacto `proto 2` sin paquete usable (`ratchetCanEncrypt` false).

**Causa raíz (código, leída línea a línea):**
1. Nuestro kx con `rq` SÍ sale por NET (`_sendKx` → `_sendMessageNative` → `net.send`, ble_send.js:189). Del otro lado, con su app dormida,
   lo recibe la parte nativa `NetBg.onEvent` (NetBg.kt:777–840): el kx solo va a `keepForApp` (l. 816/844); nadie lo contesta ni despierta su
   app. Los saludos sí los contesta el nativo (`publishHelloReply`, l. 808) y `_deliver` cuenta esas respuestas `r` como señal de vida
   (net_link.js:516): por eso «en línea» y sin clave a la vez.
2. Sin toque: `_wake` solo sale con un mensaje nuevo (`nid`, net_link.js:761); la rama P6c no llama a `_noteWakePending` (la rama P6 sí,
   `_e1Note`, ble_keys.js:514).
3. Sin segundo intento por hechos de internet: `_netUp` (ble_links.js:203) solo corre al pasar de fuera a en línea (con las respuestas del
   nativo nunca sale de «en línea»); el saludo de su APP (`o.h && !o.r`, net_link.js:526) solo llama a `calContactoApp`: ni borra `_kxWait`,
   ni pide clave, ni `_p2Upgrade`. `_p2Upgrade` (1 cada 6 h, solo proto 1) se queda igual en NetBg.
   Una vía al estado «proto 2 sin paquete»: `ratchetInit` borra paquetes guardados sin certificado (e2e_ratchet.js:310) esperando «el
   próximo intercambio de claves», que por NET nunca llega (por confirmar con el registro).

**Qué hacen otros:** Signal (X3DH / PQXDH): el paquete de claves del destinatario (firmado) lo sirve el SERVIDOR aunque el teléfono esté
apagado: el emisor nunca espera a que el otro esté despierto; y el teléfono se despierta con un toque (FCM/APNs) para lo que sí necesita
la app. Matrix/Olm: claves de un solo uso publicadas de antemano en el servidor. Briar/Session (P2P): el paquete va en el saludo o en un
buzón. Aquí no hay servidor: lo hace el nativo, que ya está despierto y ya contesta saludos.

**Solución (las tres; no se cierra ningún camino):**
1. **El nativo contesta el pedido de clave:** la app deja a NetBg (por `netBgConfig`, al cambiar) su `b2` FIRMADO (el paquete con su
   certificado, no un kx entero: el kx lleva `ts` ±10 min y el nativo no tiene la llave de identidad). Al llegar un kx con `rq` de un
   contacto conocido, NetBg publica `{kxb:1, b2}` cifrado de pareja a ESE contacto (freno: 1 cada 2 min por contacto). El receptor acepta
   ese `b2` solo si su certificado valida con la clave de identidad YA aceptada (nunca propone cambio de clave, nunca TOFU por aquí).
2. **Toque en P6c:** la rama NO_KEY sin `e1` llama a `_noteWakePending(wnx)` (como P6): su app despierta, vacía lo guardado y contesta.
3. **Su app aparece = hecho:** en `_deliver`, saludo de su APP (`o.h && !o.r`) con `_kxWait` o `_e1Wait` vivo → se borra la espera y se
   pide la clave una vez (`_sendKx(netId, true, true)`; con proto 1, `_p2Upgrade` sin el tope de 6 h para este hecho, 1 por aparición).
4. **Medida:** en el diagnóstico, por contacto: «pedí clave por NET / contestó nativo / contestó app / toque» con tiempos.

**Rojas primero** (base `tests/sim/p6csinclave.js` + presencia NET de `tests/sim/bgcupo.js`): (a) B con app dormida que solo contesta
saludos `r`, A con pendiente a B `proto 2` sin paquete → hoy ni `b2` ni toque en 10 min; tras el arreglo, `b2` del nativo y el mensaje sale
en < 30 s. (b) B manda su saludo de app durante el `_kxWait` de A → hoy A no repide; tras el arreglo, kx y reenvío. (c) `b2` con
certificado de OTRA identidad → se ignora y no hay propuesta de cambio de clave. (d) 20 kx `rq` seguidos → 1 respuesta del nativo por 2 min.
**Archivos:** `plugins/nexo-ble/.../NetBg.kt` (+ su prueba Kotlin), `src/net/net_link.js`, `src/ui/ble_ack.js`, `src/ui/ble_keys.js`.
Es de cifrado/claves → revisora → validador; sin código hasta CONFIRMADO.
