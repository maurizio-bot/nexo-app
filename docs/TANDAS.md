# TANDAS (dueño 23-12 00:15 UTC, vía coordinación). Manda sobre cualquier ORDEN anterior de COLA_S y COLA_F
**DE TRES EN TRES (dueño 23-12 12:38 UTC):** cada fila son tres frentes que no tocan los mismos archivos; dentro de un frente, las tareas van seguidas por la misma sesión porque sí los comparten.
**A** = cuentas, contactos, llamadas y pantallas · **B** = internet, avisos y app cerrada · **C** = cercanía: Bluetooth, Wi-Fi Direct, Aware y puente. Mientras no haya tercera sesión, B lleva B y C.

**Al día 27-12:** de esta tabla solo siguen abiertas F-100, F-107, F-38, D-16, D-19 y D-20, y de la última fila SEG-M1, F-106, F-39 y V-2b. La cuenta y el orden: docs/CUENTA_PENDIENTES.md; quién lleva qué ahora: docs/TRASPASO.md. La tabla queda como historia; las normas de abajo siguen igual.

| Tanda | A | B | C |
|---|---|---|---|
| 1 (en marcha) | SEG-M2 + SEG-N (`src/fenix/*`, ble_keys, ble_receive, net_link, profile) | F-84b (ble_outbox.js, NetBg.kt) | F-114 → F-40 + F-41 (ble_relay.js, BleService.kt, ScanRunner.kt) |
| 2 | F-90 + F-91 (ble_contacts, bloqueo*, ble_receive) | F-85 + F-88 + F-115 (net_relays, net_link, NetBg.kt, PluginLan.kt); si faltan los datos del teléfono, F-100 + F-102 | F-89 + F-107 + F-30 (wifi_direct.js, PluginWifiDirect.kt, caminos_nuevos.js) |
| 3 | F-97 + F-94 + F-95 (ble_keys, e2e_banner, primeros.js) | F-32 (MedidaBat.kt, PluginAwake.kt, NetBgHome.kt) | F-112 + F-5 (chat_stream.js) |
| 4 | F-19 + F-10 + F-27 (calls*, call_*) | F-113 + F-ROTID2 (ble_ack_rcpt, ackarranque) | F-31b + F-7c (big_file.js, ble_relay_pass.js, BigPipe) |
| 5 | F-96 + F-103 (css, app_setup, chat_nav) | F-100 + F-102 (net_wake, NetBg.kt, push-sender) | F-2 + F-17b (enlace nativo, ble_send, calidad_live) |
| 6 | F-99 + F-84c + F-1 (ble_messages, groups.js) | F-35 + F-101 (matriz de pruebas, relés locales) | F-108 + F-38 (Aware) |
| 7 | SEG-A | F-92 (diag/*) | F-98 + F-83 + F-LPVIDA (simulador) |
| 8 en adelante, funciones | D-1 · D-4 · D-2 · D-5 · D-9 · D-6 · D-11 · F-105 | D-12 · D-10 · D-7 · D-3 · D-13 · D-17 · F-104 · F-110 | D-14 · D-21 · D-15 · D-18 · D-16 · D-19 · F-109 · D-20 |
| Al final, de una en una | SEG-PQ1 → SEG-PQ2, SEG-M1, F-106, F-39, V-2b | — | — |

**Lo que comparten todas** (NOVEDADES.md, los 18 idiomas, las listas de pruebas): lo junta quien sube, un bloque por tarea. **Antes de empezar una tarea:** `git diff --name-only origin/NEXOCHAT...<rama viva de las otras>`; si un archivo se repite, se avisa y lo hace quien ya lo tiene (regla 5) o se toma la siguiente de su columna. En las tandas 8 en adelante los archivos se comprueban al reclamar.
**Cruce de hoy:** `claude/f32-medir` (A) y `claude/f40-multitud` (B) tocan las dos BleSinApp.kt y ScanRunner.kt: suben juntas, y las junta B.

## Reglas
1. **Sin esperar al CI.** En cuanto algo entra a rev/*, cada una empieza su tarea de la tanda siguiente, en rama nueva desde NEXOCHAT.
2. **Quién sube:** la segunda que termina junta las dos ramas, pasa las pruebas nombradas de las dos y hace `subir.js revisar`. NOVEDADES: un solo bloque con lo de las dos.
3. **Cada subida, dos tareas como mínimo y tres como máximo (dueño 24-12 00:53 MX:** «varias APK están saliendo con solo una tarea, deberían de estar saliendo con dos»). Con una sola lista, pregunta a la otra qué tiene en verde y júntalo; si no hay nada, empieza otra chica mientras corre `--cambio`. Sale sola solo si es urgente o si el CI quedaría parado más de 15 min: nada espera más de un CI. **25-12 05:04 MX, el dueño lo repite: la 3846 y la 3852 salieron con un solo pendiente por no mirar esta regla.** Coordinación no publica con menos de dos pendientes de la cuenta (arreglos sin fila no cuentan).
   - **Ayuda al atasco (dueño 24-12 00:57 MX):** sin esperar ningún rato (corregido por el dueño 24-12 11:08 UTC; antes 30 min): en cuanto una se desocupa mira a la otra (13 g) y, si tiene una roja o una causa sin hallar, toma UN fallo entero (otra prueba, otros archivos) en su propia rama; la dueña no lo toca hasta que se lo entregue con su roja y su verde. Nunca las dos en el mismo archivo.
4. **Rojo:** primero se busca la raíz (por qué falló, no solo qué falló) y hasta tenerla no se arregla nada (dueño 23-12); si es un olvido evidente, se corrige y ya. Lo arregla la dueña de la prueba roja, y solo esa parte (roja en local → verde). Cuando esté verde en local se le junta lo que ya esté listo y se sube de nuevo. La otra no se detiene.
   Sigue prohibido subir cosas nuevas encima de un rojo sin arreglar, y quitar o aflojar una prueba.
5. **Conflictos:** antes de tocar un archivo que está en la rama viva de la otra, avisarle (send_message, una línea). Si choca, esa parte la hace quien ya tiene el archivo.
6. **Verde:** se publica. Si a la sesión se le niega, el sha a coordinación.
7. Lo que se ve (diseño nuevo) lleva captura a coordinación antes de publicar; si no hay respuesta a tiempo, la APK sale sin esa parte.
8. No cambia nada más: roja previa por el camino real, lectura en frío, ninguna protección abajo y ningún camino recortado.
9. **Sin APK propia (dueño 23-12):** documentos, colas y cambios que solo tocan el diagnóstico se validan y se suben, pero no sacan una APK por sí solos. Documentos: `[skip ci]`. Código del diagnóstico: vive dentro de la app, así que viaja con la siguiente APK que lleve un cambio de verdad. Una APK solo sale por algo que cambia la aplicación para quien la usa.
10. **V-2b siempre al final (dueño 23-12):** todo pendiente nuevo se evalúa y, si es más urgente, va delante de ella.
11. **El CI no espera (medido 23-12: de 02:32 a 07:12 UTC estuvo 97 min sin ninguna rev/*, 35 %):** tarea lista = en la rama con merge de NEXOCHAT, pruebas nombradas verdes, lectura en frío y NOVEDADES escritas ANTES de que quede libre el turno. Coordinación avisa a las dos al minuto de publicar; sube quien esté lista, sola o juntas; nadie espera a la otra más de 5 min.
12. **Antes de subir, `node tests/sim/zona.js --cambio`** (dueño 23-12): 4 de 5 revisiones seguidas salieron rojas y dos caían en pruebas de menos de 1 s. Las rápidas y las que toca la rama, 10 min como mucho, con la rama ya junta con NEXOCHAT y hechas mientras el otro ocupa el turno. **La revisión antes de subir es MÍNIMA (dueño 23-12): solo esto, 10 min como mucho; nada de revisiones extensas ni tandas a mano. Lo demás lo mira el CI.**
13. **CICLO SIN PARAR (dueño 24-12 08:32 UTC; manda sobre lo que diga otra cosa de esperar):**
   a) Se termina una tarea → sus pruebas o `--cambio` se lanzan EN SEGUNDO PLANO → se empieza enseguida la siguiente, en otro worktree. Prohibido esperar en primer plano o con bucles de `sleep`.
   b) Entre una tarea y otra (y cuando llega el aviso de que algo acabó) se mira cómo terminaron: roja → se arreglan juntas todas las rojas y se relanza una vez; verde → a CI, y se sigue trabajando. Una roja del CI va antes que cualquier tarea nueva.
   c) Lo verde se va juntando: sube con 2 o 3 tareas; con una rev/* ya corriendo, la siguiente se junta encima y sube segunda (dos a la vez como mucho; nunca encima de una roja).
   d) Para no chocar: como mucho DOS tareas terminadas sin subir por sesión; la siguiente que se tome no toca los archivos de las que esperan (si no hay otra, se hace en la misma rama). En la máquina, una sola tanda de pruebas a la vez: lo urgente primero.
   e) **Si se cambia algo que ya estaba probado (dueño 24-12 08:47 UTC):** ANTES de mandarlo, `git grep` en `tests/sim` y `tests/kotlin` de lo que cambia (función, id, texto, duración, número viejo); cada prueba que dependa de lo de antes se pone al día sin aflojarla y se corre por su nombre. `--cambio` no basta: por su tope de 10 min deja pruebas fuera. En la fila de la cola: «pruebas al día: …». Caso: los letreros pasaron de 4 a 7 s y fondo3.js contaba con 4; una revisión perdida.
   f) **CANDADO (dueño 24-12 11:01 UTC):** `tests/sim/gancho_parado.js` no deja cerrar el turno mientras corre `zona.js` y avisa a coordinación, que manda la orden directa. Solo se cierra si se le dijo el freno a coordinación con send_message. Lo escrito que solo espera la máquina se le dice a coordinación (presta la suya); el tope de d) no es excusa para pararse.
   g) **LAS DOS SE CUIDAN (dueño 24-12 11:08 UTC):** cada vez que terminas una tarea o te quedas esperando, dos cosas, en este orden: 1) que TÚ tengas trabajo: tu siguiente tarea reclamada; 2) mirar a LA OTRA, al momento, con UNA llamada a `get_session` (estado, hora del último movimiento, resumen) y las últimas rev/*:
      - tiene una roja, un fallo sin causa o la máquina en cola → le ofreces ayuda con `send_message` y tomas UN fallo entero, en otros archivos y en tu rama; se lo entregas con su roja y su verde. Va antes que tu tarea nueva.
      - está parada (sin movimiento con pruebas corriendo, o cerró sin tomar otra) → se lo dices: «estás parada, toma <tarea libre>»; si en 5 min no se mueve, avisas a coordinación.
      - va bien → sigues con lo tuyo, sin mensaje.
      Vale en los dos sentidos: A mira a B y B mira a A. Quien recibe el aviso contesta con hechos en una línea y se pone. Al relevar, la nueva le manda su id a la otra. No se leen sus registros (list_events): basta `get_session`.
