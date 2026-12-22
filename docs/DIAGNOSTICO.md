# Diagnóstico — documento vivo (qué trae, cómo llega a Claude y qué se revisa)

> **Estado del documento:** VIGENTE · tipo: referencia + plan · al día 04-12 · índice: `docs/INDICE.md`
> Reglas de qué revisar, conteo y tiempos de conexión: `docs/ESTANDAR.md` §7. Plan del diagnóstico de TRANSPORTE (cuadre por
> contacto, pérdidas comprobadas, archivos, calidad de caminos; hecho §1–§4, falta §5 resto y §6): `docs/DIAG_TRANSPORTE_PLAN.md`
> (se queda en su sitio: el código lo nombra). Registro de diagnósticos de personas reales: solo en el privado.
> **Dueño 09-12:** el diagnóstico automático sale SIEMPRE, también si el corte lo causa la propia red del usuario («captar las fallas
> es lo importante, venga de donde venga»).

## 1. Canal directo de diagnósticos a Claude (build 2993; original en `docs/historial/CANAL_DIAGNOSTICO.md`)
Pedido del dueño (10-11): «que los diagnósticos lleguen a Claude directamente, por tiempo, sin copiar y pegar». Visto bueno del dueño a la llave
aparte: «lo de las llaves está bien, estamos en fase de testeo».

### Cómo funciona
1. Cuando la app manda un diagnóstico automático (síntoma: zombi, reintentos, pendiente viejo, error de código) o el resumen diario de uso, **además**
   lo cifra para una **llave de diagnóstico aparte** (no es la identidad del dueño) y lo publica en los 4 relés públicos que Nexbeat ya usa
   (`relay.damus.io`, `nos.lol`, `relay.primal.net`, `nostr.mom`). Mismo interruptor que el diagnóstico automático (Perfil → Ajustes): apagado = no sale nada.
2. Cada envío es un evento Nostr kind 1065 firmado con una clave de **un solo uso** (anónimo), con una etiqueta `nexo-diag-<huella de la pública>` y
   **caducidad de 7 días**. Contenido: base64( modo ‖ pública efímera ‖ nonce ‖ AES-256-GCM ), con ECDH secp256k1 + gzip. Ningún relé puede leerlo.
3. Una **tarea programada de Claude** (desde la 3020, **cada hora**; antes una vez al día) corre `node tools/diag_reader.cjs --json --hora-anterior`:
   baja los eventos de la hora de reloj anterior completa (cada uno se ve una sola vez, sin huecos ni repetidos), verifica id y firma, los
   **descifra con la mitad privada**, los pasa por `node tools/diag_analyze.cjs` (zona horaria, caminos por contacto, mensajes con problema,
   bucles, firmas conocidas con la build que las arregló) y deja un informe en su sesión (nunca en GitHub). Aviso al teléfono del dueño
   **solo** si el analizador dice `AVISAR: sí` (una firma ya arreglada que REAPARECE en una build igual o más nueva, o un error de código) o
   si el informe encuentra algo nuevo y grave. Los arreglos se hacen en la sesión principal, con su prueba en `tests/sim`.

### Qué trae cada diagnóstico (3020)
- Sección **ESTADO** arriba: zona horaria; teléfono (pantalla, batería, ahorro, Doze, optimización de batería, red, punto de acceso,
  relés); por contacto (solo «…» + 4 últimos del Nexbeat ID): camino actual, enlace Bluetooth y su MTU, internet (Wi-Fi/datos, última vez
  oído), Wi-Fi local, si se le busca, espera de reenvío y **su build** (la dice en su kx); **línea de tiempo** de los mensajes propios
  recientes (cada estado con su hora y camino; «[LENTO]» si tardó más de 2 min habiendo camino).
- Líneas repetidas **compactadas** («↳ ×N más iguales hasta HH:MM:SS»): un bucle se ve como bucle.
- Síntomas: zombi, reintentos, pendiente viejo, error de código y, desde la 3020, **reenvío sin fin**, **enlace que abre y cierra**,
  **búsqueda frenada**, **contacto duplicado**, **entrega lenta**.
- **Diagnóstico emparejado**: si el síntoma nombra a un contacto con camino ahora, se le pide el suyo (mensaje oculto cifrado); él lo
  manda («par:<síntoma>») **solo si tiene su interruptor encendido** y con sus propios límites.
- Límites: uno cada 10 min, 30 por día, el mismo síntoma cada 2 h (antes 2 h / 3 / 24 h).
4. Sin internet o sin relé abierto el evento queda en una cola de 3 en el teléfono y se reintenta al volver a la app y cada minuto un rato.

### Qué contiene y qué no
Lo mismo que ya recibe el desarrollador: el texto de «Perfil → Copiar diagnóstico» (registro de la app, IDs y direcciones de los contactos que salen en
el registro, versión) y el resumen diario (solo contadores). **Nunca el contenido de los mensajes.** Está explicado en Perfil → Ajustes → Diagnóstico automático.

### La llave
- **Pública** (va dentro de la app, `src/ui/diag_channel.js`, `DIAG_CHANNEL_PUB`): `03e28bb18b3ce6f1a0c1748b590f8ae73c6d409fe41f1eb660d236b5761f26ef5f`
  (etiqueta `nexo-diag-54dbe395696dabea`).
- **Privada**: archivo de 65 bytes que generó `tools/diag_keygen.cjs`; **no está en el repositorio ni en la app**. Solo la usa la tarea de Claude, desde la
  variable de entorno `NEXO_DIAG_PRIV` de su entorno. Si se pierde o se filtra: se genera otra pareja con `diag_keygen.cjs`, se cambia la pública en la app
  (una build nueva) y la variable; lo que ya esté publicado con la anterior caduca solo a los 7 días.

### Pasos del dueño (una sola vez)
1. (Hecho) Permitir en la red del entorno de Claude los 4 relés.
2. Guardar la llave privada como **variable de entorno `NEXO_DIAG_PRIV`** del entorno de Claude (menú del entorno en la barra del título de la sesión →
   Edit → variables de entorno): el valor es el contenido del archivo `diag_private_key.txt` que Claude dejó en la carpeta temporal de la sesión; después se
   borra ese archivo. (Claude no puede poner secretos por sí mismo ni se pegan en el chat.)
3. Decirle a Claude «listo»: se prueba con un diagnóstico real de un teléfono con la build 2993 o más nueva. La tarea (cada hora desde la 3020) ya está creada.

### Archivos
`src/ui/diag_channel.js` (app) · `src/ui/diag_state.js` (ESTADO, línea de tiempo, compactación; 3020) · `src/ui/autodiag.js` (síntomas,
límites, emparejado) · `tools/diag_keygen.cjs` · `tools/diag_reader.cjs` · `tools/diag_analyze.cjs` (3020) · pruebas `tests/sim/diagchannel.js`,
`tests/sim/diagplus.js`, `tests/sim/diaganalyze.js`.

## 2. Diagnóstico v2 — DISEÑO (04-12; se construye junto con el mando único, 06-12)
**Para quién y para qué (dueño 04-12):** el diagnóstico es SOLO para Claude (el dueño no lo lee): datos para hallar la causa raíz con
los menos tokens posibles; nada «para el dueño». Su contenido se decide por «¿qué estamos resolviendo ahora?» y se rehace al cambiar de
etapa. Hoy: conexiones, envíos, escáner, cambio de red/camino, cambio de servidor, sincronización y diálogo entre los dos teléfonos.
**Por qué con el mando único y no antes:** el mando único (`elegir()`) será el ÚNICO sitio que decide y mueve el cambio de camino y de
servidor; los eventos deben salir de ahí. Hecho antes sobre el código repartido, se rehace el domingo.
**Construido 06-12 (rama):** formato en `src/core/ruta/diag_v2.js` (`linea`, hora de México, `ctc=…xxxx`); primer evento `CAMB`
(`… CAMB ctc=…bbbb cam=NET de=BT tipo=text causa=calidad|error:X|caida|mejor|listo sit=S3`), desde el mando (`ble_startup._rutaCamb`),
una línea por cambio de decisión, no por consulta. El síntoma «cambio_camino» ya no salta el primer minuto tras agregar un contacto mientras sus caminos solo suben; una bajada (Wi-Fi → Bluetooth) sí
(sus caminos van subiendo). Falta: el resto de eventos (ENL, SRV, MSG, DLG, SYNC, ANOM), el contexto inicial y el analizador.

### 2.1 Formato
- Una línea por evento, campos fijos y cortos: `HH:MM:SS.mmm TIPO ctc=…xxxx cam=BT|WL|WD|NET|JUMP|GW srv=… <campos> causa=…`
  (hora de México, contacto con 4 últimos del Nexbeat ID). Sin texto libre: el código del evento dice qué pasó.
- Contexto UNA vez al inicio (no repetido): build, teléfono/Android, ajustes que estorban (batería, Doze, permisos, avisos), red
  (Wi-Fi/datos, señal en dBm), servidores/relés configurados.
- Ventana por EVENTOS, no por 30 min: con líneas cortas cabe más tiempo. Registro crudo SOLO ±N líneas alrededor de cada anomalía
  (para la falla que nadie previó y aún no tiene evento).

### 2.2 Qué eventos
| Zona | Evento | Campos clave |
|---|---|---|
| Enlace | `ENL+` / `ENL-` | camino, contacto, causa de caída, duración que estuvo arriba |
| Calidad | `CAL` (solo al cambiar de rango) | rango bueno/intermedio/malo, RTT, pérdida, señal |
| Escáner | `SCAN` inicio/fin | modo, duración, hallados (contacto + RSSI), por qué arrancó/paró |
| Cambio de camino | `CAMB` | de→a, causa medida, quién lo pidió (yo/él), hueco sin camino (ms), mensajes en vuelo |
| Cambio de servidor | `SRV` | de→a, causa (caída, lento, rechazo), tiempo hasta reconectar |
| Mensaje | `MSG` | id corto, camino, intento n, confirmación sí/no, ms hasta confirmar |
| Archivo (HECHO 06-12, M1 multimedia) | `ARCH` | `ev=ini` (tam) · `pct` cada 10 % · `para` con `causa=caida\|calla\|dormido\|puente\|reintentos\|camino_no\|wd_fallo\|sin_avance` (60 s quieto sin causa) · `sigue` (desde %, parado s) · `camb` de→a a mitad · `fin` (dur, paradas, cambios) · `falla`; el cuadre añade «se quedó en X % por …» / «se paró en X % por …; terminó por …» (`src/core/ruta/etapas_archivo.js`, prueba `etapasarchivo.js`) |
| Diálogo | `DLG>` / `DLG<` | tipo (estado, aviso de intermedio, propuesta, acepto/rechazo, listo, cambio hecho), camino/servidor anunciado, id de la ronda |
| Sincronización | `SYNC` | al reconectar: qué dice tener cada uno (último enviado/recibido por id), diferencias, qué se reenvió, duplicados descartados, ms hasta cuadrar |
| Anomalía | `ANOM` | marcada por la app sola (ver 2.3), con su ventana de crudo |

### 2.3 Anomalías que la app marca sola
Mensaje sin confirmación > X con camino arriba · duplicado recibido · hueco sin ningún camino > X · enlace que sube y baja (bucle) ·
ronda de diálogo sin respuesta o con respuestas cruzadas (los dos proponen a la vez) · los dos teléfonos creen estar en caminos/servidores
distintos · sincronización que no cuadra (faltan ids tras cuadrar) · escáner que no arranca o no encuentra a un contacto con enlace previo.

### 2.4 Cómo se evalúa si funciona (lo que Claude mira)
- **Diálogo:** cada ronda tiene id; en el emparejado se cruzan `DLG>` de uno con `DLG<` del otro: ¿llegó?, ¿cuánto tardó?, ¿acabaron los
  dos en el mismo camino/servidor? Una ronda sin cierre = falla del protocolo, no de la red.
- **Sincronización:** el `SYNC` de ambos debe coincidir (lo que A cree que B tiene = lo que B dice tener). Si no coincide, ahí está la causa.
- **Cambio de camino:** hueco y mensajes en vuelo: ¿se perdió o duplicó alguno en el cambio?
- **Analizador (`tools/diag_analyze.cjs`):** se amplía para cruzar los dos diagnósticos del emparejado por id de ronda y de mensaje y
  dar primero las anomalías; el crudo solo se abre si el analizador no basta.

### 2.5 Tiempos por etapa (dueño 04-12: «ver dónde se atrasan las cosas»)
Hoy se mide el TOTAL (conexión lista por camino, entrega hasta ✓✓, Bluetooth conectado → listo; `tools/tiempos_conexion.cjs`), pero no
en qué paso se va el tiempo. **Se mide por ETAPAS de cada flujo, no cada función:** medir todo mete ruido y costo (también en batería)
y no dice más. Cada flujo lleva un id y marca sus etapas; al cerrar escribe UNA línea `T flujo id total=… e1=… e2=…` (ms por etapa).
| Flujo | Etapas |
|---|---|
| Conexión | arranca escáner → encontrado → conectar → enlace → intercambio de llaves (kx) → listo |
| Envío | encolado → camino elegido → enviado → confirmación (ack) → ✓✓ |
| Cambio de camino | detecta malo/intermedio → aviso/propuesta → respuesta del otro → camino nuevo listo → primer mensaje por él |
| Cambio de servidor | detecta caída/lento → elige otro → conecta → suscrito → primer evento recibido |
| Sincronización | reconecta → intercambio de «qué tengo» → reenvíos → cuadrado |
| Arranque de la app | abrir → registros leídos → caminos arriba → primer contacto listo |
- Si un flujo pasa su umbral (o falla a la mitad), se marca `ANOM lento` con la etapa culpable: el analizador dice «lento en kx», no solo «lento».
- `tiempos_conexion.cjs` se amplía para guardar las etapas por build: así se ve qué etapa empeora o mejora con cada APK y se ataca la lenta.
- Cuando una etapa sea el cuello de botella, se le añade detalle fino SOLO a ella (y se quita al arreglarla): el diagnóstico se ajusta
  a lo que se está mejorando, como manda el §2.
