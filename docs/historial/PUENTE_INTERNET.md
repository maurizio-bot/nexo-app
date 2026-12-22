# Puente a internet por un Nexbeat cercano (idea del dueño, 13-11)

## La idea (palabras del dueño)
«Mando un mensaje y no tengo internet: sale por Bluetooth a alguien cercano que sí tiene, ese lo sube al buzón y le
llega a mi contacto; la respuesta vuelve por la misma ruta». Solo mensajes: nada de llamadas ni videollamadas.

Y la red: «si el teléfono que hizo de puente ya no está para el regreso, ya no me van a encontrar; hay que rastrear al
menos dos opciones más». La triangulación por ubicación quedó descartada (decisión 13-11, con el dueño):
- no ayuda a entregar: hace falta alguien a pocos metros, y eso ya lo dice el Bluetooth;
- habría que mandar la ubicación a teléfonos ajenos;
- Nexbeat declara a Google que no usa el Bluetooth para ubicar (`neverForLocation` en el manifiesto).

## Cómo quedó (parte 1, build 3036)
- **El teléfono sin internet (A) usa al vecino con internet (B) como si fuera un relé más.**
  - Para `net_link.js` es una conexión de relé «virtual» (clave `gw:<nexoId de B>`). Su «socket» manda cada frame
    NIP-01 por Bluetooth (o Wi-Fi local) a B.
  - B abre su propia conexión a uno de SUS relés y pasa los frames en los dos sentidos (`src/net/gw_link.js`).
- **Todo lo demás sigue igual por encima:**
  - el sobre va cifrado para el contacto (B no lo puede leer);
  - el ✓ es «un relé lo guardó» y el ✓✓ vuelve cuando lo confirma el contacto;
  - el saludo dice «en línea»;
  - el «toque» que despierta al contacto también lo pide el puente.
- **Hasta 3 puentes a la vez**, cada uno a un relé distinto si se puede. Así el mensaje queda en más de un relé.
- **«Recoge lo mío»:** la respuesta queda en MI buzón de los relés, no en el puente. Cualquier Nexbeat con internet que
  esté cerca me la baja, porque la suscripción a mis etiquetas va por él. Si el puente de la ida se fue, otro la recoge.
- **Un contacto con Bluetooth directo listo** sigue yendo por su Bluetooth, no «por internet» a través del Bluetooth de
  otro (`canReach` en modo puente).
- **Por el puente no pasan fotos ni archivos** (`net.gwOnly()`: `filesOk` y `mailboxFilesOk` dan no). Quedan ⏳ hasta
  tener internet propio o un camino directo.
- **Vuelve el internet propio** (5 s seguidos): se sueltan los puentes.

## Límites del que presta
- **Qué deja pasar** (`gwAllowUp`):
  - solo eventos de mensajes privados (kind 1059), firmados y de tamaño de texto;
  - su suscripción (kinds 1059 y `#p`);
  - la comprobación de relé, AUTH (NIP-42) y CLOSE.
  - Nada de «tráeme todo» ni del buzón de archivos.
- **Topes:** 40 eventos por minuto por sesión, 1500 por día por teléfono, 4 sesiones a la vez y una por teléfono. Una
  sesión se cierra a los 10 min sin actividad.
- **Cuándo no presta:** solo con la batería baja (regla de Jump). **Sin interruptor** (dueño 13-11: «si alguien escoge
  Nexbeat es para estar comunicado, no para romper esa red»): todo Nexbeat con internet presta el suyo, con estos topes.
- **Cuándo funciona:** el que presta tiene que tener la app viva (a la vista o en segundo plano sin congelar). Con la
  app congelada no contesta y A suelta ese puente. El nativo ignora estos paquetes (`BgInbox` → IGNORE).

## Paquetes (`{v:1, type:'ig', op, from, s, …}`)
| De A a B | De B a A |
|---|---|
| `q` ¿me prestas internet? | `a` sí (u: relés que uso) / no (u: []) |
| `o` abre la sesión s con el relé u | `k` abierta (ok:1) / no (ok:0) |
| `f` frame para el relé (d) | `e` frame del relé (d) |
| `c` cierra la sesión | `x` la sesión se cerró |
| `w` «toque» FCM al token t | — |

## Prueba
`tests/sim/puente.js`, con cuatro teléfonos: A sin internet; B1 y B2 cerca y con internet; C lejos, solo con internet.
Comprueba:
- el filtro;
- que A tenga 2 puentes;
- que B2 (Bluetooth directo) no vaya «por internet»;
- A → C con ✓✓;
- C → A;
- que, si B1 se va, siga por B2 en los dos sentidos;
- que los puentes no ven los textos ni pasan archivos.

Contraprueba con la build 3035: nada llega.

## Parte 2 (3043): el regreso cuando el puente de la ida ya se fue
La pregunta del dueño: «si el teléfono que hace de puente ya no está para el regreso, ya no me van a encontrar».

Lo que se vio al probarlo (contraprueba con la 3042):
- **La ida ya funcionaba con desconocidos.** Al mandar sin internet, Jump busca camino y se conecta «de paso» con
  los Nexbeat cercanos (aunque no sean contactos); la parte 1 les pregunta si tienen internet y el texto sale.
- **El regreso no.** Si ese puente se iba y yo no tenía nada pendiente, nadie buscaba otro: la respuesta se quedaba
  en MI buzón de los relés hasta que yo volviera a mandar algo.

Qué hace la 3043 (`gw_link.js`, `_seekStrangers`): sin internet propio y sin ningún vecino conectado que preste el
suyo, se prueba con Nexbeat desconocidos cercanos (los 2 de mejor señal; si no hay nadie visto en el último minuto,
escanea primero):
- cada 30 s si hay algo mío esperando (Jump buscó camino para un mensaje mío hace menos de 3 min);
- cada minuto durante 30 min después de usar un puente (espero respuestas);
- cada 10 min si no (para recoger lo mío sin gastar radio en un apagón general, donde nadie tiene internet).

Por teléfono rige además la espera por fallos de Jump (1, 2, 4… hasta 15 min con uno que no conecta; nada a −90 dBm
o peor). La conexión de paso que hace de puente no se cierra por falta de uso mientras presta internet.

Prueba `puente2.js`: A sin internet ni contactos cerca; sin nada pendiente no toca a nadie; manda y sale por un
desconocido S; S se va, C contesta y otro desconocido T que pasa cerca le recoge la respuesta (15 s). Contraprueba
3042: la respuesta sin S no llega.

**Se deja (por ahora) «puentes que GUARDAN la respuesta»:** con «recoge lo mío» por cualquier puente, la respuesta
ya espera en los relés (cifrada, solo para mí) y la recoge cualquier Nexbeat con internet que pase cerca. Guardarla
además en el teléfono del puente solo ayudaría si ese mismo teléfono me vuelve a ver SIN internet, y obliga a
que los puentes guarden mensajes ajenos. Se retoma si las pruebas del dueño lo piden.

## Parte 3 (3047): fotos pequeñas por el puente e indicador «por puente»
- **Fotos y notas de voz pequeñas** (hasta `GW_FILE_MAX_B64` = 400 000 caracteres en base64, ≈ 300 KB: una foto del chat ya
  comprimida pesa ~30–150 KB) salen por el puente, tanto al buzón de archivos (contacto ausente: trozos `BLOB_KIND` 1064)
  como en directo a un contacto en línea. Vídeos y archivos grandes quedan ⏳ hasta tener internet propio, **sin leerse del
  disco en cada vuelta** del reenvío de pendientes (antes: 1 MB leído cada ~20 s y la burbuja de vuelta a «enviando»).
- **Bajar** una foto por el puente: se pueden pedir hasta 16 trozos por id (`FETCH_BATCH`); nunca «tráeme todo».
- **Tope de bytes del que presta**: todo lo que sube y lo que baja de más de 4 KB cuenta para el teléfono que pide: 2 MB por
  hora y 10 MB por día (un texto no cuenta). Al pasarse, el puente contesta «rechazado» y lo de A queda ⏳.
- **Indicador**: el subtítulo del chat dice «En línea · (internet) · por puente» mientras A sale por un puente.
- Prueba `puente3.js` (contraprueba 3046: el filtro, la foto de A y el subtítulo fallan; la foto de C a A ya llegaba).

## Parte 4 (3050): Bluetooth/Wi-Fi Direct también en el puente, con cambio ágil
Pedido del dueño (13-11): «el cambio de Bluetooth/Wi-Fi Direct también al puente Bluetooth/internet, y que el cambio sea ágil».
- **Qué va por dónde**: los textos siguen por Bluetooth (montar Wi-Fi Direct cuesta ~5 s; un texto tarda menos que eso). Lo
  pesado —los trozos del buzón de archivos de una foto, vídeo o archivo— va al puente en **un paquete por Wi-Fi Direct**
  (hasta 24 trozos, ~1,3 MB) y el puente los mete en la sesión del relé de A como si hubieran llegado por Bluetooth (mismos
  filtros y topes; las confirmaciones vuelven por el camino de siempre). Al **bajar**, A pide hasta 48 trozos marcados «por
  Wi-Fi Direct»; el puente junta lo que llega del relé hasta el EOSE (máx. 20 s) y se lo da a A en un paquete.
- **Cuándo**: los dos con Wi-Fi Direct y permiso ya concedido (al que presta nunca se le pide nada: anuncia `wd:1` en su «sí»
  solo si ya lo tiene) y el Wi-Fi encendido. Con el puente **en Wi-Fi** (no gasta sus datos) el tope por adjunto sube a 5 MB
  (lo que admite el buzón de archivos) y el tope de bytes a 20 MB/h y 100 MB/día; con datos móviles siguen 2 MB/h y 10 MB/día
  y solo fotos pequeñas.
- **Cambio ágil**: si el otro no monta el grupo en 8 s o unirse falla, **ese mismo paquete sigue por Bluetooth al instante** y
  con ese teléfono no se vuelve a probar Wi-Fi Direct en 2 min (sin esperas en cada envío; luego se vuelve a intentar). Si el
  otro está ocupado con otra transferencia, un reintento a los 2,5 s y si no, Bluetooth.
- **Sin internet propio o con el contacto por un puente**, una foto/archivo a un contacto en línea va por el buzón de archivos
  (no trozo a trozo como mensajes): el saludo lleva `g:1` («estoy por un puente»).
- **Bluetooth más firme** (también para la parte 3): el puente manda por Bluetooth en orden y, con la cola de radio llena,
  espera y sigue (antes: 3 reintentos en 1 s y el trozo se perdía; el EOSE podía adelantarse a los trozos). Las esperas de
  subida/bajada por el puente cuentan «sin progreso», no un tope fijo (por Bluetooth un trozo son ~3 s de radio).
- Medido en el simulador (`puente4.js`): 2 MB de A a C en 16 s (3 paquetes por Wi-Fi Direct; por Bluetooth serían ~2 min);
  1,5 MB de C a A en 7 s (1 paquete); con Wi-Fi Direct roto, 600 KB por Bluetooth en 48 s y lo siguiente sin intentarlo.
  `puente3.js` paso 7: 290 KB de C a A por Bluetooth en 22 s y 885 KB del que presta (3049: 60 s y 2046 KB).
- Diagnóstico: `[GW] Wi-Fi Direct al puente …: N trozo(s), X KB en Y s`, `[GW] Wi-Fi Direct con … no funcionó (…): lo pesado
  por Bluetooth 2 min`, `[WIFI-DIRECT] Paquete del puente …`.

## Falta
- Probarlo en teléfonos reales (Wi-Fi Direct con el que presta conectado a su Wi-Fi a la vez: la mayoría de los Android lo
  permite; si alguno no, se verá «no funcionó» en el diagnóstico y todo sigue por Bluetooth).
- Cambiar la etiqueta del buzón cada cierto tiempo, para que un puente no sepa qué buzón es de quién.
