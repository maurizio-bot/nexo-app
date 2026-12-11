# 9 h sin APK (11-12) — causa raíz medida y arreglo de proceso

**Estado:** PROPUESTA de la revisora (dueño 11-12 14:20: «arréglalo de raíz, que no vuelva a pasar»). Toca bloqueos (B5): la sesión de
trabajo lo aplica en modo «Default» con el permiso del dueño.

## Lo que pasó (hora de México, de GitHub)
| Hora | Hecho |
|---|---|
| 05:31 | APK 3302 verde (sin cambios de la app; la última con cambios de la app fue la 3299, 02:58) |
| 06:50 | La sesión de trabajo toma el candado |
| 06:50–10:55 | **4 h sin ningún commit**: el paquete de HERRAMIENTAS «zona por bloques» (1004237), antes que el código de la app |
| 10:55 | 1004237 no se puede subir solo: gancho_bash (B2) cuenta `tests/sim` como código y niega el push; `subir.js` (B27) niega revisarlo sin la app |
| 10:55–12:53 | Se le junta «deslizar» (app) y se corre la zona local (~300 pruebas, ~2 h) |
| 12:54 | `subir.js revisar` → #3303 |
| 13:30 | #3303 ROJO (big.js paso 4). Nadie revierte en 30 min (REVISION paso 3.4) |
| 13:57 | La sesión cierra por contexto; relevo. 14:05 la revisora nueva empieza |

## Causas raíz (no una, cuatro, y se suman)
1. **La zona local es más lenta que el CI.** Una línea en una función «caliente» elige ~300 pruebas = ~2 h en un contenedor; el CI corre
   TODAS en ~38 min en 4 máquinas. La comprobación previa duplica el CI y lo triplica en tiempo.
2. **Herramientas antes que la app** (contra REVISION «Cadencia» 2) y **sin salida propia**: lo que no toca la app no tiene camino para
   publicarse solo (contradicción B2/B27), así que se ata a un paquete de la app y queda preso de su rojo.
3. **El tope de 3 h es solo un aviso** (B9 avisa; nada obliga a sacar la APK). A las 08:31 nadie avisó ni cambió de plan.
4. **Inestables sin causa:** el paso 4 de big.js ya falló en #3277 (variante L2CAP) y se dio por inestable. Volvió en #3303.
   Causa medida hoy: al volver el Wi-Fi, `route()` elige L2CAP al momento y 24 MB a ~100 KB/s no caben en 240 s. La raíz de la app: un
   archivo grande no se pasa al camino rápido cuando vuelve a mitad del envío.

## Arreglos (de más robusto a parche)
A. **Zona con presupuesto de tiempo (B1):** `zona.js` corre lo cambiado + sus contrapruebas + las más rápidas que ejecutan la función,
   **tope 15 min**; si el mapa pide más, para ahí y lo demás lo corre el CI de `rev/*` (que ya corre TODO; NEXOCHAT sigue con cero
   rojos porque solo se publica lo verde en `rev/*`). Archivos: `zona.js`, `prepush.js`, `zona_mapa.js`.
B. **Herramientas con salida propia (B2/B27):** `gancho_bash.js` usa `es_app.js`: lo que no toca la app sube con `[skip ci]` tras su
   zona, sin APK, sin atarse a ningún paquete de la app.
C. **Tope de 3 h que obliga (B9 → bloqueo):** pasadas 3 h desde la última APK verde, `gancho_bash.js` niega todo commit que no sea de
   la app ya lista, un arreglo del rojo o un `git revert`, y `gancho_stop.js` no deja cerrar el turno sin una revisión en curso. Con
   código de la app listo a las 2 h: `subir.js revisar` con lo que esté verde (ya escrito; ahora forzado).
D. **Rojo forzado (paso 3.4):** a los 30 min de un `rev/*` rojo sin otro `revisar` en curso, `gancho_bash.js` solo deja: el arreglo, o
   `git revert` del commit culpable y `revisar` del resto. Si la roja también falla sobre NEXOCHAT (no es del paquete), su arreglo de raíz
   pasa delante de todo y el paquete espera encima (sin rehacerlo).
E. **Relevo sin perder tiempo:** cerrar por contexto con un rojo abierto exige dejar en el TRASPASO la causa medida o el revert hecho
   (`gancho_stop.js`): el 11-12 el relevo se comió 30 min sin que nadie actuara.
F. **Inestable = causa en ≤ 24 h:** una prueba que sale «≈ INESTABLE» o roja 2 veces en 7 días entra a la Cola con su causa escrita
   (R4 ya lo dice; `inestables.js` la pone arriba de la Cola, no al final).
G. **App (paquete siguiente):** archivo grande por L2CAP → al volver el Wi-Fi a mitad del envío, se pasa a él y reanuda desde lo ya
   recibido. Roja antes: big.js sin el parche de la prueba de hoy.

## Vigilancia
La revisora mira cada 30 min (send_later): horas desde la última APK verde, rojos con su edad, y si A–F se cumplen; al pasar 2 h sin APK
le pide a la sesión de trabajo el plan para salir antes de las 3 h, y a las 3 h avisa al dueño con la causa.

## Retrasos nuevos de la tarde (11-12, revisora) y arreglo permanente
| Hora | Hecho |
|---|---|
| 14:19 | Sale `rev/2185d4c` (#3304) con el parche de big.js. A la sesión de trabajo le niegan `send_later` (límite de linaje 8): vigila con un proceso en segundo plano |
| 14:20 | El dueño abre otra sesión que toma el relevo; la anterior se archiva y su vigilancia muere con ella |
| 14:52 | #3304 ROJO en otra prueba: «todo NEXO cercano sale AL INSTANTE en Agregar» (3012), filas en 1,6 s (tope 1,5) y nombres que faltan a los 6 s. Nadie lo ve hasta las 14:58 (pregunta del dueño) |

H. **La vigilancia de un CI no puede vivir en la sesión que se va.** Causa: el proceso de espera en segundo plano y el `send_later` son
   de la sesión; al relevarla o archivarla, el CI queda huérfano, y el límite de linaje (8 sesiones encadenadas con `create_session`) les
   quita el `send_later` justo a las últimas. Arreglo: (1) la revisora programa su vuelta **a la hora en que termina cada `rev/*`**
   (≈ 38 min tras el push), no cada 30 min fijos, y avisa a la sesión de trabajo en cuanto sale el rojo, con la roja y su dato;
   (2) `gancho_stop.js` no deja archivar ni relevar con un `rev/*` en curso sin escribir en el TRASPASO su run y la hora en que termina;
   (3) si el linaje niega `send_later`, el aviso del CI lo programa la revisora (linaje propio).
I. **Rojo en una prueba que no es del paquete.** Primero se corre esa prueba sobre NEXOCHAT (3302): si falla igual, no es del paquete →
   va con su causa a la Cola (F) y su arreglo de raíz pasa delante (D); si solo falla con el paquete, es regresión y se arregla o se
   revierte en ≤ 30 min. Una prueba de tiempos que queda a 0,1 s de su tope es en sí una causa: se mide en 10 corridas y, si oscila,
   se arregla la app para que tenga margen; nunca se afloja el tope.
