# Protocolo Fénix — fase 1: la cuenta; fase 2: los mensajes

> **Estado del documento (03-12):** VIGENTE · tipo: diseño · prioridad 🟢 · índice: `docs/INDICE.md`

Definición del dueño: `docs/historial/NEXO_CONTEXTO.md`, sección 7. Decisiones del 22-10-2026:

| Pregunta | Decisión |
|---|---|
| Qué se protege primero | La **cuenta**: NEXO ID, claves de cifrado (identidad y protocolo 2) y contactos con sus claves. Mensajes y archivos, después |
| Nodos de confianza | Los **contactos**. Automático: al llegar al mínimo de contactos arranca solo; el usuario no hace nada |
| Regla de 10 / 20 | Con **10 contactos**, primera copia (10 fragmentos, uno por contacto). Con **20**, segunda copia (cada fragmento en 2 contactos) |
| Contacto perdido | Si deja de responder al pingeo, se da por perdido y su fragmento se recrea en otro contacto |
| Clave maestra | Aleatoria (256 bits). La huella / Face ID **no** puede recuperarla en un teléfono nuevo (Android nunca entrega la huella; solo abre una llave del chip de ese teléfono): la recuperan los contactos |
| Recuperar en un teléfono nuevo | Los contactos **confirman** ("¿es él / está contigo?"). Con 6 de 10 vuelve la cuenta |

## Cómo funciona

1. **El Sacrificio.** Al tener 10 contactos con NEXO 2714+ (protocolo 2 y `fx:1` en el kx), el teléfono crea la
   clave maestra K, cifra la cuenta con AES-256-GCM (datos adicionales: dueño y versión) y parte K en 10 trozos
   con Shamir **6 de 10** (`src/fenix/shard_crypto.js`). Cada contacto recibe, cifrado de extremo a extremo
   (protocolo 2), **su trozo de K + la copia cifrada de la cuenta**. Con un trozo no se lee nada: hacen falta 6
   contactos juntos. (La cuenta ocupa pocos KB: guardarla entera en cada nodo cuesta lo mismo que trocearla y
   permite recuperarla con cualesquiera 6. Para archivos grandes, fase siguiente, se trocea también el
   contenido.)
2. **La Regla de 20.** Con 20 contactos cada trozo pasa a estar en 2 contactos distintos (gemelos).
3. **El Pingeo.** Una vez al día, cuando el contacto está conectado, el dueño le pide una prueba de que sigue
   teniendo su trozo (`fp` → `fo`: SHA-256 de un número al azar + el trozo + la copia). Sin prueba en
   `lostMs` (7 días por defecto; el pingeo solo funciona con el contacto a alcance) → perdido: su trozo se
   entrega a otro contacto que no tenga ninguno. Si el perdido vuelve, se le pide que borre lo suyo (`fd`).
   Cuando cambian los contactos o sus claves, la copia se rehace (versión nueva) y se reenvía.
4. **El Renacimiento.** En un teléfono nuevo: Perfil → **Recuperar cuenta (Fénix)**. El teléfono busca NEXO
   cerca, se conecta de paso y pide (`fq`). A cada contacto que guarda trozos le sale "Un teléfono nuevo pide
   recuperar su cuenta: ¿quién es?" con las personas cuyos trozos guarda. Al elegir, envía su trozo y la copia
   cifrados para ese teléfono. Con 6 trozos: K → se descifra la cuenta (la autenticación de AES-GCM comprueba
   que todo es correcto) → se escriben NEXO ID, identidad, claves del protocolo 2 y contactos → la app se
   reinicia como el usuario de siempre. Los contactos reciben un kx con `rs` y empiezan sesiones nuevas del
   protocolo 2 (las anteriores se perdieron con el teléfono).

## Límites de esta fase (dichos al dueño)
- Huella / Face ID: protegerán la clave maestra en el teléfono con la fase 3 de seguridad (Keystore); hoy se
  guarda en el almacenamiento interno, como la identidad.
- Pingeo y entrega solo con el contacto conectado directamente (no por Jump todavía).
- Recuperación en persona (los contactos cerca del teléfono nuevo).
- 6 contactos de acuerdo pueden recuperar la cuenta sin el dueño (es el precio de no tener servidor ni frase).
- Mensajes y archivos: fase siguiente (los mensajes de texto, hechos en la fase 2; ver abajo).

## Fase 2: los mensajes (ronda 2732)
- **Qué**: los mensajes de texto de todos los chats (texto, hora, quién, estado, respuestas; de fotos y archivos solo
  tipo y nombre, no el contenido).
- **Cómo**: cada 10 min el teléfono junta los mensajes nuevos; con 20 o más, o con alguno de hace más de un día, hace
  un **segmento** (≤ 48 KB) cifrado con la misma clave maestra K (AES-256-GCM, datos adicionales: dueño + id del
  segmento). Cada segmento va a **2 contactos distintos** con Fénix 2 (kx `fx:2`): la "dualidad de piezas" del dueño,
  desde el primer segmento (no hace falta llegar a 20 contactos: un segmento solo no sirve de nada sin K).
- **Pingeo**: el diario pide también prueba de los segmentos (`fp` con `sg` → `fo` con `sp` = SHA-256 del número al
  azar + las huellas de los segmentos; `sm` = los que le faltan). Si falta, se le reenvía; si el contacto se pierde
  (`lostMs` sin prueba, o deja de ser contacto válido), el segmento pasa a otro.
- **Recuperar**: tras recuperar la cuenta (fase 1), durante 7 días el teléfono pide a cada contacto con Fénix 2 que se
  conecta sus segmentos (`fq` con `m:1`; las builds anteriores lo ignoran). El contacto se los devuelve en un archivo
  cifrado de extremo a extremo para el dueño; el teléfono los descifra con K y los añade a cada chat (sin repetir).
  Aviso "🔥 Fénix: N mensaje(s) recuperados".
- **Límites**: 2 MB de segmentos por dueño (los más antiguos salen) en el dueño y en cada contacto; 50 dueños por
  contacto. Lo que cambia después de respaldarse (leído, borrado para todos) no se actualiza en el respaldo.
  Fotos, vídeos y archivos: siguiente fase (pesan mucho para Bluetooth; mejor por Wi-Fi).
- Pruebas: `tests/sim/fenix.js` (y `--mirror`): segmentos en 2 contactos, nadie los lee, pingeo de segmentos,
  historial recuperado 6 de 6 tras recuperar la cuenta en un teléfono nuevo.

## Fase 3: recuperación rápida (APROBADA por el dueño 05-12; puntos 1, 2, 3 y 6 HECHOS 06-12; 4 y 5 en otra sesión)
Caso que faltaba (dueño 05-12): reseteo o reinstalación en el MISMO teléfono, y recuperar con pocos contactos.
Hoy reinstalar = teléfono nuevo (`allowBackup=false`) y Fénix pide 6 de 10 (o 3 de 4) EN PERSONA. Requisito del
dueño: **seguro, pero tan rápido e intuitivo como la primera instalación** (puede ser una urgencia grave).

1. **Primera pantalla: «Crear cuenta» / «Ya tengo cuenta».** «Ya tengo cuenta» busca solo y usa lo primero que encuentre, sin
   menús. HECHO (06-12, `src/ui/cuenta_inicio.js` + portada de `primeros.js`): lo de Google se mira EN SILENCIO al abrir la portada;
   si trae la cuenta se usa ya (sin preguntar nada); si no, el selector de Android (un toque) para la copia del teléfono → contraseña;
   sin copia, Fénix (al arrancar se pide ayuda a los contactos cerca, la misma recuperación de Ajustes). DECIDIDO (Claude, socio): Google
   antes que el archivo porque mirarlo no cuesta ningún toque y el archivo sí (el orden a→b del diseño obligaba a abrir el selector
   aunque Google ya tuviera la cuenta). La cuenta se escribe ANTES de arrancar y la app se reinicia (como Fénix: la identidad y el
   protocolo 2 se cargan al abrirse); arranca como el usuario, sin la guía de la primera vez. Con un Kotlin anterior: solo «Empezar».
2. **Copia en el teléfono (para todos, con o sin Google):** la cuenta (lo mismo que fase 1: NEXO ID, identidad, claves del protocolo
   2, contactos con sus claves; y el nombre fijado) cifrada con contraseña. HECHO (06-12): archivo `Nexbeat-cuenta.nexbeat` guardado
   con el selector de Android (SAF `ACTION_CREATE_DOCUMENT`, sugerido en Documentos/Nexbeat) con permiso PERSISTENTE
   (`takePersistableUriPermission`). PORQUÉ el selector y no MediaStore: tras reinstalar, Android 13+ no deja leer un archivo de la
   instalación anterior sin él; se abre con `ACTION_OPEN_DOCUMENT` (un toque). Cifrado (`src/fenix/copia_cripto.js`): la cuenta con una
   llave aleatoria D (AES-256-GCM); D envuelta con la contraseña (PBKDF2-SHA256, 600 000 iteraciones, sal de 16 bytes) y, con Google,
   también con L (abajo). Datos adicionales: formato, versión, parte, NEXO ID, iteraciones y sal. D se guarda en la app (cifrado en
   reposo) → la copia se REFRESCA sola (contacto nuevo o quitado al momento; claves, cada minuto) sin pedir la contraseña; si se pierde
   el permiso o se borra el archivo, aviso «La copia de tu cuenta ya no se actualiza» con «Crearla de nuevo». Se OFRECE con el primer
   contacto, fuera de un chat y pasada la bienvenida (una vez; otra a los 7 días), y siempre en Ajustes → Copia de seguridad.
   Contraseña de 8 o más. Sobrevive a desinstalar; a un reseteo no (el usuario puede copiarla fuera; y está Fénix). `allowBackup=false` sigue.
3. **Copia en Google Block Store** (solo con servicios de Google; sin ellos el nativo contesta «no disponible» y no pasa nada).
   HECHO (06-12, `PluginCopia.kt`, `play-services-auth-blockstore:16.4.0`): límite real de Google, 16 entradas de 4 KB. DECIDIDO:
   `nexbeat_l` = llave aleatoria L (+ NEXO ID) y, si cabe (≤ 14 × 3 900 bytes: medido, la cuenta con 1 contacto ocupa ~6,7 KB y cada contacto ~0,22 KB → unos 200 contactos), la cuenta cifrada con L en
   `nexbeat_c0…`; si no cabe, solo L, y la copia del teléfono se abre con L sin contraseña (por eso L también envuelve D en el
   archivo). Nube SOLO si va cifrada de extremo a extremo con el bloqueo de pantalla (`isEndToEndEncryptionAvailable` →
   `setShouldBackupToCloud(true)`); si no, solo en el teléfono. Se refresca al cambiar la cuenta; mientras se recupera con Fénix no se
   pisa. PENDIENTE DE TELÉFONO REAL: que sobrevive a desinstalar/reinstalar (Google: con «Copia de seguridad» activada en Ajustes →
   Google) y que vuelve en un teléfono reseteado al restaurar la cuenta de Google.
4. **Fénix con guardianes que se ajustan a los contactos que hay:**

   | Contactos | Confirman | Además |
   |---|---|---|
   | 4 o más | 1 en persona (Bluetooth, obligatorio) + 3 por internet | aviso 24 h |
   | 3 | 1 en persona + 2 por internet | aviso 24 h |
   | 2 | 1 en persona + 1 por internet | aviso 48 h |
   | 1 | ese contacto en persona + PIN de Fénix | aviso 48 h |
   | 0 | — (solo copia del teléfono o de Google) | — |

   Confirmar = un toque («Sí, es él/ella»). Las piezas se rehacen solas con la regla nueva al cambiar los contactos.
5. **Rapidez sin perder seguridad: la cuenta se usa YA; el aviso no frena.** Al juntar las confirmaciones la cuenta
   vuelve al momento (chats, llamadas). Durante el aviso (24/48 h) todos los contactos ven «X recuperó su cuenta en
   otro teléfono» y el teléfono anterior (si sigue vivo) o cualquier guardián puede tocar «No fue él»: entonces la
   llave nueva se revoca y los contactos dejan de confiar en ese teléfono.
6. **Teléfono usado con restos de otra cuenta:** sin su contraseña o su bloqueo de pantalla nadie la abre. «Crear
   cuenta» la ignora y la reemplaza, preguntando antes: «Había una cuenta en este teléfono; ya no se podrá recuperar
   desde aquí. ¿Seguir?» (por si es el mismo dueño que se equivocó de botón). HECHO (06-12): «restos» = la llave de otra cuenta en
   Google Block Store de este teléfono (lo único que una instalación nueva puede ver sin preguntar). La pregunta sale al frente con
   «Seguir y crear una cuenta nueva» (borra lo de Block Store), «Es mía: recuperarla» (= «Ya tengo cuenta») y «Volver».
- Pruebas (fase 3, puntos 1–3 y 6): `tests/sim/copiacuenta.js` (simulador de los métodos nativos en `tests/sim/mock_copia.js`: solo con
  `opts.telefono`, el almacenamiento del teléfono que sobrevive a desinstalar). Roja con la base, verde; contrapruebas sin GCM (T1, R2),
  sin refresco (C3), sin la pregunta (G3) y sin Block Store (G2). H1/H2: cuenta de 300 contactos → en Google solo la llave y el archivo
  se abre con ella sin contraseña.

## Archivos
- `src/fenix/fenix.js` (en la APK): todo lo anterior. Estado del dueño en `nexo_fenix.json` y sus segmentos de
  mensajes en `nexo_fenix_msgs.json`; lo que se guarda de otros en `nexo_fenix_store.json` (`owners` y `segs`).
- Paquetes de control: `fp`, `fo`, `fq`, `fd`. Entregas (`put`) y respuestas de recuperación (`rec`) van como
  archivo con `meta.type = 'fenix'` (flujo fiable de siempre; no se muestran en el chat).
- Fase 3 (06-12), copia de la cuenta: `src/fenix/cuenta_datos.js` (la cuenta como datos: misma forma que `Fenix._account()`, y la
  escritura de la cuenta recuperada como `Fenix._restore()`; módulo aparte porque fenix.js lo cambiaba a la vez la sesión de los puntos
  4–5: cuando se junten, `_account`/`_restore` pueden llamar a estas funciones), `src/fenix/copia_cripto.js` (cifrado, sin estado),
  `src/fenix/copia_cuenta.js` (estado `nexo_copia.json`, refresco, Block Store, `copiaResetMark` para el «rs» del kx en `ble_keys.js`),
  `src/ui/cuenta_inicio.js` (portada, «Ya tengo cuenta», oferta, avisos, Ajustes) y Kotlin `PluginCopia.kt` (métodos `copiaCrear`,
  `copiaAbrir`, `copiaEscribir`, `copiaLeer`, `bsLeer`, `bsGuardar`, `bsBorrar`).
- Pruebas: `tests/sim/fenix.js`; fase 3 (copia): `tests/sim/copiacuenta.js`.
