# Por qué la zona elige 300+ pruebas (~2 h) y cómo acotarla — medido 11-12 (punto g de la Cola, pedido de la revisora)

**Estado:** PROPUESTA · afloja un bloqueo (B5), así que **la decide el dueño** antes de tocar `zona_mapa.js`/`prepush.js`.

## Medido
- Paquete «deslizar» (3 archivos de `src`, +4 líneas): la zona eligió **337 de 556** (P7 eligió 326–350).
- `ZM.elige` con el mapa del CI (517 pruebas, de hace 0,3 h): **297 por el mapa**, y **295 de ellas por UNA línea** añadida dentro de
  `_handleSessionSync` (`ble_ack_incoming.js:644`); `ble_sync.js` y `chat_nav.js` suman 2. El resto son contrapruebas y nuevas.
- Causa: el mapa es **por función** y hay muchas funciones «calientes»: de 9 701 funciones, **2 475 (25 %) las ejecuta más de la mitad
  de las pruebas** (todo emparejamiento sincroniza, cifra y guarda). Las más: `ble_helpers.js` (92), `e2e_ratchet.js` (67),
  `ble_ui.js` (53), `ble_keys.js` (51), `ble_link_view.js` (50), `vault_messages.js` (50), `net_link.js` (47).
  Cambiar cualquier línea de una de ellas = ~300 pruebas = ~2 h, aunque la línea nueva solo corra con un caso raro (`msg.p === 1`).

## Propuestas (de más robusta a parche)
1. **Mapa por RAMA, no por función** (robusta): el CI ya mide con V8; pedir cobertura de bloques (`detailed`) y guardar por prueba
   los rangos de rama ejecutados. Una línea nueva DENTRO de un `if` nuevo no tiene rama medida → se eligen las pruebas que ejecutaron
   el bloque que la contiene; si el cambio es una condición nueva sobre un caso que ninguna prueba ejecuta, solo las nuevas + la
   contraprueba. Coste: mapa ~5–10× más grande (comprimir); `cobertura_mapa.js` y `zona_mapa.js`. Tamaño M.
2. **Tope en funciones calientes** (parche, se dice así): si una función la ejecutan > 50 % de las pruebas, la zona corre las que
   además nombran el área (regla D sobre esas) + 40 rápidas al azar de ellas + contraprueba; el CI de `rev/*` corre TODAS igual.
   Riesgo: un rojo se ve en el CI (~38 min) y no antes del commit. Tamaño S.
3. Mientras: nada cambia; la zona sigue en fondo y se trabaja el paquete siguiente (tren).
