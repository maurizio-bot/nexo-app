# «Agregar»: el más cercano, primero (11-12) — arreglo de raíz del rojo de `addlento`

**Falla medida:** `addlento` rojo en el CI #3262 (3,3 s) y #3291 (3,4 s) en L1 «C sale en ≤ 3 s». No es inestable: en los 4 rojos
(#3261, #3262, #3269, #3291) y en 3 de 3 corridas locales, C (Austin) fue **siempre el último de 8** en identificarse.
(#3261 fue L4, ya arreglado; #3269, un error de consola aparte.)

**Causa raíz (app):** con «Agregar» abierto y 9 NEXO cerca, caben 6 conexiones de paso. `_identifyNearby` (src/ui/ble_privacy.js)
conectaba en el orden en que llegaban las vistas del escaneo, así que la primera tanda se la llevaban los que se veían primero, no los más
cercanos. En la vida real, el que se quiere agregar está al lado (mejor señal) y salía en la 2.ª o 3.ª tanda. Bajo carga, eso pasa de 3 s.

**Arreglo:** con «Agregar» abierto, las vistas se juntan `ID_BATCH_MS = 150` ms y se conecta primero a los de mejor señal (`_idBatchRun`).
Sin «Agregar», todo sigue igual. El reparto de huecos que ya existía (ble_fila.js, `_anonPump`) no cambia.

**Prueba (`addlento.js`):** C tiene mejor señal (-40; los demás -50, como en la realidad) y se mide su **turno de conexión**
(`L1_C_turno` ≤ 2: a quién se conecta B primero), que no depende de la carga. El tope de 3 s y todo lo demás quedan igual.

| | NEXOCHAT (9ac5e18) | con el arreglo |
|---|---|---|
| `L1_C_turno` | 7, 7 → **FALLO** | 1, 1, 1, 1 → OK |
| `L1_C_sale_s` | 1,3–1,4 | 0,9–1,1 |
| `L7_todos_con_nombre_s` (tope 6) | 2,2–3,1 | 2,4–3,3 |

Vecinas: `linkcapvec` OK; `multitud` MEDIDO (solo mide, como siempre).

**Cómo se aplica** (sesión de trabajo): toca la app → sale con APK, así que va en su propio paquete: rama desde NEXOCHAT,
`git apply docs/parches/agregar_senal_11-12.patch`, roja antes (`node tests/sim/addlento.js builds/<NEXOCHAT>` → turno 7), verde,
zona, NOVEDADES («Agregar: quien está a tu lado sale primero»), `revisar`. **Conviene ir antes del método o con él:** mientras no
entre, el método puede volver a salir rojo por `addlento`.
