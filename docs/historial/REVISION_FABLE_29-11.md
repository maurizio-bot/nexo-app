# Análisis propio del cambio entre caminos (Fable, 29-11-2026 madrugada)

Pedido del dueño: análisis independiente de `REVISION_ADVERSA_29-11.md` y de la sección F del contrato, antes de programar.
Marcas: **[confirmado]** = lo leí en el código o en el diagnóstico esta noche; **[sospecha]** = falta medir; **[no revisado]** = lo
tomo de la revisión sin haberlo comprobado yo. Es para decidir, no un libro.

## 1. Los 5 fallos reales del 28-11, paso a paso contra el diseño
| Fallo (diagnóstico) | ¿Lo resolvía el diseño? | Qué pasa de verdad en el código |
|---|---|---|
| S24 15:24 «todos en pausa 14959 s» | **No** [confirmado] | `_relayLimitNote` (net_relays.js:432) se llama con CUALQUIER «OK false» de CUALQUIER evento y pone UNA pausa por relé para TODO. 14959 s solo cabe en el tipo `policy` (6 h; el castigo llega a 2 h). Los 4 relés con el mismo tiempo restante = el mismo evento rechazado por los 4 a la vez [sospecha: un trozo de archivo o un sobre grande; el texto del «no» se recortó y por eso no se puede saber]. Mientras, `primal` aceptaba 3906 de 3906. |
| Redmi 16:36: 2 textos sin ✓✓ 70 min | **No** [confirmado] | Mismo fallo visto del otro lado: el S24 no podía publicar NADA (ni ✓✓ ni saludo) en los relés del Redmi; `_publishNow` rechaza con `en_pausa` sin mandar. |
| S24 16:44 puente «relé desconocido» 1 h | **No** [confirmado] | El puente ofrece los relés abiertos EN ESE MOMENTO y al abrir la sesión exige que siga abierto (gw_link.js:727, GwServe.kt:196), aunque la sesión abre su PROPIA conexión al relé (no necesita la del puente). El cliente ya prueba otro relé de la oferta (`_cliOpened`), pero tras 3 «no» tira la oferta. |
| Redmi 16:36 Bluetooth a MTU 23 en bucle | **No** [no revisado esta noche] | Es de la fase 2 de Bluetooth. Coincido con C2: con MTU 23 un mensaje largo no cabe en el plazo de armado; insistir es peor. |
| Enlaces repetidos al mismo contacto | Sí, en la fase 2 | Nada perdido; el dedup ya los cierra. |

## 2. La revisión, punto por punto
- **C1 (relés en pausa)** — **confirmado**, y es peor de lo que dice: la pausa no distingue QUÉ se rechazó. Un «no» a un trozo pesado calla
  también los textos, los ✓✓ y el saludo. Corrijo esta noche (D1).
- **C2 (MTU 23)** — de acuerdo, fase 2. No se toca esta noche (sin teléfono, tocar el envío por Bluetooth a ciegas es riesgo alto).
- **C3 (✓ que miente)** — **parcial**. Cierto que nadie detecta `RELE_PERDIO`; pero el ✓ = «lo tiene un relé que él lee» es la misma
  promesa que el ✓ de cualquier mensajería (lo tiene el servidor). Comprobar por id a los 10 min/1 h/6 h es barato y lo apoyo, DESPUÉS
  de C1/G1/G2 (que pierden horas, no casos raros).
- **G1 («dónde leo»)** — **confirmado** que no se re-anuncia al cambiar el conjunto: `_helloAll(false)` solo saluda a los no saludados o
  en línea (net_link.js:658), y `_cellNote` (pasar a datos) solo escribe el registro. **Exagerado** lo del reloj: un anuncio con más de
  10 min de adelanto se IGNORA entero (`lecturasDe`), no congela; el congelado solo ocurre si su reloj retrocede. Aun así el contador de
  versión es más limpio y barato: lo pongo (D2).
- **G2 (puente)** — **confirmado**. Corrijo (D3).
- **G3 (código contra contrato)** — confirmados: dos clasificadores (`tipoLimite` y `motivos.deRele` no coinciden en `blocked:`),
  la palabra suelta `paid`/`policy`, y `DORMIDO` cada 60 s sin tope (calendario.js:133). `LECTURAS_MAX` 12 contra 8: sin importancia.
- **G4, G5, G6, G7** — [no revisado]; son de la migración y de «juntar», que no se programa todavía. G6 es condición para juntar (F8).
- **Investigación (1–13)** — vale para la fase 2 (límite de escaneo, abrir de uno en uno, 7 enlaces, Wi-Fi Direct un grupo). El punto 6
  (toques FCM degradados) ya está cubierto en parte: el saludo lleva `td` y solo se toca para llamadas y el primer pendiente.

## 3. Supuestos del diseño que pueden no cumplirse
1. «Un relé que dice no, dice no a todo» — falso: muchos rechazan por tamaño o tipo de evento. [confirmado como hueco]
2. «Lo que ofrecí como puente sigue abierto cuando me piden la sesión» — falso con datos móviles o relés inestables. [confirmado]
3. «El otro lee donde dijo la última vez» — falso al cambiar de red si no se re-anuncia. [confirmado]
4. «Alguno de sus relés lo tengo abierto» — con `ninguno_suyo` el envío queda pendiente y NADIE abre uno de los suyos (están en mi
   lista conocida, se podría). [confirmado en el código; sin caso real todavía]
5. «Los relojes van a la par» — «en línea» usa la hora del otro; con más de 5 min de desfase se ve mal quién está. [sospecha]

## 4. Lo que la revisión NO vio
- **N1.** La pausa por relé es ciega a lo rechazado (arriba). Es la raíz de 2 de los 5 fallos.
- **N2.** El olvido de la pausa cuenta desde el INICIO (`at`), no desde el fin: un castigo nunca pasa de 40 min (10 → 20 → 40, y al
  volver a probar ya pasaron 30 min y empieza de cero). No es grave (peca de insistente, no de callado); se corrige con D1.
- **N3.** Todos los relés caídos y un puente cerca: el puente es el único camino, y su fallo («relé desconocido») no tenía respuesta
  con la lista nueva: el cliente se quedaba sin oferta.
- **N4.** 8 h dormido: el anuncio caduca a las 24 h y se vuelve a «mis relés»: bien. Pero el que duerme no re-anuncia al despertar con
  otra red si la app no llega a primer plano (el nativo anuncia TODOS los configurados, la app solo donde escucha): listas distintas.
- **N5.** 30 teléfonos en un vagón, batería al 5 %, app cerrada a mitad: dependen de la fase 2 (cupo de enlaces) y de la paridad con
  el nativo (G5); no hay nada que programar esta noche que los mejore sin teléfonos.

## 5. Lo que está bien (se queda)
Las tres vidas separadas; la política pura con los mismos vectores en la app y en el nativo; la ráfaga que no dobla la pausa; el cupo a
la mitad tras un límite; «publicar donde el otro lee» (arregló los audios en ✓ que no llegaban); el puente que ya prueba otro relé.

## 6. Problemas, por lo que le pasa al usuario (máx. 10) y la prueba que los detecta
| # | Lo que vive el usuario | Arreglo | Prueba |
|---|---|---|---|
| 1 | Textos y ✓✓ parados horas con internet bueno | D1: pausa por clase + sondeo 15 min | `relepausa.js` (pausa `policy` en todos: lo ligero sale) |
| 2 | Sin internet propio y con un amigo al lado: 1 h sin salir nada | D3: puente acepta lo que ofreció y contesta con su lista | `puenterele.js` |
| 3 | Cambia a datos y le escriben a relés que ya no escucha | D2: re-anunciar al cambiar, a todos, con versión | `leoversion.js` |
| 4 | No se sabe por qué pasó (diagnóstico sin el «no») | D0: relés en pausa con tipo, texto, desde y hasta | `diagreles.js` |
| 5 | Bluetooth a MTU 23: mensaje largo que nunca llega | Fase 2 (otro carril) | escenario «radio confirma, receptor descarta» |
| 6 | Zombi: reenvío cada 60 s a un dormido | F7 (toque y espera creciente) | escenario dormido 8 h |
| 7 | ✓ de un relé que luego lo pierde | F3 (pedir por id) | relé que borra antes de caducar |
| 8 | Ninguno de sus relés abierto: pendiente para siempre | abrir uno de los suyos (está en mi lista) | escenario `ninguno_suyo` |
| 9 | App y nativo anuncian listas distintas | una sola `misLecturas` con vectores | vector común |
| 10 | Dos clasificadores del «no» | D1 los unifica | vectores |

## 7. Decidido para esta noche (lo demás queda como opción en la sección F)
- **D0 Diagnósticos:** cada relé en pausa con tipo, TEXTO del «no», desde cuándo, hasta cuándo y qué clase de evento se rechazó.
- **D1 Pausa por clase:** el «no» a un evento PESADO (trozo de archivo o ≥ 4000 caracteres) pausa solo lo pesado; el «no» a uno ligero
  pausa todo, pero si es `policy` lo ligero se vuelve a probar a los 15 min (15 → 30 → 60 … 6 h si sigue diciendo que no), nunca 6 h de
  golpe. El olvido cuenta desde el FIN de la pausa. `policy` ya no casa palabras sueltas. Un solo clasificador.
- **D2 «Dónde leo»:** se re-anuncia a TODOS cuando cambia el conjunto; lleva número de versión.
- **D3 Puente:** acepta cualquier relé de los que ofreció (o de su lista); si dice que no, manda su lista nueva y el cliente la usa.
- Fuera de esta noche: MTU 23, juntar, Wi-Fi Direct automático, comprobar por id, dormido (si sobra tiempo).

## 8. Para el dueño (solo lo suyo)
Ninguna decisión bloquea lo de esta noche. Queda abierta la del contrato (E): orden entre «Bluetooth fase 2» y «comprobar por id».
Mi opinión: primero Bluetooth fase 2 (MTU 23 y un enlace por contacto), porque es lo que se vio fallar en la mano.
