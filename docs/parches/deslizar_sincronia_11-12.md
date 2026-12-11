# «Deslizar para actualizar» en el chat 1 a 1: qué hace hoy y qué le falta para dejar los dos chats IGUALES

> Revisora, 11-12-2026 · encargo del dueño · revisado sobre NEXOCHAT 47ff925 (`src/ui/chat_nav.js` `_chatPullRefresh`/`_syncWith`,
> `src/ui/ble_sync.js` S1–S3). Solo análisis y propuestas: **la sesión de trabajo decide qué se implementa y cuándo.**
> Grupos: después (dueño).

## Lo que pide el dueño (aceptación)
Al deslizar en un chat:
- los dos teléfonos se hablan, se cuentan los mensajes que tiene cada uno y se mandan lo que falta, hasta que **los dos chats se ven
  IDÉNTICOS**: texto, fotos, vídeos y archivos, cada uno en su posición original;
- sirve sobre todo cuando un relé se congeló y se perdieron mensajes;
- **excepción:** lo borrado no vuelve.

## Qué hace hoy (bien)
- Deslizar hacia arriba al final del chat (`_setupPullToClose` → `_chatPullRefresh`) hace tres cosas: reenvía lo mío pendiente, manda un
  «ss» de sincronía por el camino que llegue AHORA (`_syncDev`) y pide lo reciente a los relés (`net.resync`).
- La comparación (S1) va por meses → días → huellas de cada id, firmada. Cada lado **reenvía lo SUYO** que al otro le falta, y quien lo
  recibe lo coloca por la hora del id. Así cada mensaje queda en su posición original.
- Los adjuntos 1 a 1 se comparan (S2, x:2) y se reenvían por el envío normal de archivos, con el mismo id.
- Lo que borré cuenta como «lo tengo» (`vaultSyncTombs`), así que lo borrado no se me vuelve a pedir ni reaparece en mi lado.
- Ya hay pruebas: `chatpull.js`, `sincro*.js`, `desync.js`, `resyncrepetido.js`, `syncocupado.mjs`.

## Huecos que impiden «idénticos» (medidos en el código; ordenados por impacto)

| # | Hueco | Dónde | Efecto para el dueño |
|---|---|---|---|
| H1 | **Lo MÍO que yo perdí no vuelve.** Solo el autor reenvía (`x.m._own !== true → return`). Si el otro tiene un mensaje mío que en mi teléfono ya no está (reinstalación, borrado por error de guardado, tope), nadie me lo manda. La cabecera de `ble_sync.js` lo dice: «Fuera: lo mío que perdí yo en 1 a 1». | `ble_sync.js` `_syncApply` | El otro lo ve y yo no: chats distintos para siempre. |
| H2 | **Al deslizar no se salta la espera creciente del reenvío.** Lo que ya se reenvió espera 1, 2, 4… hasta 30 min (`_syncResent`, `SYNC_RESEND_*`). El deslizar no la reinicia. | `_syncApply` (filtro `recent`) | Justo en el caso del relé congelado: deslizo y no pasa nada hasta 30 min. |
| H3 | **Una vuelta no basta y deslizar no repite hasta quedar igual.** Cada vuelta manda como mucho 100 mensajes (`MAX_RESEND`) y 10 adjuntos (`ATT_RESEND_MAX`), y hay una sola repetición (`_syncLater`). | `ble_sync.js` | Con un hueco grande hay que deslizar varias veces sin saber cuántas. |
| H4 | **Sin camino «listo ahora» no se compara nada.** `_syncDev` da null si el Bluetooth no está listo y no hay Wi-Fi ni internet. Entonces solo se pide a los relés (`net.resync`), con su calma de 30 s / 60 s. No queda pendiente para cuando conecte. | `chat_nav.js` `_chatPullRefresh` | El deslizar «no hace nada» y no lo dice. |
| H5 | **No se ve el resultado.** Sale el aviso «Actualizando el chat…» y nada más: ni «chat igual ✓», ni «faltan N, llegando», ni «sin camino». | `_chatPullRefresh` | El dueño no puede saber si funcionó (su duda de hoy). |
| H6 | **Un «borrar para todos» que se perdió no se arregla.** Si yo borré para todos y al otro no le llegó la acción, en la comparación los dos «lo tienen» (yo por la lápida) y queda igual en números pero distinto en pantalla. Hay que ver si `vaultSyncTombs` distingue «borrado para mí» de «borrado para todos». | `syncItems` + lápidas | El otro sigue viendo lo que yo borré para todos. |
| H7 | **Adjunto mío sin el archivo** (`attMissing`) o de «ver una vez»: no se reenvía (bien en «ver una vez»). En `attMissing` el otro no sabe por qué no llega. | `_syncSendAtt` | Hueco sin explicación en el otro lado. |
| H8 | **Lo más viejo que el «suelo»** (lo que el tope de guardado ya sacó en uno de los dos) no se compara. | `floor` en S1 | Es correcto, pero hay que decirlo: «idénticos» solo desde el mensaje más viejo que guardan los dos. |

## Propuestas (la sesión de trabajo elige)

| P | Qué | Tamaño | Prioridad sugerida |
|---|---|---|---|
| **P0** | **Prueba de aceptación primero (roja antes):** `tests/sim/deslizarigual.js`. Dos teléfonos con un relé que congela; se pierden en cada sentido textos, una foto, un vídeo y un archivo; uno pierde además **un mensaje suyo** (H1) y otro **un borrar para todos** (H6). Un deslizar (o una serie automática) debe dejar los dos chats iguales en ids, orden y adjuntos, y lo borrado sin volver. Hoy saldría roja por H1, H2 y H6. | S | P0: sin esto no se sabe si funciona. |
| **P1** | **Deslizar = modo «hasta igual»:** reinicia la espera creciente de ese contacto (H2) y encadena vueltas hasta que el «sr» diga igual, o hasta 3 vueltas sin avance (H3). Mantiene el «no reenviar lo de hace < 2 min» para no hacer ráfaga a los relés. | S | P0 |
| **P2** | **Devolver lo del otro que me falta aunque sea MÍO (H1):** el que lo tiene como «recibido» lo devuelve, cifrado para mí, marcado `back:1`. Yo lo acepto **solo** si el id y la firma de la pareja cuadran y el autor soy yo; no se acepta como mío nada que yo no firmé. Seguridad: decisión del dueño solo si cambia la firma; si va con la firma de la pareja de siempre, no. | M (2 paquetes) | P1 |
| **P3** | **Lápidas de «borrar para todos» en la comparación (H6):** el resumen lleva las lápidas de borrar-para-todos con su firma; quien todavía tiene el mensaje lo borra. Las de «borrar para mí» no se mandan. | S–M | P1 |
| **P4** | **Resultado visible (H5, H4):** al terminar, un aviso corto: «Chat al día ✓», «Llegando N mensajes…», «Sin camino con X: se actualizará al conectar». Sin camino, el deslizar deja la sincronía **pendiente** y corre al primer camino (hoy ya corre al conectar Bluetooth; extenderlo a Wi-Fi e internet). Diseño visible = el dueño ve los textos. | S | P1 [dueño: textos] |
| **P5** | **Adjunto sin archivo (H7):** el que no puede reenviarlo manda «no lo tengo ya» y el otro pinta «archivo no disponible» en su lugar, en vez de esperar para siempre. | S | P2 |
| **P6** | **Diagnóstico:** cada deslizar apunta en el diagnóstico vueltas, mandados, recibidos y «igual sí/no». Así el dueño y la revisora lo miden con datos reales. | XS | con P1 |
| **P7** | Grupos (S3 ya compara lo de cada uno de los dos): al terminar el 1 a 1, el mismo «hasta igual» para grupos. | M | Después (dueño) |

**Orden sugerido:** P0 → P1 + P6 (lo que más le importa al dueño: relé congelado, deslizar y que llegue) → P4 → P3 → P2 → P5.
**Encargo del dueño (11-12 ~01:05, a la revisora): «actualizar y que no se actualice no tiene sentido; al deslizar, los dos chats
deben quedar iguales».** Por eso:
1. **Paquete S (P0 + P1 + P6) va PRIMERO en la cola, antes de I4**, tras el relevo en curso.
2. P0 cubre TODOS los huecos (H1–H6) desde el inicio; queda roja en lo que falte y es la vara para cerrar el encargo.
3. Tras el reinicio del dom 13-12, en este orden: P4 (textos al dueño) → P3 → P2 → P5, hasta que P0 salga verde entera.
4. El encargo se cierra solo con P0 verde en el CI y la prueba con dos teléfonos del dueño.

**Límite semanal al 86 %:** P0 + P1 + P6 caben como un paquete S. Lo M, tras el reinicio del domingo 13-12.

## Cómo se comprueba con teléfonos (para el dueño, cuando haya APK)
Con los dos teléfonos sin Wi-Fi común y con un relé lento o caído: mandar 10 textos, 1 foto y 1 vídeo. Luego deslizar en los dos.
Esperado: los dos chats iguales, en el mismo orden, en menos de 1 min con internet. El aviso dice «Chat al día ✓».
