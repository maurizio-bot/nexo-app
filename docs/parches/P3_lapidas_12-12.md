# P3 — lápidas de «borrar para todos» en la comparación (H6) · alcance (R1, 12-12 00:10 México)

Encargo: `docs/parches/deslizar_sincronia_11-12.md` P3. Cola: tras el reinicio (dom 13-12), después de P4.

## Causa raíz (leída en el código, sin correr)
- «Eliminar para todos» (`chat_actions.js:_deleteForAll`) manda UNA acción `nexo_act act:'del'` como texto y deja el mensaje en
  blanco con el MISMO id (`vault_messages.js:vaultBlankMessage` → `deleted:true`).
- La comparación por tramos (`ble_sync.js:_syncSummary` → `syncItems`) resume solo **ids**: el mensaje en blanco y el intacto dan la
  misma huella. Si la acción `del` se perdió (relé congelado), los resúmenes salen iguales y el deslizar dice «igual» con el mensaje
  todavía visible en el otro → H6.

## Arreglo propuesto (S–M)
1. En `syncItems`, con x ≥ 3 en los dos (versión firmada en el «sr», como x:2): la huella de un mensaje `deleted` de borrar-para-todos
   usa `id + '~'` (borrar-para-mí sigue contando «lo tengo», sin cambio).
2. En la etapa `i` (huellas distintas), si el otro tiene `id` y yo `id~` y **el mensaje es mío**, reenvío la acción `del` (callada,
   cifrada como siempre). El que la recibe ya la valida (`vaultBlankMessage(fromPeer)`: solo si no es suyo y, en grupo, si el autor cuadra).
3. Prueba roja antes: el caso «borrar para todos perdido» de `tests/sim/deslizarigual.js` (P0 ya lo trae en rojo).
Seguridad: no cambia la firma ni lo que se acepta; solo reenvía una acción que el receptor ya valida → sin decisión del dueño.
