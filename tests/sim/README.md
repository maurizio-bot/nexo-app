# Simulador de dos teléfonos

Ejecuta el bundle web **real** de la APK en dos "teléfonos" (jsdom) unidos por `native_mock.js`,
una réplica de `plugins/nexo-ble/.../NexoBlePlugin.kt` (campos que lee cada método, troceo por MTU,
reensamblado JSON de `processReceivedChunk`, eventos y su orden).

```bash
cd tests/sim && npm install          # una vez (jsdom)
./build.sh            # compila el árbol de trabajo en builds/wip
node run.js builds/wip --content-fallback
node ci.js builds/wip                # las pruebas que corre GitHub antes de publicar (CI_ONLY=texto para algunas)
./build.sh 04960e2 && node run.js builds/04960e2   # comparar con otra versión
```

Escenario (todo por la interfaz: botones, input, menú de adjuntos):
1. A busca a B y lo añade; A abre el chat y envía un texto corto y uno largo (>180).
2. B abre el chat y responde; A envía otro con el chat de B abierto (debe llegar a "leído").
3. A envía un archivo (misma transferencia que las fotos).
4. B y A cierran y reabren el chat: el historial guardado debe mostrar todo con su estado.
5. B se aleja, A escribe, B vuelve: debe llegar una sola vez.
6. B se aleja, A escribe y **reinicia la app**, B vuelve: debe llegar y guardar su estado.

`perf.js` mide adjuntos: dos fotos (~60 KB base64), textos después y un PDF. Informa tiempos, piezas
enviadas, descartes de la cola nativa (500), escrituras a disco y lag del hilo. Opciones:
`--mtu=247`, `--mtu=23`, `--loss=0.03`, `--pdf-kb=400`, `--pace=15,15` (ms por escritura
servidor,cliente). Desde la 2693 el nativo envía la siguiente escritura cuando Android confirma la
anterior (`onNotificationSent` / `onCharacteristicWrite`); `--pace` modela cuánto tarda la radio en
confirmar (15 ms ≈ buen enlace, 30 ms ≈ enlace lento). Cola de 500 como el nativo. También comprueba
el progreso visible ("○ N%" en A, "Recibiendo… N%" en B).

`lifecycle.js` reproduce "cierro/pongo en segundo plano la app de B, A escribe, B la reabre":
`node lifecycle.js builds/wip --retain --close-no-service --asymmetric --seq-b=500 --js-delay=6000`.
`--retain` = el nativo guarda los mensajes hasta que el JS escucha (como `notifyListeners(..., true)`),
`--close-no-service` = cierra la conexión cuando el otro no tiene servidor GATT, `--asymmetric` =
direcciones distintas al anunciar y al conectar (Android), `--js-delay` = lo que tarda el WebView en
arrancar. Sin `--retain` reproduce la pérdida de la 2691 (eventos sin oyente descartados).
`--io-delay=25` añade la latencia real de leer/guardar archivos por el bridge (sin ella el historial
nunca mostraba carreras).

`background.js` (desde la 2695): `--scenario=bg` (B en segundo plano, se cae el enlace, vuelve),
`--scenario=closed` (B cierra y reabre), `--scenario=repeat` (mismo texto varias veces). Opciones de
radio realista: `--io-delay=25`, `--rotate` (dirección nueva al reabrir), `--scan-miss=0.3`,
`--supervision=8000` (el otro tarda en notar la caída), `--a-bg` (A también oculta),
`--app-events` (Kotlin nuevo avisa onResume/onPause), `--no-m3` (A no vuelve a escribir),
`--off=660000` (11 min fuera). Con la app oculta, un escaneo sin filtro no da resultados.

La línea `RESULTADO` resume cada comprobación. Los logs de ambos teléfonos quedan en `last_logs_*.txt`.

Límites: no simula la radio real (alcance, interferencias, direcciones aleatorias de Android entre
escaneo y conexión), ni la cámara/canvas, ni el código Kotlin en sí (solo su comportamiento).

`contacts.js` (tres teléfonos): orden de la lista por último mensaje; `--churn` añade actividad de
radio (reconexiones) para comprobar que no salta. `video.js`: vídeo previa + HD automático con una
previa simulada (jsdom no tiene MediaRecorder); `--cut` corta el enlace a mitad del HD, `--restart-a`
cierra y reabre la app del emisor, `--orig-kb=2000 --preview-kb=140` tamaños.

`browser.js`: los dos teléfonos en **Chromium real** (Playwright, ya instalado en el contenedor) con la
radio simulada en Node (`native_mock.js` por un puente). Aquí sí funcionan `<video>`, canvas,
MediaRecorder, WebAudio y blob URLs: graba un clip real de 5 s, lo envía con la previa real, miniatura y
HD, y abre el visor varias veces contando los reproductores que quedan vivos (en Android cada uno retiene
un decodificador). Opciones: `--closed` (B cerrada al enviar), `--no-preview` (fuerza el plan B),
`--views=3`. `node browser.js builds/wip --closed`. Lo que NO cubre: el WebView de Android en sí
(decodificadores de hardware, H.264, AudioContext sin gesto): para eso, Perfil → Diagnóstico en el
teléfono.

`share.js` (tres teléfonos): A comparte el contacto C con B (botón contacto del menú de adjuntos); B
pulsa la tarjeta, C aparece parpadeando en su lista y B le escribe aunque nunca se habían conectado.
`--c-away`: C fuera de alcance al escribirle (el mensaje espera en cola y llega al encontrarlo).
Nota: las pruebas esperan hasta 40 s a emparejar (con mucha carga de CPU 10 s no bastaban) y
`background.js` avisa si no pudo emparejar en vez de dar un resultado engañoso.

Rendimiento (Chromium real, `pw_harness.js`): `stress.js` mide por fases (reposo, ráfaga, multi-chat,
fotos, vídeo, abrir historial grande) el lag del hilo de la interfaz, tareas largas, CPU (CDP) y
memoria, con la CPU frenada (`--cpu=4`, como un teléfono de gama media). `profile.js` da el tiempo
de CPU por función del receptor. Comparar builds: `./build.sh <commit>` y la misma prueba en cada una.

Cifrado de extremo a extremo (las pruebas jsdom usan el WebCrypto de Node: `installWebCrypto`):
`e2e.js` captura todo lo que pasa por la "radio" y comprueba que ningún contenido (texto corto, largo,
archivo, nombre y miniatura del vídeo) viaja en claro, que todo llega descifrado e intacto, que se
intercambian las claves y el aviso cuando B reinstala (clave nueva). `mixed.js builds/wip
--old=builds/<commit>`: actualización a medias (B con una build sin cifrado): lo de A espera sin salir en
claro, lo de B llega, y al actualizarse B llega lo pendiente. `resend.js`: un texto largo o archivo ya
entregado no se vuelve a enviar al reconectar ni al reiniciar la app; `--upgrade=builds/wip` arranca A
con otra build sobre los mismos archivos (limpieza de lo que dejó la anterior).

Protocolo 2 (como Signal, `src/vault/e2e_ratchet.js`): `node ratchet.js` prueba el módulo solo, sin la app
(varios teléfonos en el mismo proceso con su copia del módulo y su almacenamiento): primeros mensajes en
desorden, conversación, pérdidas, datos del sobre o cabecera manipulados, reinicio (repeticiones detectadas
sin caché), inicio simultáneo, relleno, archivo de 1,5 MB, número de seguridad, impostor con dos claves que
no echa la sesión buena, estado perdido del otro y el acuerdo poscuántico (ML-KEM: híbrido, build anterior,
firma falsa, rebaja rechazada, secreto alterado; necesita `.deps` con `@noble/post-quantum`). En la app, `e2e.js` comprueba además que todo sale como
E2, la repetición de un paquete capturado (mismo id u otro) no se muestra, el protocolo 1 de quien ya usa el
2 se descarta (y el mensaje llega después con el 2), el número de seguridad es igual en los dos teléfonos y
"Marcar como verificado". `mixed.js --old=builds/5f3a1ad` (2711, protocolo 1): A nueva habla el 1 con B; al
actualizarse B pasan los dos al 2.

`files.js`: botón archivo. El selector sigue vivo aunque se tarde >30 s en elegir, avisos (demasiado
grande, no se pudo leer), PDF con miniatura y páginas (el simulador imita `pdfThumbnail`), nombre del otro
teléfono mostrado como texto, el tipo llega, tocar la burbuja llama a `openFile` con el archivo idéntico,
APK sin tipo reconocida por la extensión, y nada viaja en claro.

`jump.js` (mensajes de varios saltos): `radio.block(a, b)` deja dos teléfonos fuera de alcance. A–B–C con
A y C sin verse: A escribe a C (corto, largo, foto); comprueba que llega, ✓ en B / ✓✓ de C / leído, que C
contesta, que B no lee ni muestra nada y la custodia (C se aleja cuando B ya tiene la foto). `--shared`:
A nunca vio a C (B le comparte el contacto). `--chain`: A–B–C–D, 3 saltos. `--stranger`: B no es contacto
de nadie (camino bajo demanda, conexiones de paso que se cierran solas, B sin chats ni contactos nuevos);
con `--low-battery` B está al 10 % y no debe hacer de puente hasta que se enchufa. `--direct-later`: la foto
queda en B sin camino y luego A y C quedan a alcance: A debe reenviarla directo. `--bridge-build=<dir>`: B
con otra build (p. ej. `builds/93dd9ad`, la 2728, sin remitente sellado). Remitente sellado: `puentes_ven_remitente`
(paquetes para el destino en los que el puente ve quién lo manda; debe quedar vacío salvo con un puente anterior),
`sobres_sellados_vistos` y `cola_en_B_tipos` (lo que queda en la cola del puente al final).

`qr.js` (Chromium, `pw_harness`): número de seguridad por QR con una cámara falsa
(`--use-file-for-fake-video-capture`: un vídeo y4m generado del QR que muestra A). B lo escanea con el lector de la
app: correcto → verificado; con otro número (impostor), de otro contacto o algo que no es de Nexbeat → aviso, sin
verificar.

`wifidirect.js`: Wi-Fi Direct simulado (`opts.wifiDirect`, ~2 MB/s; `opts.wdFail` hace fallar la unión al
grupo). Archivo grande por Wi-Fi Direct sin trozos por Bluetooth, pequeño por Bluetooth, 6 MB (más que el
límite de Bluetooth), vídeo original, credenciales nunca en claro y caída a Bluetooth si falla.
`--broken=noperm` (los dos sin permiso: la 2711 no declaraba `NEARBY_WIFI_DEVICES` y en Android 13+ nunca se
concedía; `opts.wdNoPerm`) y `--broken=fail` (unirse al grupo falla): un archivo de 6 MB queda fallido con
aviso y un vídeo de 2,6 MB llega como previa + HD por Bluetooth. Con la 2711 los dos se quedaban "enviando"
(1 %) para siempre y la oferta de Wi-Fi Direct se repetía en bucle. En la prueba normal se pierde el 'wf' de B
(entregado, por Bluetooth): con la 2713 A daba el vídeo por fallido y lo reenviaba como previa + HD por
Bluetooth aunque ya hubiera llegado; ahora vale la confirmación del propio socket. `diag_A`/`diag_B` muestran
los tiempos por fase (grupo del otro, paso a Android, unirse, envío, lectura, de Android a la app).

`location.js` (plugin Geolocation simulado): `--gps=ok` (llega y se ve en los dos, cifrada), `--gps=indoor` (el
GPS no responde y se usa la posición por red), `--gps=timeout` y `--gps=off` (avisos claros; antes, sin señal,
no se veía nada).
`--b-no-wd`: B sin Wi-Fi Direct (todo como antes).

`impostor.js`: M se hace pasar por B ante A (mismo Nexbeat ID, otra clave). A no debe mostrar su mensaje ni
enviarle nada; aviso con Aceptar/Rechazar; al rechazar, lo pendiente llega al B real.

`fenix.js` (Protocolo Fénix, `docs/FENIX.md`; umbrales reducidos con `window.NEXO_FENIX_TEST`): A agrega 5
contactos; al llegar al mínimo reparte solo sus fragmentos (nadie los puede leer ni aparecen en los chats);
pingeo; E desaparece → perdido → su fragmento pasa a F; E vuelve → lo borra. Luego A pierde el teléfono: N
pide recuperar, 3 contactos confirman en su pantalla, N vuelve con Nexbeat ID, identidad y contactos de A y sigue
hablando cifrado con B (sesiones nuevas, sin aviso de clave). `--mirror`: 2 copias de cada fragmento.
Fase 2: antes de perder el teléfono A escribe a C y D; sus mensajes van en segmentos (cada uno en 2 contactos, sin
texto legible en sus archivos), pingeo de segmentos, y tras recuperar N recibe el historial (`historial_recuperado`).

`chatactions.js` (A, B, C): menú al mantener pulsada una burbuja (clic derecho en jsdom): responder (desde el
menú y deslizando la burbuja), la cita se ve en los dos y al reabrir; copiar; reenviar texto y archivo a C
("↪ Reenviado", archivo idéntico); eliminar para mí; eliminar para todos (B ve "Se eliminó este mensaje", nada
queda en su historial ni en la lista de chats); una acción falsa (B intenta borrar un mensaje de A) se ignora.

`camera.js` (Chromium real con cámara simulada): interfaz nueva de la cámara (VÍDEO/FOTO, disparador,
contador, girar), revisar antes de enviar (Repetir / Enviar), cámara liberada mientras se revisa, cámara
frontal en espejo y la foto igual que se ve (imagen asimétrica: la izquierda debe salir del mismo color),
foto y vídeo llegan.

`lock.js` (A con huella, B sin huella ni PIN): seguridad fase 3, Perfil → Seguridad. Por defecto nada
bloqueado; activar el bloqueo exige la huella (cancelarla no lo activa; B no puede); "tras 1 minuto" no bloquea
una salida corta; "inmediatamente" tapa al salir y pide la huella al volver; pedir el PIN (la app "se va" y
"vuelve") no provoca otro bloqueo ni otra petición (también al quitar el bloqueo); bloqueada, los mensajes
llegan; al reabrir tapa y pide la huella; sin huella ni PIN en el teléfono se desbloquea y se quita el bloqueo;
capturas bloqueadas (FLAG_SECURE) también al reabrir. El cifrado en reposo es nativo: `tests/kotlin`
(`gradle --no-daemon test`, AtRestStore en JVM).

`photos.js` (A y B): fotos de tamaño real en las dos direcciones; registra el progreso que ve quien envía, si
llega idéntica, el estado final, burbujas con texto técnico a la vista y las escrituras a disco por tipo de
archivo. `--wd` (Wi-Fi Direct), `--plugin-thread=N --off-thread` (hilo único de Capacitor / 2722), `--cut`
(la foto de A se corta al 20 % y durante el corte B manda la suya: A se queda en 20 %, B en "○ pendiente";
al volver el alcance deben llegar las dos).

`photos.js` además: `--busy=P` (Android rechaza escrituras por ocupado), `--mtu=N`, `--drop-mid=N` (cada N
mensajes se pierde un trozo del medio), `--kotlin-2722` (reglas antiguas de la cola: reproduce las fotos paradas),
`--inject` (paquetes mutilados: no deben salir en el chat), `--camera` (el otro abre la cámara a mitad),
`--bridge-ms` (coste de cada aviso Android → app).

`lanscan.js`: router que no deja pasar el anuncio mDNS (`opts.lanNoMdns`): con el escaneo de la red (LanBeacon, 2733)
A y B se encuentran y van por Wi-Fi sin Bluetooth; al volver a la red se reconectan; en redes distintas no hay camino.
`--kotlin-2732` (`opts.lanNoScan`, solo mDNS): nunca se encuentran (el fallo). Kotlin del escaneo: `tests/kotlin`
(`LanBeaconTest`, UDP real).

`net.js` (A en el Wi-Fi de casa, B en el de la oficina: módems distintos, sin Bluetooth; impostor X): internet por
relés públicos con un relé Nostr local (`nostr_relay.js`: NIP-01, caducidad NIP-40, identificación NIP-42, firma y id
comprobados, límite de 64 KB). Comprueba: en línea por internet, textos, texto largo y foto sin Bluetooth, que los relés
no ven nada (ni texto ni Nexbeat IDs), una clave distinta por evento, buzón (B cerrado: ✓ al guardarse, llega al volver,
✓✓), con datos móviles solo textos (la foto espera al Wi-Fi) y que no salga contenido en los registros. `--tor`: los
dos con Tor (modelo de `native_mock.js`: `torBootMs`, `torLatency`, `torBps`, `noTor`): se pasan la .onion en el saludo
cifrado, todo va por Tor (0 eventos a los relés durante el envío) y el impostor que conoce la .onion es expulsado.
Kotlin: `tests/kotlin/LanHubTorTest.kt` (LanHub a través de un proxy SOCKS real).

`lan.js` (A, B, C y un impostor X; misma red Wi-Fi "casa"): Wi-Fi normal y cambio automático de camino. La
conexión Wi-Fi se comprueba con el cifrado y pasa a ser el camino (textos y fotos sin Bluetooth, nada en claro
por la red); C (no contacto) no se conecta; sin alcance Bluetooth sigue por Wi-Fi; B sale de la red a mitad de un
archivo y termina por Bluetooth idéntico; caída silenciosa detectada por el latido (texto por Bluetooth); volver a
la red devuelve el Wi-Fi; un impostor con la marca de A nunca se comprueba y se cierra. `native_mock` modela la
red (`opts.wifi`, `setWifi`, `lanSilent`, `lanBps`). La parte nativa (LanHub) se prueba con sockets reales en
`tests/kotlin`.

`ci.js` (GitHub, trabajo `tests` del workflow): textos/archivo/sin conexión, E2E (con emojis y acentos), impostor,
Jump, Jump con internet por datos móviles (`jump.js --net`), escaneo de la red Wi-Fi, internet por relés y por Tor y
Double Ratchet y trozos binarios por Bluetooth. Si alguna falla, no se compila la APK y la salida incluye los registros de la prueba. Por defecto los
"teléfonos" no usan relés de internet (`installWebCrypto` pone `NEXO_NET_RELAYS = []`): en GitHub hay salida a internet
y se conectaban a los relés públicos de verdad.

`unread.js` (A y B por Bluetooth): mensajes sin leer y notificaciones. Texto corto, largo y foto suman 3 en la
burbuja; sin notificaciones con la app a la vista; al abrir el chat, a 0 y el otro ve "leído"; con la app en segundo
plano y el chat abierto, cuenta, notifica (con el número) y NO manda "leído" hasta volver; tocar la notificación abre
el chat y la quita; un mensaje repetido cuenta una vez; se pide el permiso de notificaciones. Con la 2744 falla:
solo contaba el texto corto, sin notificaciones y "leído" en segundo plano.
`jump.js --net`: todos con internet por datos móviles (relé local): la foto por Jump va al puente por Bluetooth.
`binary.js <build_A> [build_B] [--old-a|--old-b] [--mtu=247] [--loss=0.02] [--quick] [--wait=s]` (ronda 2753): foto en
los dos sentidos, PDF de 150 KB y texto largo con emojis. Con las dos builds nuevas los trozos de datos van en binario
(`bin_enviados` > 0) y todo llega; con una build anterior en un lado (`--old-b`: su nativo convierte todo a texto, como
el Kotlin de antes) nadie manda binario y todo llega. Mide escrituras y bytes por la radio (`native_mock`: `airWrites`,
`airBytes`, `binChunksOut/In`). En `ci.js` con 2 % de escrituras perdidas.
`big.js <build> [--wd] [--no-route] [--mb=24]` (ronda 2756, informe del dueño: un APK de 24 MB no salía): foto, "APK" de
24 MB como archivo grande (mismo Wi-Fi; `--wd` por Wi-Fi Direct; `--no-route` solo Bluetooth: aviso y nada enviado),
otro archivo y un texto después (nada bloqueado), corte a mitad y reintento. Comprueba que la app nunca tiene el archivo
entero (trozos de 512 KB) y que se abre idéntico en el otro teléfono (SHA-256). En `ci.js`.
Kotlin: `BigFileTest` (archivos grandes: cifrado por trozos, cortado/tocado, socket de disco a disco), `RidTokenTest`, `BinFrameTest` (trozos binarios: partir, juntar, convivir con el texto, resincronizar), `UnreadBookTest` (cuentas de las notificaciones) y `NetBgTest` (escucha de internet en segundo plano contra
`netbg_helper.mjs`, que usa noble/WebCrypto como la app y arranca un relé que exige identificación).

Reestructuración (ronda 2752, `docs/ESTRUCTURA.md`): `undef.js` (nombres sin definir en lo que entra en la APK; también
en GitHub), `group_deps.js`, `extract.js`, `extract_methods.js`, `same_text.py`, `add_glue.py`, `auto_import.py`.


Estudio EDC de límites (dueño 17-11; no están en `ci.js`: son largas y miden, no aprueban). Chromium con la CPU frenada
×4 y SIN internet (`NEXO_NET_RELAYS = []`; con `pw_harness` a secas la app sale a los relés públicos reales).
`multitud.js <build> [--n=200] [--vis=0.2] [--flap=0.2] [--cerca=3] [--libreta=20] [--fase=40] [--agregar=30]
[--max-links=7] [--serie=1] [--conn-ms=800] [--fallo-ms=15000] [--scan-s=15] [--multitud-b=1] [--vueltas=3]`: A (app real)
en medio de N Nexbeat desconocidos («fantasmas» en Node: anuncian Nexbeat ID visible o código rotativo de clave real, RSSI −40…−100
variable, una parte aparece y desaparece; su app duerme: el nativo contesta «quién soy» y los pings). El escaneo los entrega
como el Kotlin (uno por dispositivo y segundo, fuera los de RSSI < −95, 15 s por escaneo). Modelo de Android ajustable: tope
de enlaces por teléfono, conexiones salientes en serie, 15 s para fallar con quien no está. Fases: reposo en la multitud
(A busca a B, que está lejos con un mensaje pendiente), B vuelve (visto, enlace listo, entregado; varias vueltas) y
«Agregar» abierto. Mide lag, tareas largas, CPU, memoria, todos los Map/Set/arrays de `bleInterface` y Jump, perfil por
función (`perfil_js`) y a quién se pide conexión. Salida `MULTITUD {json}`.
`capacidad.js <build> [--contactos=1000] [--chats=50] [--msgs=2000] [--grande=10000] [--abrir=10] [--perdidos=50]
[--io-ms-mb=0]`: A arranca con el vault lleno en el formato real (contactos con clave P-256, chats con fotos/vídeos/archivos
referenciados). Mide tamaño de archivos, arranque y sus primeros 20 s, pintar la lista, guardar la libreta, buscar contacto,
abrir/buscar/cargar/guardar en el chat grande (y cuántos mensajes quedan en el disco), cargar todos los chats, la vuelta a la
app (`_flushAllPendingMessages`) y 65 s con contactos «perdidos». Salida `CAPACIDAD {json}`.
