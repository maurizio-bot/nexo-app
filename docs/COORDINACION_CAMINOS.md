# Coordinación entre dos Nexbeat para elegir camino (base, 02-12-2026 ~21:00 México)

**Idea del dueño (02-12):** un teléfono solo ve SU mitad (su señal, su red); no sabe si el otro se quedó sin datos, tiene la app
dormida, poca batería o ya no le caben enlaces. Para que la app decida sola y bien —sobre todo con MUCHOS teléfonos cerca, sin
«relajo»— los dos se dicen «yo estoy así, ¿y tú?» y eligen juntos. PORQUÉ: menos errores, mejores decisiones en momentos críticos y
la app fluida para el usuario. Es la base del cambio entre caminos y se mide en `docs/CALIDAD_CAMINOS.md` (casilla M12 de cada
camino y fila C0 del cambio entre caminos).

**Forma de trabajo (dueño 02-12):** este documento es la parte «teórica». Se avanza en ella mientras corre una revisión previa, un
CI o hay tiempo libre; al quedar libre la máquina, se implementa un escalón (§9), se manda a revisión, y mientras tanto se sigue
aquí. PORQUÉ: el tiempo de espera no se pierde y cada escalón llega a código con su base ya pensada.

## 1. Lo que ya se intercambia hoy (no se rehace: se amplía)
| Dato | Mensaje | Por dónde | Cuándo | Dónde está |
|---|---|---|---|---|
| Quién soy (NEXO ID o código rotativo de 10 caracteres) | anuncio Bluetooth (datos de fabricante) | aire, sin conectar; también largo alcance LE Coded | siempre | `BleService.kt` ~301–323, `RidToken.kt` |
| Mi app está despierta o dormida | `aw` en el latido del enlace | enlace Bluetooth (lo contesta el nativo) | cada latido | `ble_link_view.js` ~88, `LinkHost` |
| Rango de calidad (bueno/intermedio/malo) y qué caminos tengo con él | `cq` `{c, r, alt, re}` (E2) | TODOS los caminos que haya | al cambiar de rango; ≤ 1 cada 10 s por camino salvo al caer a malo | `calidad_live.js` ~111, `ble_receive.js` ~83 |
| Alternativa común | `alternativa()`: orden fijo lan > ble > p2p > net > wd > gw sobre lo que tienen LOS DOS | — (se calcula igual en los dos) | — | `calidad_live.js` |
| Estoy en línea por internet | saludo (`net_link._hello`) | relés | ≤ cada 60 s con la app a la vista | `net_link.js` |
| En qué relés leo (con versión) | anuncio de relés | internet | al cambiar mi lista | `leoversion.js` (prueba) |
| Llaves y comparación del chat | `kx`, `sessionSync` | el camino listo | una vez por época del enlace (+ al volver; ver hueco M3b) | `ble_keys.js`, `ble_link_view.js` ~237 |

Lo que hoy se decide SOLO en mi teléfono, sin decírselo al otro: el tope de enlaces y a quién soltar (`LinkCap.kt`: 6 enlaces, 4
por cercanía; prioridad OCUPADO > PENDIENTE > CHAT > CERCA > PASO), la batería, si mi internet es propio o prestado, si puedo hacer
de puente.

## 2. Lo que falta saber del otro
1. **Internet:** propio (Wi-Fi / datos), prestado (por un puente), o ninguno.
2. **Carga:** enlaces Bluetooth en uso / tope → «estoy lleno»; Wi-Fi Direct ocupado.
3. **Batería:** baja (< 15 %) o cargando (afecta Wi-Fi Direct, ser puente, llamadas largas).
4. **Puedo hacer de puente** (tengo internet y sitio).
5. **Versión del formato** (para crecer sin romper a nadie).
Ya se sabe: caminos y rango (`cq`), app despierta (`aw`).

## 3. El estado compacto (`est`)
Un objeto chico, el mismo en todos los caminos. En JSON corto ~40 bytes; en binario cabría en ~6 bytes.
`{ v:1, i: 'w'|'d'|'p'|'-' (internet: Wi-Fi/datos/prestado/ninguno), l: enlaces usados, L: tope, b: 0|1 (batería baja), z: 0|1 (cargando), g: 0|1 (puedo ser puente), wd: 0|1 (Wi-Fi Direct ocupado), t: hora }`.
Solo vale si llega por un camino comprobado de quien dice ser (como `cq`) y si no es viejo (> 5 min).

**¿Cabe?** En los mensajes, sí: se trocean, así que no hay tope duro; lo que cuesta es TIEMPO con el Bluetooth más lento (20 bytes
por escritura). Por eso no va en cada mensaje: solo cuando algo cambia (§4).

## 4. Por dónde viaja (tres niveles)
- **N0, en el anuncio (sin conectar; ABIERTO a todos, §10a):** solo banderas de 1 byte: tengo internet · es prestado · estoy lleno · puedo ser puente ·
  batería baja · app despierta. Sirve para que en la multitud cada uno decida A QUIÉN conectarse sin conectarse a todos.
  Espacio (a medir en teléfono real): el anuncio normal tiene 31 bytes; hoy usa ~19 (banderas del sistema 3 + cabecera de fabricante
  4 + marca NEXO 2 + ID 10) → quedan ~12. El largo alcance (LE Coded, extendido) admite mucho más. Abiertas (§10a).
- **N1, pegado a lo que ya viaja:** `est` como campo opcional en acuses y latidos, SOLO cuando cambió algo, con tope de uno cada
  10 s salvo un cambio urgente (lleno, sin internet).
- **N2, `cq` ampliado:** el estado completo al quedar listo un enlace (una vez por época) y cuando cambia el rango. El otro contesta
  una vez con el suyo (ya lo hace E2).

## 5. La regla común (los dos llegan a lo mismo sin discutir)
Cada teléfono calcula con SUS datos y los del otro, con la MISMA regla, como ya hace `alternativa()`. Sobre el orden fijo se aplican:
- el otro **lleno** → no pedirle enlace Bluetooth nuevo: internet si los dos tienen; si no, puente; si no, esperar turno con aviso;
- el otro **dormido** → solo caminos que su nativo atiende (Bluetooth de la bandeja, Wi-Fi local nativo, internet con toque);
- **batería baja** de cualquiera → evitar Wi-Fi Direct y ser puente salvo que no haya otra cosa;
- el otro con **internet prestado** → preferir Bluetooth → puente → Wi-Fi local antes que internet doble salto (AREAS 🔴3);
- **empate** → manda la elección del NEXO ID menor (regla fija, nadie pregunta);
- **anti-vaivén:** solo se cambia por una causa de la lista cerrada (contrato §B.2.4) y con los datos vigentes (≤ 5 min).
Negociar de verdad (pregunta y respuesta) solo cuando NO hay alternativa común (situación S9): se avisa a los dos.

## 6. Varios teléfonos a la vez
- **Cada pareja decide su camino**, pero con el presupuesto de cada teléfono a la vista (su `est`): así nadie insiste con quien
  está lleno.
- **Límites de hoy:** Bluetooth 6 enlaces (Android aguanta ~7), 4 de ellos por cercanía; Wi-Fi Direct un grupo a la vez; internet
  sin tope por contacto pero con el cupo de los relés.
- **Entra un tercero estando en llamada o en transferencia:** lo OCUPADO nunca se corta (LinkCap). El nuevo: internet si los dos
  tienen; si no, desaloja según prioridad (conexión de paso → contacto más callado); si no hay a quién, «lleno» y espera turno.
- **¿Con cuántos se coordina?** Con cada contacto con el que tiene camino directo (≤ 6 por Bluetooth, los de Wi-Fi local e internet
  sin tope práctico). En la multitud NO se habla con todos: se leen las banderas del anuncio (N0).

## 7. Durante el escaneo y la conexión
Secuencia objetivo: escanear → leer banderas del anuncio → decidir si conectar (si está lleno y no hay prisa, no) → conectar →
época nueva: `kx` + `cq` ampliado → listo → luego solo diferencias (N1).
Depende del hueco **M1c** (un solo escáner, `ScanPlan`, aún sin conectar) de `CALIDAD_CAMINOS.md`.

## 8. Cómo se mide
En `CALIDAD_CAMINOS.md`: casilla **M12 «se coordina con el otro»** en cada camino (comparte su `est`, respeta la regla común) y
fila **C0 «conversación»** al empezar la medición del cambio entre caminos (todo lo demás depende de ella).

## 9. Escalones de implementación (cada uno cabe en una APK; de lo chico a lo grande)
| # | Qué | Tamaño | Prueba |
|---|---|---|---|
| P1 | `cq` ampliado con `est` (internet, carga, batería, puente) al quedar listo el enlace y al cambiar el rango | chico | `calidad.js` (caso nuevo) |
| P2 | `est` diferencial pegado a acuses/latidos, con tope | mediano | caso nuevo: cambio de internet → el otro lo sabe en ≤ 10 s |
| P3 | la regla común usa los datos (lleno, dormido, batería, prestado) | mediano | vectores compartidos app/Kotlin, como `link_cap.json` |
| P4 | banderas en el anuncio (abiertas, §10a) + decidir a quién conectar | mediano | `multitud.js` |
| P5 | multitud: reparto de quién hace de puente entre vecinos | grande (tras el reinicio del sáb 06-12) | `multitud.js`, `EDC_LIMITES.md` |

## 10. Decidido
(a) **Banderas del anuncio ABIERTAS** (dueño 02-12): cualquier Nexbeat cerca las lee, sea contacto o no. PORQUÉ: la idea es crear una
red (malla); Jump, internet prestado y puente deben estar disponibles para todos: poner barreras propias impediría armarla. Solo las
6 banderas, nada que identifique.
(b) **Batería: solo dos señales, «baja» (< 15 %) y «cargando»**, no el porcentaje (decisión de Claude: es lo único que cambia la
decisión —no pedirle ser puente ni Wi-Fi Direct a quien está bajo— y el porcentaje cambiaría a cada rato: más mensajes sin mejor decisión).
