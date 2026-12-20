# L6 — estados de entrega / chat UI (F16, F30, F31) · diseño corto (A23, 16-12)
Sin CONF (UI sin caminos ni cripto). Cada punto: causa raíz → cambio → rojas.

## F16 · «llegó a N de M» en grupos (decidido por el dueño 15-12)
Causa: `groups.st[msgId].m` (groups.js:83) ya guarda el estado por miembro, pero solo se reduce a una palomita (groups.js:332-342) y la UI nunca lo muestra; tocar la palomita no hace nada.
Cambio: (1) `groups.js` exporta `memberStatus(msgId)` → `{total, entregado, leido, lista:[{nx, estado}]}` leyendo `st` (sin tocar la regla de la burbuja). (2) Toque en `.msg-status` de un mensaje PROPIO de grupo (chat_actions.js) abre hoja pequeña: «Llegó a N de M» + lista nombre → ✓/✓✓/leído/pendiente (nombres desde contactos; sin nombre «Alguien»). 1-a-1 no cambia. (3) Claves i18n nuevas en 18 idiomas (van a los `_b`, tope 1000).
Casos límite: mensaje sin `st` (app reiniciada o ya podado) → «Llegó a todos/No hay detalle»; miembro que salió → fuera de M; fallo → «No se envió a: …».
Rojas: `l6grupolista.js` (N de M con 1 leído, 1 entregado, 1 pendiente; sin `st`; miembro salido).

## F30 · salto a mensaje viejo por tandas (P-32b)
Causa: `_loadOlderUntil` (render.js:153) llama una sola vez a `_loadOlderMessages(count)` con todos los mensajes hasta el objetivo y pinta síncrono (hidratar adjuntos + bucle) → congela la pantalla en chats largos.
Cambio: cargar en tandas de `HISTORY_PAGE` (60) cediendo el hilo (`setTimeout 0`) entre tandas; compensación de scroll y `_loadingOlder` se mantienen por tanda; `chatLayoutNow()` una vez al final; si el chat se cierra a medias, se aborta. Aviso de P-32a: si el id no existe en `_olderMessages` (render.js:156 hoy `return false` mudo) → toast «Ese mensaje ya no está en este chat».
Rojas: `l6saltotandas.js` (400 mensajes viejos: ninguna tanda > 60 en un tick; el objetivo queda en el DOM; id inexistente → aviso, sin romper el scroll).

## F31 · leves P-32
- **c) `failed` terminal:** `_canUpgradeStatus` (chat_format.js:18) devuelve `toStatus==='failed'` si `from==='failed'`; igual groups.js:320 (quitar la salida de failed) y chat_layout.js:19/80. «Intentar ya» crea intento nuevo, no reabre el viejo (conducta F10/F29: verificar que el reintento no pasa por `failed→sent`). Cambia `tests/sim/estadofallido.js` con `Prueba-cambiada:`; `fallidoenviado.js` (✓ a los 12 s) revisar.
- **d) vídeo perezoso:** si `vaultLoadFile` falla (render.js:487/:491) hoy solo console.warn → mostrar «Vídeo no disponible» (texto ya aprobado por el dueño) con toque para reintentar.
- **e) base64:** validar (charset, longitud múltiplo, tope) antes de `_pendingAttachments[ref] = payload` y en `vaultSaveFile`; inválido → no guarda, aviso, sin crash.
- **g) coach mark del menú por foto:** primera vez, una sola, tooltip «Mantén pulsada la foto para ver opciones» (guia_chat.js, se marca visto).
Rojas: una por punto en `l6leves.js`.
Orden de trabajo: F31c → F30 → F31d/e/g → F16 (la más grande). Un cambio, una zona, un CI para L6.
