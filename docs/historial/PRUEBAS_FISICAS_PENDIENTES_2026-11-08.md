# Nexbeat — Pruebas físicas pendientes (08-11-2026)

Lo que sigue hay que probarlo en los DOS teléfonos reales: el simulador comprueba la lógica, pero el
Bluetooth, las llamadas, el pase de cuenta y lo nativo solo se ven de verdad en el teléfono. Cada build de
abajo pasó la batería completa en verde y tiene su APK.

**Estado (08-11): ya confirmaste varias — gracias.** Tus diagnósticos y capturas del 08-11, más tu «todo bien»
de la 2960, confirman: **dedup de Bluetooth / conexión (2960)**, **archivo grande AUTÓNOMO por internet entre
dos WiFi distintas (2957)**, **envío de fotos**, y **JUMP funcionando** (tu captura «S24 — POR JUMP», primera
vez que lo probás; aclaraste que no era un error, era el Jump andando). Eso ya subió el índice de robustez
**54,8 → 61,8** (el componente «teléfonos», que es el que mueven tus pruebas, pasó de **15,9 a 22,8 / 35**;
«caminos» llegó a su nivel pleno porque internet y Jump eran los que faltaban; ver `docs/ROBUSTEZ.md`). Abajo
marco con ✅ lo confirmado; el resto sigue pendiente de tu prueba (sobre todo los builds nuevos **2961–2978**).

## A. Builds nuevos a probar

1. **2948 — pasar la cuenta (rollback del cifrado).** Pasá la cuenta a otro teléfono. Confirmá: los chats
   siguen, el canal cifrado se re-establece solo, y no aparecen errores de descifrado. Es el arreglo más
   delicado del informe de seguridad, por eso conviene probarlo bien.

2. **2949 — agregar por número (hombre en el medio silencioso).** Agregá un contacto por su número Nexbeat.
   Cuando el otro acepte tu solicitud, en TU teléfono debe aparecer «aceptó tu solicitud — confirmá» y recién
   al tocar «Confirmar» se agrega. Antes se agregaba solo. Al confirmar, comparen el número de seguridad.

3. **2950 — tarjeta compartida sin verificar (H3).** Que alguien te comparta un contacto en una tarjeta.
   Al abrir el chat de ese contacto, el banner debe decir «sin verificar, compará el número de seguridad».
   Cuando te conectes DIRECTO con esa persona (Bluetooth cerca), ese aviso se va solo.

4. **2951 + 2952 — LENTITUD EN BLUETOOTH (lo principal).** Con los dos teléfonos a menos de 3 metros y
   conectados por Bluetooth, mandá varios mensajes seguidos y fijate si el doble tilde de «entregado» llega
   al toque (antes tardaba varios segundos). Probá también: dejá la app un rato quieta o en segundo plano y
   volvé; mandá un mensaje y mirá si sale rápido. Y, si tenés un respaldo Fénix en curso, que ya no trabe el
   chat mientras usás la app.

5. **2953 — control sin autenticar.** Difícil de forzar a mano; alcanza con confirmar que agregar y hablar
   con un contacto sigue normal, sin que «se conecte al teléfono equivocado».

6. **2954 — lentitud en Bluetooth, al reanudar (tu 2.º diagnóstico).** Dejá un respaldo Fénix en cola, cerrá
   la app o pasala a segundo plano y volvé a abrirla. Al volver, el respaldo ya NO debe re-mandarse a un
   contacto con el Bluetooth atascado y trabar el chat; lo tuyo (texto, foto, archivo) sí se reanuda al toque.

7. **2955 — orden de la lista de contactos (tu captura).** Un contacto agregado de una tarjeta o un grupo ya
   no se queda clavado arriba: en cuanto te escribe (o le escribís) baja a su lugar por el más reciente. El
   recién agregado SIN ningún mensaje todavía sí flota arriba (para que no se pierda). Mirá que «Galaxy» con
   «Ahora» quede por encima de «vivo Y03» con 14 minutos, como esperabas.

8. **2956 — «audio no sale» por internet / lentitud (tus dos diagnósticos del 08-11).** Es la pieza que
   destapa la radio: un respaldo de fondo ya no se queda martillando un contacto con el Bluetooth atascado.
   Prueba: con los dos teléfonos en **WiFi distintas** (solo internet), mandá un **audio** y fijate que salga
   rápido (antes tardaba ~1 minuto y parecía clavado). Probá también con contactos cerca mezclados: que el
   chat no se trabe mientras hay un respaldo Fénix en curso.

9. **2957 — archivos grandes por internet AUTÓNOMOS (lo que pediste: «sin picar reintentar»).** Con los dos
   teléfonos en **WiFi distintas** (solo internet), mandá un **archivo grande** (un APK, un vídeo). Lo que
   tenés que ver: que se mande **solo**, de principio a fin, **sin que te muestre el botón de reintentar ni
   te haga tocar nada**. Puede tardar varios minutos (eso es la velocidad, aparte), pero no debería pedirte
   que lo reinicies. Si el otro contacto se va de internet de verdad, debe quedar en el relojito ⏳ y
   entregarse cuando vuelva. **Honestidad — queda APARTE la VELOCIDAD:** que un archivo de 34 MB tarde ~11
   minutos todavía no se arregló; eso necesita un cambio más grande (mandar el archivo entero a un buzón y que
   el otro lo baje), y lo hacemos en otra ronda. Este build arregla la **autonomía** (que no tengas que picar),
   que era el punto. **✅ CONFIRMADO (08-11):** tu diagnóstico muestra el archivo grande viajando solo por
   internet entre dos WiFi distintas, sin que piques reintentar.

10. **2958 — scan rápido, paso 1 (lo que pediste: «el scan tiene que ser rápido»).** Con alguien cerca,
    abrí «Agregar» y fijate dos cosas: (1) que la **búsqueda arranque al toque** (antes, si el teléfono acababa
    de buscar, abrir «Agregar» no hacía nada por unos segundos — eso ya no pasa); (2) que los contactos cercanos
    **vayan apareciendo** en la lista, de arriba hacia abajo (el más cerca arriba), cada uno con sus **barritas
    de señal** (como el wifi: más barras = más cerca), y que la lista **no salte de lugar**. (El **cupo reservado**
    para que nunca diga «Buscando en un momento…» ya está en el 2959, y el **dedup de conexiones repetidas** en el
    2960, acá abajo.) Este build es el primer paso del orden del Bluetooth: **descubrir → conectar → enviar**.

11. **2959 — scan rápido, paso 2: cupo reservado (lo que pediste: «cuidado con no sobrepasarte del límite de
    escaneos para que Android no nos tache»).** Difícil de forzar a mano. Alcanza con confirmar que abrir
    «Agregar» **varias veces seguidas** (y con el teléfono reconectando con contactos cerca) la búsqueda
    **arranque siempre al toque**, sin que aparezca el aviso «Buscando en un momento…». Android corta si te
    pasás de ~5 búsquedas en 30 s; antes, el escaneo de fondo (reconexión) podía llenar ese cupo y dejar sin
    hueco a tu búsqueda. Ahora el fondo **se guarda un hueco siempre** para vos, sin pasarse del límite.

12. **2960 — dedup de conexiones repetidas al mismo contacto (LA «FOTO LENTA DE CERCA»).** Es la fase «conectar»
    del orden del Bluetooth. Android abre **varias** conexiones al mismo contacto (su dirección Bluetooth cambia
    sola por privacidad, más la de anunciar y la de conectar: llegaban a ser **4–6 enlaces a una sola persona**),
    y los de sobra quedaban abiertos **tapando la radio**. Ahora, cuando hay repetidos, la app se queda con el
    **mejor** y **cierra los de sobra** (nunca el que esté mandando/recibiendo algo, ni el del chat que tenés
    abierto). **Prueba:** con alguien **cerca** (Bluetooth, sin WiFi), mandale **varias fotos y mensajes seguidos**
    y fijate que la **foto de cerca salga más rápida** que antes y que el chat **no se trabe**. Con esto cerramos
    «descubrir → conectar»; queda la fase **enviar**. **✅ CONFIRMADO (08-11):** probaste la 2960 («todo bien») y
    tu diagnóstico muestra el dedup cerrando los enlaces repetidos; queda tu prueba fina de la «foto lenta de cerca».

13. **2961 — mandar varias fotos de una (lo que pediste: «al menos hasta 10 a la vez»).** En un chat, abrí la
    galería y elegí **varias fotos** (hasta 10). Confirmá que llegan **todas**, cada una como su propio mensaje
    (como WhatsApp), y que si elegís más de 10 te avisa y manda las primeras 10. Mirá que el chat **no se trabe**
    al mandarlas (van de a una por dentro para no cargar la memoria). La cámara sigue de a una.

14. **2962 — soltar la cola de un Bluetooth atascado (nativo, #129).** Es la parte nativa que complementa lo de
    la lentitud. Difícil de forzar a mano; alcanza con que, en tu próximo diagnóstico, **ya no veas** el martilleo
    «Cola de escritura llena / Write fallo … descartado N trozos» repitiéndose minutos sobre un enlace muerto;
    en su lugar debería soltar la cola de una («suelto X trozos más en cola para no martillarlo»).

15. **2963 — nota de voz doble (tu reporte del 08-11).** Mandá una **nota de voz**. Confirmá que sale **una sola
    vez** y se reproduce bien (antes salían dos, y la segunda estaba rota y no se oía). Probá a tocar el botón de
    grabar normal y también un toque rápido, para descartar que se dispare dos veces.

16. **2964 — fondo de pantalla compartido por internet (tu caso vivo → tablet).** Elegí un fondo para un chat y
    tocá **«Compartir»** con el otro teléfono en **otra red** (solo internet, como la tablet en WiFi distinta).
    Confirmá que ahora **SÍ aparece** en el otro (antes no llegaba por internet porque pesaba demasiado). Aparte,
    el pedido más grande —que **toda la UX se adapte a la pantalla de la tablet**— lo encaro como auditoría
    propia, pantalla por pantalla.

17. **2965 — la notificación NUNCA avisa del chat que tenés abierto.** Con el chat de X abierto, que X te mande varios
    mensajes (también si Nexbeat se va un instante a segundo plano y vuelve): no debe aparecer ni la notificación ni el
    contador de ESE chat. De otro contacto, sí.

18. **2966 — orden de la lista por el más reciente.** Agregá un contacto desde una tarjeta compartida o un grupo SIN
    abrir su chat: la lista no debe clavarlo arriba por encima de los que tienen mensajes más nuevos (tu captura del
    vivo Y03 «14m» por encima de «Galaxy Ahora»).

19. **2967 — Fase A de la entrega offline: toque POR PENDIENTES + token en el buzón.** Con el otro teléfono APAGADO (o
    en modo avión) mandale un texto y una foto por internet. Tienen que quedar ⏳ («esperando»), nunca ✗. Dejá TU app
    abierta o en segundo plano (el que toca es tu teléfono; con la app cerrada del todo no hay quien toque) un buen
    rato: el toque sale a los 30 s, 2 m, 8 m, 30 m, 2 h… y de ahí cada 6 h, nunca más seguido. Al encender el
    otro con internet tiene que recibir lo pendiente solo (sin que abras nada). En el **diagnóstico del que envía**
    deben verse líneas `[WAKE] toque a nx… (intento N, por pendientes)` espaciadas como ese calendario; si llegara a
    20 toques, una sola línea `→ PASSIVE` y después nada más (hasta que abras su chat, que vuelve a tocar como siempre).

20. **2967 — botón «Cobro» oculto (tu pedido 09-11).** Abrí el menú «+» de un chat: tienen que verse Cámara, Galería,
    Archivo, Ubicación, Contacto y Sticker, y **ya no** «Cobro». (El código sigue; se vuelve a mostrar cuando haya algo
    sólido.)

21. **2968 — Nexbeat Touch: cómo se SIENTEN los botones (tu pedido 09-11).** Es la prueba del «wow»: tocá botones por toda la
    app (enviar, el «+», atrás, llamar, perfil, filas de contactos, el menú de adjuntar, stickers). Fijate en tres cosas:
    (a) **el toque entra a la primera** (enviar/micro y adjuntar ahora miden 44 y su área invisible llega a 56 hacia el
    borde; probá rozar el borde de la pantalla al lado de «enviar»); (b) **se siente un tick corto y nítido al apoyar el
    dedo** — no un zumbido — y uno un poco más presente al ENVIAR un mensaje, al terminar una nota de voz, al sacar una foto,
    al aceptar una solicitud y al contestar/colgar; (c) **se ve**: el botón se hunde en el mismo instante, una onda nace
    donde tocaste, y al soltar vuelve con un rebote suave (en los redondos, un anillo cian que se expande). Probalo en el
    **S24** (motor bueno) y en el **vivo** (motor pobre): en el vivo tiene que sentirse flojo o no sentirse, pero NUNCA
    zumbar. Con «Vibración al tocar» APAGADA en los ajustes del teléfono no debe vibrar nada; en Perfil → Ajustes →
    «Vibración al tocar» podés forzar «Siempre» o «Nunca». Tocá rápido 10 veces seguidas: cero ráfagas. Apoyá el dedo en
    un botón y deslizalo afuera: se despresiona y NO dispara. Decime qué ajustarías: fuerza del tick, tamaño del
    hundimiento, el pulso cian sí/no. Y abrí el menú «+» (tu captura): deben verse 2 filas de 4 —
    Cámara, Galería, Archivo, Ubicación / Contacto, Stickers, Juegos, Buscar— cada uno con su círculo de color y su nombre.

22. **2969 — Fase B de la entrega offline: un ARCHIVO llega a un teléfono APAGADO (tu «Arrancá la Fase B»).** Con los dos
    teléfonos SOLO por internet (Bluetooth apagado o lejos; Wi-Fi o datos): **apagá del todo el vivo** (o cerrá Nexbeat y dejalo
    así). Desde el S24 mandale una **foto o un archivo de hasta 5 MB** (un PDF, una foto de la galería). En el S24 la burbuja
    tiene que pasar a **✓ en segundos** (antes se quedaba ⏳ «esperando» hasta que coincidieran). Esperá unos minutos con el
    vivo apagado; podés hasta cerrar Nexbeat en el S24 (que quede claro que nadie lo está esperando). Encendé el vivo y abrí Nexbeat:
    el archivo tiene que **aparecer entero** en el chat (abrilo: la foto se ve, el PDF abre) y en el S24 la burbuja pasa a
    **✓✓** cuando vuelva a tener internet. Probalo también al revés (S24 apagado, el vivo manda) y con una foto de la cámara.
    Si algo falla: Perfil → Copiar diagnóstico en los dos y buscá líneas `[BLOB]`. Límite honesto: hasta 5 MB; más grande
    sigue ⏳ hasta coincidir (Fase D). La §A.19 (que el toque FCM despierte al vivo con la app cerrada) vale también acá.

23. **2970 — corrección por tu diagnóstico del S24 (07:45): el APK de 25 MB a la tablet ya no debe «ralentizar».** Repetí lo
    mismo: con la tablet conectada por Bluetooth (sin internet en ella, o lejos de tu red), mandale el APK desde el S24. Debe
    quedar **⏳ una sola vez** (no un bucle: en «Copiar diagnóstico» no tienen que repetirse «sendFile START» ni «leyendo lento
    (adjunto)» cada 1–2 s) y el teléfono no debe ponerse lento. Cuando la tablet tenga Wi-Fi/internet con vos, el archivo tiene
    que salir solo. Además: en el diagnóstico no debe aparecer más «[BLOB] … atob … not correctly encoded» (eran segmentos de
    Fénix y archivos ya cifrados que la 2969 intentaba meter al buzón de archivos al reanudar).

24. **2971 — Fase C: foto al GRUPO con uno apagado, y reenviar sin volver a subir (tu «Procede con fase c y d»).** Con el S24,
    el vivo y la tablet en el grupo «Familia» (o el que tengas), todos SOLO por internet: **apagá la tablet**. Desde el S24
    mandá una **foto o archivo de 1 a 4 MB al grupo** (antes el grupo no aceptaba más de ~1 MB): tiene que salir ✓ en segundos
    y llegarle al vivo entero. Encendé la tablet: le tiene que aparecer también, y en el S24 la burbuja pasa a **✓✓** recién
    cuando los dos la tienen. Después, desde el vivo, **reenviá esa misma foto** al chat 1-a-1 con la tablet: tiene que llegar
    casi al instante (no se vuelve a subir: solo viaja el puntero; en «Copiar diagnóstico» del vivo aparece «[BLOB] … va POR
    REFERENCIA») y en la tablet, que ya la tenía, «[BLOB] … ya lo tenía (mismo archivo, no se baja nada)». Si algo falla:
    Perfil → Copiar diagnóstico en los tres y buscá líneas `[BLOB]` y `[GROUP]`.

25. **2972 — Fase D: archivo GRANDE (> 5 MB) a un teléfono apagado (tu «Procede con fase c y d»).** Los dos solo por internet;
    **apagá el vivo**. Desde el S24 mandale un archivo de **más de 5 MB** (un vídeo largo, el APK de 25 MB). En el S24 tiene que
    quedar **⏳** (no ✗, no ○ eterno) y nada más. Encendé el vivo: en el chat con el S24 le tiene que aparecer una **tarjeta**
    «📦 nombre · tamaño · Esperando que los dos estén en línea para bajarlo» (sin bajar nada todavía). Dejá el S24 con la app
    abierta un momento: el archivo tiene que salir solo, la tarjeta del vivo se vuelve el archivo (una sola burbuja) y el S24 pasa
    a ✓✓. Variante: apagá el S24 justo después de mandar y dejá el vivo encendido — el vivo tiene que **tocar** al S24 (en su
    diagnóstico: «[WAKE] toque a …»). Si algo falla: Perfil → Copiar diagnóstico en los dos y buscá `[CITA]`.

26. **2973 — tu diagnóstico del S24 (12:15): la tablet por Bluetooth, sin arrastrarse y sin enlace zombi.** El S24 con el APK
    de 25 MB todavía pendiente para la tablet, los dos por Bluetooth y **sin internet** entre ellos. (a) Movete por la app un rato
    (entrá y salí del chat de la tablet, mandá un texto a otro, bloqueá y desbloqueá): el S24 **no debe arrastrarse** y en el
    diagnóstico ya no tiene que repetirse «leyendo lento (adjunto)» ni «sendFile START … 35651706»; en su lugar, a lo sumo
    «archivo(s) grande(s) para … no caben por Bluetooth: esperan Wi-Fi/internet (sin leer del disco)». El APK sigue ⏳. (b) Mandá
    una foto al **vivo** (tu diagnóstico de las 12:17 mostró que su app estaba congelada en segundo plano: eso es el «zombi») y
    **dejalo en la mesa con la pantalla apagada** sin tocarlo: en ~1 minuto el diagnóstico del S24 debe decir «sin respuesta a 2
    pings: desconectado para reconectar» y rehacer el enlace (antes se quedaba para siempre en «Supervisor: transferencia activa,
    skip ping/zombie»); al desbloquear el vivo la foto tiene que llegar sola. Lo mismo vale con la tablet. (c) Si el otro sigue sin
    recibir nada por Bluetooth pero el S24 NO corta el enlace, copiame el diagnóstico de los DOS: es el caso «vivo pero atascado»
    que dejé anotado en PENDIENTES §3.

27. **2974 — diagnóstico AUTOMÁTICO al desarrollador (tu pedido: «que se haga solo y me llegue»).** (a) En el vivo: Perfil →
    «Diagnóstico automático»: tiene que estar encendido y decir «Todavía no se mandó ninguno». (b) Provocá un síntoma: vivo y S24
    por Bluetooth, mandá una foto del vivo al S24 y en ese instante **cerrá la app del S24** (deslizala de Recientes). El vivo
    detecta el zombi en ~1 minuto («sin respuesta a 2 pings») y tiene que mandar el diagnóstico: en el vivo, Perfil → «Últimos
    envíos: … zombi … KB ⏳» (pasa a ✓ cuando tu S24 lo confirma). (c) Abrí el S24: Perfil → «Diagnósticos recibidos (1, 1
    nuevos)» con el vivo como remitente, y arriba una notificación corta «Llegó un diagnóstico automático de nx09acdb61». Tocá
    «Copiar los nuevos» y pegámelo acá: el texto empieza con «===== DIAGNÓSTICO AUTOMÁTICO de nx09acdb61 … síntoma: zombi …
    build 2974 =====» y adentro dice «Build: 2974». (d) En tu S24, forzá un síntoma propio (por ejemplo cerrá la app del vivo con una
    foto en vuelo desde el S24): tiene que aparecer en tu propia bandeja sin viajar a ningún lado. (e) Si el vivo NO manda nada:
    copiame su diagnóstico normal y buscá `[AUTODIAG]` (dice por qué: apagado, espera, tope, sin contacto).

28. **2975 — archivo grande por Wi-Fi ya no se corta solo (tu diagnóstico de las 13:35: el APK de 25 MB a la tablet).** S24 y tablet
    en la misma Wi-Fi, Bluetooth encendido en los dos. (a) Mandá el APK (o cualquier archivo de 20–40 MB) del S24 a la tablet y dejá la
    pantalla encendida: tiene que llegar ENTERO de una, sin el aviso «Señal Wi-Fi mala con la tablet» en el diagnóstico (antes salía a los
    ~90 s con «ida y vuelta 5509 ms, 0 s sin recibir» y el envío quedaba ⏳). (b) Si igual aparece «Señal Wi-Fi mala», el archivo NO debe
    quedar pendiente ni empezar de cero: en el diagnóstico del S24 no tiene que haber «abort … Contacto no disponible: queda pendiente»
    para ese archivo y en la tablet no tiene que repetirse «llega otro intento: se empieza de nuevo». (c) Prueba inversa (para que no
    se me pase lo contrario): alejá la tablet hasta que el Wi-Fi se corte de verdad durante el envío → ahí SÍ debe salir «Señal Wi-Fi
    mala» (por «… s sin recibir») y el archivo quedar ⏳ hasta que vuelva el Wi-Fi; al volver, sale solo. (d) Copiame el diagnóstico de
    los dos si algo de eso no pasa.

29. **2976 — lo que salió de tu primer diagnóstico automático (16:01).** (a) Elegí un contacto que tengas agregado por ID (solo
    internet) y que esté APAGADO o sin la app abierta: abrí su chat. El subtítulo ya NO debe decir «Internet»: debe decir «Conectando…»
    (lo está tocando) o nada. Mandale una foto: queda ⏳ y en tu diagnóstico tiene que aparecer «[WAKE] toque a nx… (intento 1, por
    pendientes)» y después intentos 2, 3… con más espera entre uno y otro (antes no salía ninguno). Cuando ese contacto abra la app,
    la foto le llega sola. (b) Arranque en frío: cerrá Nexbeat del todo (deslizala de Recientes), con el vivo o la tablet cerca por
    Bluetooth, y abrila con la pantalla encendida. En el diagnóstico de los primeros 2 minutos NO tiene que haber «sendFile START
    … type=fenix» mientras estés en pantalla (antes salían dos respaldos Fénix a los 2 s de abrir). Dejala en segundo plano un
    rato: ahí sí pueden salir. (c) Si en tu S24 el diagnóstico muestra «Write fallo para … descartado entero» para un contacto, en las
    líneas siguientes no debe seguir «Window timeout, reenviando ventana … fxs_…» para ese mismo enlace: tiene que decir «Respaldo
    Fénix sobre un Bluetooth muerto: se rinde». (d) Cuando te llegue (o te llegues) otro diagnóstico automático, buscá la línea «se
    cargan N adjunto(s) del disco para reenviar: …» y pegámela: me dice qué eran las 4 lecturas de ~450 ms de hoy.

30. **2977 — notas de voz seguidas, una tras otra (tu pedido).** Que el vivo te mande tres notas de voz seguidas y después un texto
    y otra nota. En el S24 tocá ▶ en la primera: al terminar debe arrancar sola la segunda y luego la tercera (el ▶ de la que terminó
    vuelve a ▶). Al terminar la tercera NO debe arrancar la que está después del texto. Tocá ⏸ en medio de la cadena: se para y no
    sigue sola. Probalo también con el teléfono bloqueado a mitad de la cadena (si se corta al apagarse la pantalla, decímelo: es
    cosa del WebView en segundo plano, no de la cadena).

31. **2978 — Wi-Fi con la tablet dormida.** Tablet en la misma Wi-Fi con la pantalla APAGADA (sin tocarla), S24 con la app abierta.
    En el diagnóstico del S24 tiene que aparecer «nx1e29ab2f conectado por Wi-Fi pero su app no contesta la comprobación: toque para
    despertarla» y, si la tablet despierta, «Conectado con nx1e29ab2f por Wi-Fi (comprobado)». NO debe aparecer «sin comprobar: se
    cierra» antes de 3 minutos. Si aparece el toque y aun así no se comprueba en 3 min, copiame el diagnóstico de la TABLET: quiero
    saber si el toque la despertó. (b) Actualizá el teléfono NX1E50C95D: todavía tiene la 2975 (lo vi en su diagnóstico automático).

## B. Lo que falta, que necesita tu teléfono o una pasada NATIVA (no se puede en el simulador)

Estos NO los subí todavía: o son de la parte nativa (Kotlin), que no se puede probar en el simulador, o
tocan el núcleo (cifrado/conexiones) con poco valor y mucho riesgo de romper lo que anda. Los dejo acá para
hacerlos con cuidado y validarlos contra tu prueba, en vez de arriesgar la base estable.

1. ~~**Bluetooth: juntar las conexiones repetidas al mismo contacto**~~ **HECHO en 2960** (ver A.12): se cierra
   automáticamente lo repetido y se conserva el mejor enlace, con las salvaguardas (nunca corta una transferencia
   ni el chat activo). Queda tu prueba física de la «foto lenta de cerca».

2. **F6: que el teléfono no suene por una oferta de llamada falsa** sin verificar (con la app cerrada). Es
   nativo (`BgInbox.kt`); necesita una pasada nativa + prueba tuya de llamadas.

3. **Guardar cifrada la tabla interna número→dirección** (nativo). Bajo valor (solo metadata, no contenido).

4. **Leer por partes los archivos grandes de Wi-Fi Direct** (nativo, robustez de memoria).

5. **Huella de firma oficial en Perfil → Seguridad** (para detectar una copia falsa de la app). Necesita leer
   la firma desde la parte nativa.

6. **Verificar la firma de los eventos de internet y migrar el cifrado viejo E1.** Defensa en profundidad y
   bajo valor (el contenido ya va cifrado de extremo a extremo); es delicado, lo dejo para una ronda cuidada
   aparte para no arriesgar romper la mensajería por internet.

## C. Operativo — esto es tuyo, no es código

1. **Contra una copia falsa de Nexbeat:** publicar la huella oficial de la app y que la gente instale solo desde
   la fuente oficial.

2. **Contra un ataque al servidor que arma la app (GitHub):** activar el segundo factor en tu cuenta, proteger
   la rama `NEXOCHAT`, y revisar quién puede tocar el flujo que arma la APK. La llave de firma ya la guardás
   vos (no está en el repositorio).

---

Resumen de lo cerrado en esta tanda (todo con batería verde y APK): seguridad — rollback del cifrado (2948),
hombre en el medio al agregar por número (2949), clave «de oídas» de tarjetas/grupos (2950), control sin
autenticar (2953); Bluetooth — Fénix no martilla un enlace atascado (2951) y la regla «el usuario es dueño de
la radio» (2952). El análisis de la lentitud está en `docs/historial/DIAGNOSTICO_BT_LENTITUD_2026-11-07.md` y el de
seguridad en `nexo-private/seguridad/SEGURIDAD_ATAQUE_2026-11-07.md`.
