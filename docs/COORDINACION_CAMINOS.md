# Coordinación entre dos Nexbeat para elegir camino (base, 02-12-2026 ~21:00 México)

> **Estado del documento (03-12):** VIGENTE · tipo: diseño + plan (P1–P5) · código 0 % · prioridad 🔴 · área: `docs/CAMINOS.md` · índice: `docs/INDICE.md`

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
| Quién soy (Nexbeat ID o código rotativo de 10 caracteres) | anuncio Bluetooth (datos de fabricante) | aire, sin conectar; también largo alcance LE Coded | siempre | `BleService.kt` ~301–323, `RidToken.kt` |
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
- **empate** → manda la elección del Nexbeat ID menor (regla fija, nadie pregunta);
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
Depende del hueco **M1c** (un solo escáner, `ScanPlan`) de `CALIDAD_CAMINOS.md`: **conectado 06-12** (`ScanRunner.kt`; todos piden, el plan decide).

## 8. Cómo se mide
En `CALIDAD_CAMINOS.md`: casilla **M12 «se coordina con el otro»** en cada camino (comparte su `est`, respeta la regla común) y
fila **C0 «conversación»** al empezar la medición del cambio entre caminos (todo lo demás depende de ella).

## 9. Escalones de implementación (cada uno cabe en una APK; de lo chico a lo grande)
| # | Qué | Tamaño | Prueba |
|---|---|---|---|
| P1 | `cq` ampliado con `est` (internet, carga, batería, puente) al quedar listo el enlace y al cambiar el rango | chico | `calidad.js` Q12. **03-12 HECHA la parte de la app** (`miEst`/`avisarEst`/`estDe`/`estValido` en `calidad_live.js`; saludo del enlace; diagnóstico «él: …»); batería (`b`/`z`) por `navigator.getBattery` (sin tocar el nativo; si la WebView no la da, ausente); FALTA solo el tope `L` en la foto del nativo |
| P2 | `est` diferencial pegado a acuses/latidos, con tope | mediano | `calidad.js` Q12_cambio_al_momento. **03-12 HECHO de otra forma** (decisión de Claude): en vez de pegarlo a cada acuse (tocaba el formato de los acuses y el Bluetooth lento), `_estCambio` en el reloj de 5 s manda un «cq» de estado SOLO a quien ya lo sabía, cuando cambia lo que importa (internet, puente, Wi-Fi Direct, batería, lleno); tope 10 s salvo urgente (sin internet, lleno, batería baja) |
| P3 | la regla común usa los datos (lleno, dormido, batería, prestado) | mediano | vectores compartidos app/Kotlin, como `link_cap.json`. **03-12 HECHA la parte de la app** (`reglaP3` en `calidad_live.js`, prueba `calidad.js` Q15): él LLENO (6 enlaces, sin uno conmigo) + internet → no se le pide enlace BT (`_linkWants`); batería baja de cualquiera + internet → no Wi-Fi Direct (`planFor`); PRESTADO: internet por mi propio Bluetooth no cuenta como otro camino (`net_link.canReach`, `gwblip.js` B5); DORMIDO ya lo llevan `aw` y el nativo. Falta el gemelo Kotlin (app dormida) |
| P4 | banderas en el anuncio (abiertas, §10a) + decidir a quién conectar | mediano | `multitud.js` |
| P5 | multitud: reparto de quién hace de puente entre vecinos | grande (tras el reinicio del sáb 06-12) | `multitud.js`, `EDC_LIMITES.md` |

## 10. Decidido
(a) **Banderas del anuncio ABIERTAS** (dueño 02-12): cualquier Nexbeat cerca las lee, sea contacto o no. PORQUÉ: la idea es crear una
red (malla); Jump, internet prestado y puente deben estar disponibles para todos: poner barreras propias impediría armarla. Solo las
6 banderas, nada que identifique.
(b) **Batería: solo dos señales, «baja» (< 15 %) y «cargando»**, no el porcentaje (decisión de Claude: es lo único que cambia la
decisión —no pedirle ser puente ni Wi-Fi Direct a quien está bajo— y el porcentaje cambiaría a cada rato: más mensajes sin mejor decisión).

## 11. P1 a detalle (teoría 03-12, mientras corría la revisión previa)
**De dónde sale cada campo hoy (sin inventar datos nuevos salvo la batería):**
| Campo | Fuente en el código | Nota |
|---|---|---|
| `i` internet | `net._realOpenCount() > 0` → propio: `net.wifi` ? `'w'` : `'d'`; `net.gwOnly()` → `'p'`; nada → `'-'` | ya se calcula para `misCaminos` (`gw`) |
| `l` / `L` enlaces | `l` = enlaces `LISTO` en `_linkView` (la foto del nativo); `L` = el tope que mande la foto | hoy el tope vive solo en `LinkConf.CAP_LINKS` (6): que el nativo lo ponga en la foto, para no duplicar la constante en la app |
| `b` / `z` batería | **no existe en la app** (`alertSettings().battery` es la exención de ahorro, no la carga) | falta un dato chico del nativo (`BatteryManager`: < 15 % y cargando), en la foto del enlace; sin él, los campos van AUSENTES = «no sé» |
| `g` puedo ser puente | internet propio (`gw._realOpen() > 0`), puente no desactivado (`_disabled()`), y no `b` | P1 solo lo INFORMA; ofrecer o no sigue igual (P3) |
| `wd` Wi-Fi Direct ocupado | `gw.wdAny()` o un grupo Wi-Fi Direct abierto (`wifiDirect`) | |

**Mensaje:** el `cq` de hoy lleva un campo opcional `e` con el `est` (`{type:'cq', …, e:{v:1,i,l,L,b,z,g,wd,t}}`). Quien no lo
entiende lo ignora (versiones viejas: no se cuidan, regla del 14-11). ~40 bytes de más por `cq`.

**Cuándo sale:** (1) al saludar un enlace nuevo, en el MISMO punto que la comparación de sesión (`_linkGreetSync`, M3b: una vez por
vida del enlace) — así P1 se apoya en lo arreglado hoy y no añade otro «una vez por época»; (2) al cambiar de rango (lo de E2); (3) la
respuesta `re:1` lleva el `e` propio; (4) por Wi-Fi local / internet: al quedar alcanzable el contacto (el saludo de `net_link` ya
existe; no se añade otro). Tope: el de E2 (uno cada 10 s por camino salvo urgencia).

**Validación (como `cq`):** solo si llega por un camino comprobado de quien dice ser (`from` = dueño del enlace / id de Wi-Fi o
internet); `t` no más viejo que 5 min; campos fuera de rango se tiran (`l ≤ L ≤ 10`, banderas 0/1, `i` de la lista).

**Dónde se guarda:** `CalidadLive._est[nx] = { e, at, via }`; `estDe(nx)` → el `est` vigente o `null` (> 5 min). En P1 NO cambia
ninguna decisión (eso es P3): se usa solo en el diagnóstico (`_linkCtx`: «el otro: internet prestado · 5/6 enlaces · batería baja»),
para medir en teléfonos reales qué tan seguido el otro está lleno, sin internet o bajo de batería ANTES de dejar que decida.
PORQUÉ: primero ver los datos reales; si la regla de P3 se escribe a ciegas, se repite lo del 30-11 (parchar sin causa medida).

**Prueba (`calidad.js`, caso nuevo):** A con internet solo prestado y 5 enlaces → B, tras el saludo del enlace, tiene
`estDe(A) = { i:'p', l:5 }`; A cambia de rango → B recibe el `e` nuevo; pasados 5 min → `null`; un `cq` con `e` que dice ser de A
por un enlace que no es de A → ignorado. Batería: con el mock del nativo dando < 15 % → `b:1`.

**Costo estimado:** app ~60 líneas (`calidad_live.js`, `ble_receive.js` ya enruta `cq`) + Kotlin chico (batería y tope en la foto,
`LinkSnapshot`/`LinkConf`) + la prueba. Una APK. Orden: primero la parte de la app con los campos que ya existen (i, l, g, wd);
la batería y el tope del nativo en el mismo escalón si cabe en la revisión, si no en P1b.
