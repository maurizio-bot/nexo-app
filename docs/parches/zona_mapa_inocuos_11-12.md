# Mapa de la zona: un cambio inocuo fuera de funciones ya no elige el archivo entero (11-12)

**Pedido del dueño (11-12):** «el mapa tiene que servir de guía para saber qué pruebas sirven para cada caso y aplicar solo las necesarias».

**Medido:** la zona de `puente-espera` (diag. 3290 + (b)9) eligió con el mapa **426 de 515 pruebas**: 422 por la línea 2 de
`net_publish.js`, una constante nueva (`var SIN_OK_SEGUIDOS = 3, …`). Los métodos nuevos `_sinOk` (net_publish) y `_contesta`
(net_relays) también caían «fuera de funciones». `zona_mapa.js` trata cualquier línea fuera de funciones como «cambió lo que corre al
cargar» → todas las pruebas que cargan el archivo. Y `net_publish.js` lo carga casi cualquier prueba.

**Arreglo (`tests/sim/zona_mapa.js`, `lineasUtiles` + `inocuo`):** un trozo cambiado fuera de funciones es inocuo, y no elige pruebas
por sí mismo, si lo quitado son solo comentarios o blancos y cada línea añadida es:
- comentario o blanco;
- parte de una función o método **nuevo entero** (quien lo llama tuvo que cambiar, y sus pruebas salen por esa función);
- una constante **nueva** (el nombre no existía) con valor fijo.

Todo lo demás sigue tomando el archivo entero, como antes: imports, valores cambiados, código que corre al cargar, constantes
calculadas. Ante cualquier error (sin acorn, sin diff), cae en la regla vieja.

**Resultado con el mismo cambio:** 426 → **115** pruebas. Son justo las que ejecutan las funciones que cambiaron (109 de
`net_publish.js:682`, 2 de `net_relays.js:533` y 4 de `ble_relay.js:545`).

**Pruebas (`tests/sim/zonamapa.test.js`, nuevo):** 7 casos. Roja antes con NEXOCHAT: 4/7. Verde: 7/7. `ganchos.test.js` sin cambios.

**Cómo se aplica** (sesión de trabajo; no toca la app → sin APK): `git apply docs/parches/zona_mapa_inocuos_11-12.patch` en el
próximo paquete de método → `node tests/sim/zonamapa.test.js` (7/7) → zona → `revisar`. Conviene sumar `zonamapa.test.js` al CI
junto a `GANCHOS`. Cuanto antes entre, más cortas son todas las zonas siguientes.
