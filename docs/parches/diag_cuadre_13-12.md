# diag_cuadre_13-12 — el resumen diario no cuadra consigo mismo (revisora, 13-12)

**Falla** (nxx48te5xl, resumen 12-12, build 3341): arriba «enviados 9 · llegaron (✓✓) 9», pero en «entrega por camino»
Bluetooth 6 (2 «sin ✓✓ aún: …c283 hace 21 h» ×2) + internet 1 = 7 de 9. También «chats con actividad: 3 de 2 contactos».

**Estado:** nueva (grep en docs/, parches, TRASPASO, AREAS: nada). No está corregida en NEXOCHAT.

**Causa (a medir con prueba roja):** hay dos libros que no se cierran con el mismo hecho.
- `day.d` sube con el cambio de estado del mensaje (`usage_stats.js:55`).
- El libro por camino (`usageNoteSent`/`usageNoteDelivered`, `pd`) depende de `diag_state.js _onStatus`: solo apunta salida si ve el
  estado de ese id con traza nueva, y solo cierra la ✓✓ con `_trace` o `_dlpTake(id)` (`:126–129`, `:157`). Salidas que no pasan por ahí
  (filtros `^(kx_|ack_|ping|gm)`, `_quietOut`, reenvío con otro id, ✓✓ que llega antes de la primera traza) quedan contadas en un libro y no
  en el otro → «sin ✓✓» fantasma (que hace creer que un mensaje no llegó) y salidas que faltan.
- «3 de 2»: el numerador `d.c` cuenta chats (grupos y no-contactos incluidos) y el denominador solo `_getBLEContacts()`.

**Arreglo propuesto:** un solo hecho cierra los dos libros: la primera ✓✓ del mensaje (el mismo que sube `day.d`) cierra su `pd` en el
camino donde salió, aunque no haya traza (guardar el camino de salida junto al mensaje, no solo en `_dlp`); y el resumen cuadra
`Σ salieron por camino = enviados` (si no, línea «sin camino apuntado: N»). Denominador: «de N chats» (contactos + grupos).
Prueba roja: enviar → reabrir la app (borra `_trace`) → ✓✓ con `_dlp` perdido ⇒ hoy queda «sin ✓✓»; Σ por camino ≠ enviados.

**Tamaño:** chico (herramienta de diagnóstico, código de la app: `usage_stats.js`, `diag_state.js`). Normal: lo aprueba la revisora.
