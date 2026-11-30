# PLAN DE LA NOCHE 29-11 (Fable) — de las 02:00 a las ~07:00 México: APK lista cuando el dueño despierte

Escrito por Opus el 28-11 a las 22:30 México con el dueño. El dueño DUERME: no hay a quién preguntar. Lo que sea decisión suya se
deja apuntado para la mañana y se sigue con lo demás. Hora SIEMPRE de México.

## Meta (una sola)
Que a las **07:00** esté publicada UNA APK que el dueño pueda probar al despertar, con: (a) lo de la tarde del 28-11 ya hecho (lista
abajo) y (b) lo que Fable termine de los arreglos de internet/diagnóstico, SIN romper nada. Mejor una APK con menos y en verde que
una con todo y en rojo.

## Reloj (el CI tarda ~90 min: es lo que manda)
| Hora | Qué |
|---|---|
| 02:00–02:45 | **Análisis propio** (la INSTRUCCIÓN DEL DUEÑO PARA FABLE del TRASPASO de `ESTADO.md`: 6 pasos, máx. 10 problemas). Escribirlo en `docs/REVISION_FABLE_29-11.md`. Corto: es para decidir, no un libro. |
| 02:45–03:15 | Reescribir lo necesario del contrato (sección F → decisiones) y del plan BLE. Solo lo que se va a programar esta noche queda «decidido»; lo demás queda como opción. |
| 03:15–04:45 | **Programar** (lista de abajo, en orden; lo que no cabe, se queda). |
| 04:45–05:15 | Batería COMPLETA local (`node tests/sim/ci.js tests/sim/builds/wip` + `gradle test` en `tests/kotlin`). Todo verde salvo `fotocalidad.js` (falla aquí por falta de internet). |
| **05:15 a más tardar** | **Subir a NEXOCHAT** (genera la APK; ~90 min) con NOVEDADES.md al día. |
| ~06:45 | Revisar el CI. Si falla: arreglar y volver a subir solo si da tiempo; si no, dejar el diagnóstico escrito para la mañana. |
| 07:00 | TRASPASO al día y mensaje corto al dueño (hora de México, qué probar). |

**Regla de corte:** si a las 04:45 algo de la lista no está en verde, se QUITA de esta APK (se deja en la rama) y se sube lo que sí.
No se cancela un CI en curso por meter algo más (lección 3151/3152).

## Lo que YA está hecho y YA va en una APK (dueño 28-11 23:30: «súbela con todos los arreglos para que Fable se enfoque en una base ya lista»)
Subido a NEXOCHAT hacia las 23:40 (CI ~90 min, termina ~01:15). **Lo primero que hace Fable: revisar que ese CI terminó en verde.** Si
falló, arreglar ESO primero (es la base). La APK de Fable será la siguiente, solo con lo suyo.
- «Agregar contactos» rehecho: 3 tarjetas (Cerca de ti / Invitar con un enlace con iconos de WhatsApp y TikTok / Con su Nexbeat ID).
- Guía de bienvenida: tocar para pasar (izquierda = anterior; centro/derecha = siguiente) y sin «Siguiente/Atrás».
- Burbujas juntas que respetan la respuesta del otro dentro de los 5 s.
- Pantallas que se abrían TAPADAS: Agradecimientos, novedades de la actualización, aviso de permisos, aviso de Estados.
- Revisión global de capas en TODAS las pruebas (`tests/sim/capas_guard.js`).
- Política con el correo publicada en la web.

## Qué programar esta noche (en este orden; cada uno con su prueba que falle antes y pase después)
1. **DIAGNÓSTICOS COMPLETOS, la parte que hace falta para entender internet** (pedido del dueño 28-11): en el diagnóstico, cada relé
   en pausa con tipo, el TEXTO del «no», cuándo y hasta cuándo; a quién iba cada mensaje (grupos: «grupo X», nunca «?»); tipo de red e
   intensidad de señal si Android la da. PORQUÉ: el 28-11 no se pudo saber por qué el S24 tuvo los relés 4 h en pausa.
2. **Relés todos en pausa (C1 / F1):** lo ligero (texto, ✓✓, saludo) no espera 6 h: sondeo con un sobre chico cada 10–15 min; el
   saludo con «dónde leo» sale por otros caminos. Unificar `tipoLimite` y `motivos.deRele`. Escenario: pausa `policy` 6 h en todos.
3. **«Dónde leo» que no se renueva (G1 / F4):** re-anunciar al cambiar el conjunto, a todos; contador de versión en vez de la hora.
4. **Puente «relé desconocido» (G2 / F5):** el puente acepta cualquier relé de su oferta vigente o contesta con su lista nueva.
5. **FOTOS EN ALTA CALIDAD (pedido del dueño 28-11 23:35, «quiero que la suba y la pueda subir de buena calidad… y al pulsarla verla a
   pantalla completa, sin distorsionar y de buena calidad, cosa que en este momento no está pasando»).** Lo que se sabe (Opus):
   - Foto de PERFIL: `avatar_crop.js` la deja en **384 px** y ≤ 60 000 caracteres (`OUT_MAX_LEN`; el mismo tope `MAX_LEN` en `avatar.js` y
     `PH_MAX` en `group_admin.js` para foto de grupo). Al verla en grande se estira una imagen de 384 px → borrosa; revisar además que el
     visor use `object-fit: contain` (sin estirar ni recortar) y fondo negro.
   - ESTADOS: foto a 1600 px JPEG 0,85 (`estados.js` `IMG_DIM`) — razonable; comprobar que el visor no la reduzca ni la deforme.
   - Propuesta (a confirmar por Fable): dos versiones de la foto de perfil/grupo — la CHICA de hoy (384 px) para listas, avisos y
     Bluetooth, y una GRANDE (p. ej. 1080 px, JPEG ~0,85, ~150–300 KB) que viaja como archivo por el camino rápido (Wi-Fi/WD/buzón de
     internet) o se pide al tocarla; el visor enseña la chica al instante y cambia a la grande cuando llega. Con su prueba (Chromium:
     tamaño real de la imagen en el visor ≥ 1000 px y proporción intacta).
   - Si no da tiempo esta noche: dejar el diagnóstico y el diseño escritos (`docs/FOTOS_CALIDAD_29-11.md`) y programarlo mañana.
6. Si sobra tiempo: **DORMIDO sin reenviar cada 60 s** (G3 / F7: toque y esperar con espera creciente).

NO esta noche (son grandes o necesitan al dueño): juntar textos (F8), MTU 23 / L2CAP / Wi-Fi Direct automático (F2, fase 2), Wi-Fi
apagado con un toque (F9), fase 2 completa de Bluetooth.

## Reglas que no se rompen
- Método: reproducir el fallo en `tests/sim`, corregir, confirmar con la batería, y solo entonces subir.
- No cerrar ni recortar caminos (principio del dueño). No tocar el cifrado más allá de lo necesario.
- Español en todo; horas de México; commits sin nombre de modelo.
- Contenedor nuevo: `npm ci` en la raíz y en `tests/sim`; Chromium: crear `/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/`
  con enlaces a `chromium_headless_shell-1243/chrome-headless-shell-linux64/*` y `headless_shell` → `chrome-headless-shell`.
  Kotlin: `gradle test` en `tests/kotlin` (no en android/). No reconstruir `builds/wip` mientras corre una batería (mezcla versiones).

## Para la mañana (lo que se le deja al dueño)
3–5 pruebas cortas de la APK, lo que quedó fuera y por qué, y las decisiones suyas que salieron del análisis.
