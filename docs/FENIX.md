# Protocolo Fénix — fase 1: la cuenta; fase 2: los mensajes

> **Estado del documento (03-12):** VIGENTE · tipo: diseño · prioridad 🟢 · índice: `docs/INDICE.md`

Definición del dueño: `docs/historial/NEXO_CONTEXTO.md`, sección 7. Decisiones del 22-10-2026:

| Pregunta | Decisión |
|---|---|
| Qué se protege primero | La **cuenta**: Nexbeat ID, claves de cifrado (identidad y protocolo 2) y contactos con sus claves. Mensajes y archivos, después |
| Nodos de confianza | Los **contactos**. Automático: al llegar al mínimo de contactos arranca solo; el usuario no hace nada |
| Regla de 10 / 20 | Con **10 contactos**, primera copia (10 fragmentos, uno por contacto). Con **20**, segunda copia (cada fragmento en 2 contactos) |
| Contacto perdido | Si deja de responder al pingeo, se da por perdido y su fragmento se recrea en otro contacto |
| Clave maestra | Aleatoria (256 bits). La huella / Face ID **no** puede recuperarla en un teléfono nuevo (Android nunca entrega la huella; solo abre una llave del chip de ese teléfono): la recuperan los contactos |
| Recuperar en un teléfono nuevo | Los contactos **confirman** ("¿es él / está contigo?"). Con 6 de 10 vuelve la cuenta |

## Cómo funciona

1. **El Sacrificio.** Al tener 10 contactos con Nexbeat 2714+ (protocolo 2 y `fx:1` en el kx), el teléfono crea la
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
4. **El Renacimiento.** En un teléfono nuevo: Perfil → **Recuperar cuenta (Fénix)**. El teléfono busca Nexbeat
   cerca, se conecta de paso y pide (`fq`). A cada contacto que guarda trozos le sale "Un teléfono nuevo pide
   recuperar su cuenta: ¿quién es?" con las personas cuyos trozos guarda. Al elegir, envía su trozo y la copia
   cifrados para ese teléfono. Con 6 trozos: K → se descifra la cuenta (la autenticación de AES-GCM comprueba
   que todo es correcto) → se escriben Nexbeat ID, identidad, claves del protocolo 2 y contactos → la app se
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

## Fase 3: recuperación rápida (APROBADA por el dueño 05-12; puntos 1, 2, 3 y 6 y puntos 4 y 5 HECHOS 06-12, ver «Fase 3: lo hecho»)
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
2. **Copia en el teléfono (para todos, con o sin Google):** la cuenta (lo mismo que fase 1: Nexbeat ID, identidad, claves del protocolo
   2, contactos con sus claves; y el nombre fijado) cifrada con contraseña. HECHO (06-12) y CAMBIADO por el dueño (07-12, abajo):
   archivo `Nexbeat-cuenta.nexbeat` en Documentos/Nexbeat. Para RECUPERAR, el selector de Android (`ACTION_OPEN_DOCUMENT`, sugerido en
   Documentos/Nexbeat, un toque): tras reinstalar, Android 13+ no deja leer un archivo de la instalación anterior sin él. Cifrado (`src/fenix/copia_cripto.js`): la cuenta con una
   llave aleatoria D (AES-256-GCM); D envuelta con la contraseña (PBKDF2-SHA256, 600 000 iteraciones, sal de 16 bytes) y, con Google,
   también con L (abajo). Datos adicionales: formato, versión, parte, Nexbeat ID, iteraciones y sal. D se guarda en la app (cifrado en
   reposo) → la copia se REFRESCA sola (contacto nuevo o quitado al momento; claves, cada minuto) sin pedir la contraseña.
   Contraseña de 8 o más. Sobrevive a desinstalar; a un reseteo no (el usuario puede copiarla fuera; y está Fénix). `allowBackup=false` sigue.
   **DECISIÓN DEL DUEÑO (07-12): interruptor y lugar automático.** (a) Ya NO se ofrece sola (antes, con el primer contacto y otra vez a
   los 7 días). (b) Ajustes → Copia de seguridad: interruptor «Copia en este teléfono», APAGADO por defecto; al encenderlo se pide la
   contraseña y la copia se crea SOLA; al apagarlo deja de actualizarse (se olvida D) y se borra el archivo (si no se puede, se dice:
   «bórralo tú en Documentos › Nexbeat»). El aviso «La copia de tu cuenta ya no se actualiza» solo con el interruptor encendido. (c) Lugar
   AUTOMÁTICO, sin elegir carpeta (se quitó `ACTION_CREATE_DOCUMENT`): Android 10+ con MediaStore en `Documents/Nexbeat/Nexbeat-cuenta.nexbeat`
   (sin permisos; el archivo es de esta instalación y se reescribe con el refresco). Si el archivo de antes ya no se puede reescribir
   (el usuario lo borró, o tras reinstalar es de la instalación anterior), se crea otro (Android lo llama «Nexbeat-cuenta (1).nexbeat») y
   se sigue, sin aviso; el aviso queda para cuando no se puede escribir en ningún sitio. Android 8–9: archivo directo en Documentos/Nexbeat
   con el permiso de almacenamiento (un «Permitir», sin elegir carpeta); si lo niega, el selector como ÚLTIMO RECURSO (solo ahí, comentado
   en `PluginCopia.kt`). Recuperar igual (un toque); tras recuperar con el archivo, el interruptor queda encendido y se sigue
   refrescando ese archivo (o uno nuevo si no se puede reescribir). Cifrado y Google Block Store, sin cambios.
   PORQUÉ (dueño 07-12): la copia es decisión del usuario, no algo que la app le pregunta en medio de su uso (el primer momento decide si
   se queda); y elegir carpeta en el selector era un paso que confundía y en el que se podía guardar donde no sobrevive o no se encuentra.
   Con un lugar fijo, «Ya tengo cuenta» siempre sabe dónde está. Límites: tras reinstalar en Android 10+ el archivo viejo no se puede
   reescribir ni borrar desde la app (queda junto al nuevo, ambos se abren con la misma contraseña); en Android 11+ un archivo de otra
   instalación tampoco se ve sin el selector.
3. **Copia en Google Block Store** (solo con servicios de Google; sin ellos el nativo contesta «no disponible» y no pasa nada).
   HECHO (06-12, `PluginCopia.kt`, `play-services-auth-blockstore:16.4.0`): límite real de Google, 16 entradas de 4 KB. DECIDIDO:
   `nexbeat_l` = llave aleatoria L (+ Nexbeat ID) y, si cabe (≤ 14 × 3 900 bytes: medido, la cuenta con 1 contacto ocupa ~6,7 KB y cada contacto ~0,22 KB → unos 200 contactos), la cuenta cifrada con L en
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
  `opts.telefono`, el almacenamiento del teléfono que sobrevive a desinstalar; desde 07-12 replica MediaStore: lo creado es de esa
  instalación). 07-12: C1 sin ofrecimiento e interruptor apagado, C2 sin selector en Documents/Nexbeat, C4 borrada → otra sola y sin
  dónde escribir → aviso, C5 apagar borra y no actualiza, R3 interruptor encendido tras recuperar, R5 archivo anterior no reescribible →
  uno nuevo (roja con la base: no hay interruptor). Roja con la base, verde; contrapruebas sin GCM (T1, R2),
  sin refresco (C3), sin la pregunta (G3) y sin Block Store (G2). H1/H2: cuenta de 300 contactos → en Google solo la llave y el archivo
  se abre con ella sin contraseña.

### Fase 3: lo hecho de los puntos 4 y 5 (06-12)
- **Regla** (`fenix_regla.js`, `fxRule`): n = contactos válidos → trozos `n` (1, 2, 3, 4 con 4–5, 6 con 6–9, 10 con 10+) y
  confirmaciones `t = min(n, 4)`; con 1, además PIN. Las piezas se rehacen solas (versión nueva) al crecer, al perder o cambiar un
  guardián y al pasar de la regla vieja a la nueva (`s.redo`). Con 1 contacto sin PIN, Fénix espera al PIN (Ajustes → Fénix).
- **En persona, criptográfico:** K = K_bt ⊕ K_sh ⊕ K_pin. K_sh con Shamir t de n; K_bt entera en cada guardián, que la entrega SOLO si
  la petición llegó por un enlace Bluetooth directo (`fxDirect`: ni `net:`/`lan:`, ni sobre de Jump, ni saltos). K_pin =
  Argon2id del PIN (07-12: 64 MiB, 3 pasadas, sal aleatoria de 16 bytes; antes PBKDF2-SHA256 600 000 vueltas); se guarda la llave
  derivada, nunca el PIN.
- **PIN de Fénix (dueño 07-12, aprobado):** de 8 a 12 cifras (solo se usa con 1 contacto). Argon2id en WebAssembly (`hash-wasm`, MIT;
  la CSP permite `'wasm-unsafe-eval'`, que no deja evaluar JavaScript); sin WebAssembly, el mismo cálculo en JavaScript
  (`@noble/hashes`, más lento, mismo resultado). El perfil va en `pz.i` (1000000001 = Argon2id 64 MiB/3/1) además de `pz.kdf` y `pz.v`:
  un guardián con la app de antes solo guarda y devuelve `s` e `i`, y con eso basta. Las copias hechas con PBKDF2 (`i` = vueltas) se
  siguen abriendo; un PIN de antes sale en Ajustes → Fénix como «del formato anterior» (cambiarlo). Al recuperar, tras cada PIN
  equivocado se espera 15 min, 30, 1 h, 2 h… (`nexo_fenix_pinlock.json`, sobrevive a reiniciar; durante la espera ni se prueba).
  `setPin` apunta en el diagnóstico cuánto tarda Argon2id en ese teléfono.
- **Archivos que no se leen (07-12):** «no existe» ≠ «no se pudo leer» ≠ «dañado» (`fenix_archivo.js`). Cada archivo (estado,
  lo guardado de otros, segmentos, PIN) tiene su copia `<nombre>_copia.json` (al cambiar lo importante o cada 10 min) y se usa si el
  principal no sirve. Si no se puede leer, esa parte queda en pausa sin escribir encima y se reintenta en cada vuelta; el estado dañado
  sin copia se aparta (`_roto.json`), Fénix queda en pausa con aviso y «Volver a proteger mi cuenta» lo rehace. Las llaves (la de ahora y
  las anteriores) van además en `nexo_fenix_llaves.json`: rehecho desde cero, los segmentos viejos se siguen abriendo. Si un guardián
  contesta el pingeo con una versión más nueva que la del dueño, el dueño salta por encima (antes la rechazaba para siempre).
- **Por internet:** el teléfono nuevo no es contacto de nadie, así que petición (`fq`) y respuesta (`rec`, cifrada de extremo a
  extremo para su clave) van por el buzón por Nexbeat ID de `net_link` (`sendFenix`, `t:'fx'`; el del alta por ID: llega aunque el otro
  no esté en línea, los relés lo guardan 7 días). Orden: primero uno en persona (su respuesta trae K_bt y la lista de guardianes `gs`),
  después se pide a los demás por internet y se sigue buscando de cerca. Por internet la copia solo viaja si es pequeña (la trae el de
  en persona). Confirmar = un toque («Es X» de cerca; «Sí, es X» por internet, con aviso de asegurarse antes).
- **Compatibilidad:** trozos de la regla vieja (sin K_bt) siguen recuperando (se prueba K = interpolación). El dueño con estado viejo
  migra solo en la siguiente vuelta. Un guardián con una build anterior guarda su trozo pero no da K_bt ni contesta por internet:
  sirve en persona junto a otro guardián actualizado. Al rehacer pedazos la llave cambia; las anteriores van en la copia (`ks`) y los
  segmentos de mensajes hechos con ellas se siguen recuperando (antes se perdían al rehacer).
- **Aviso y «No fue él»** (`fenix_aviso.js`, `fenix_rev.js`, `ui/fenix_aviso_ui.js`): al recuperar, el teléfono nuevo crea un id de
  dispositivo `rd` (16 bytes al azar, no va en la copia), lo anuncia en su kx y manda a todos sus contactos y a su propio buzón el
  aviso `fa` (firmado con la identidad de la cuenta) durante 24 h (3+ trozos) o 48 h (1–2). Cada contacto lo ve desde que le llega
  (ventana acotada a 24–48 h); los guardianes y el teléfono anterior (con su desbloqueo, como Fénix Entorno 3150) tienen «No fue él».
  El `fn` va firmado por el guardián con SU clave + la lista de guardianes y contactos firmada por el dueño al respaldar (`ros`), a
  todos los contactos de la lista y al buzón de la cuenta. Quien lo acepta: descarta lo que llegue de ese teléfono (enlace cuyo kx
  trae ese `rd`, o sin kx: Jump/puente), no le manda nada (`FENIX_REVOKED`), deja internet en pausa con ese contacto (saludo y escucha
  nativa) y muestra «Ya no se confía en el teléfono nuevo de X». El teléfono nuevo también se entera.
- **API para «Ya tengo cuenta»:** `bleInterface.fenix.startRecovery(nombre)`, `recoveryState()` → `{ active, done, owner, got, need,
  bt, needPin, asked, net }`, `recoveryPin(pin)`, `cancelRecovery()`; evento `nexo:fenix:recovery` (`searching`, `asking`,
  `progress`, `need_bt`, `need_pin`, `pin_bad`, `pin_locked` —estos dos con `until`—, `cancelled`) y `nexo:fenix:restored`. El PIN lo
  pide `fenix_aviso_ui.js` solo (y, en la espera, dice a qué hora se puede volver a probar).
- **Límites (honestos):** (1) quien junta t guardianes de acuerdo (uno de ellos da K_bt) recupera sin el dueño, como antes; (2) con 1
  contacto, ese guardián tiene K_bt, K_sh, la sal y la copia: puede probar PINs fuera de línea; desde el 07-12 lo frenan el PIN de 8
  cifras y Argon2id (memoria por intento), no lo impiden; las esperas solo frenan los intentos dentro de la app; (3) «en persona» = la petición llegó por un enlace Bluetooth
  directo: un cómplice cerca del guardián que retransmita por radio (ataque de relé) lo burla, por eso el guardián ve la pantalla y
  confirma a la persona; (4) quien recuperó tiene la clave de identidad: puede leer lo que se mande a esa cuenta por internet (por eso
  internet queda en pausa tras «No fue él») y con una app modificada puede no mandar su `rd` y pasar por el teléfono anterior en un
  enlace de cerca; separar del todo exige cambiar de llave (Fénix Entorno, oculto); (5) los guardianes conocen los Nexbeat ID de los
  contactos del dueño (lista firmada, para poder avisarles); (6) el aviso se ve al abrir Nexbeat (el buzón de internet no se escucha
  con la app cerrada); (7) un «No fue él» no se deshace desde la app (el dueño de verdad habla con sus contactos y recupera otra vez).
- **Dos fallos de antes que salieron al probar (arreglados):** (a) de cerca, el teléfono nuevo se conectaba «de paso» a los
  contactos (anuncian código rotativo) pero nunca les preguntaba «quién eres»: la conexión se cerraba «sin uso» y no se pedía nada
  (ahora `_identifyNearby`, como «Agregar»); (b) un guardián con enlace heredado al arrancar cuyo kx no llegaba en esa sesión nunca
  entraba en `peers` y su pedazo nuevo no salía: se le pide el kx (`_askKx`, cada 20 s).
- Pruebas: `tests/sim/fenix3.js` (regla, K_bt, PIN, migración, contraprueba «todo por internet», recuperación 1 en persona + 3 por
  internet, aviso, «No fue él» y uno falso); `tests/sim/fenixpin.js` (07-12: archivos que no se leen, PIN de 8 cifras con Argon2id,
  esperas, copia de PBKDF2 y guardián con la app de antes).

## Seguridad 07-12 (APROBADO por el dueño): PIN con el guardián, candado de Google y borrar lo viejo al rotar
- **A. PIN con el guardián (OPRF, `src/fenix/fenix_oprf.js`, Kotlin `FenixOprf.kt`).** Con 1 guardián, K_pin = HKDF(a2 ‖ x(k·P)), a2 =
  Argon2id del PIN, P = hash_to_curve(etiqueta | dueño | a2) cegado con r; k = llave EC P-256 del guardián en su Keystore
  (PURPOSE_AGREE_KEY, Android 12+; StrongBox si lo acepta, si no TEE), una por cuenta custodiada, que NO sale (ECDH: solo la x; la x
  de r⁻¹·(k·B) es la misma con los dos puntos posibles, así que no hay que elegir). El guardián CUENTA cada evaluación antes de
  contestar (almacén cifrado en reposo `nexo_fenix_oprf.json`): 15 min, 30, 1 h… y bloqueo a los 10 hasta que el dueño esté con él en
  persona (pingeo firmado por Bluetooth directo); la prueba de éxito HMAC(vk, reto) (vk = HKDF(K,'vk'), lo da el dueño) pone a cero.
  Solo evalúa para una petición confirmada en pantalla, de esa cuenta y por Bluetooth directo. P sale de a2 (no del PIN) para que la
  **migración** sea sola: cuando el dueño está con su guardián (kx `fo:2`) se da de alta y se rehacen los pedazos sin pedir el PIN;
  mientras, las copias viejas siguen valiendo. **Corte** `FX_PIN_CORTE` = 01-03-2027: desde entonces, sin OPRF, ni PBKDF2 ni PIN de
  menos de 8 cifras. Paquetes `fe` (evaluar; el del dueño firmado con B dentro de lo firmado), `fr`, `fk`.
  **Límites (honestos):** un guardián con root o la app instrumentada puede pedir evaluaciones a su Keystore sin contar: cada PIN le
  cuesta una operación del chip (ms en TEE, ~0,1 s en StrongBox) además de Argon2id: con 8 cifras, días en TEE; frena, no impide. Sin
  Android 12 en el guardián no hay OPRF (sigue Argon2id solo). Un dueño con PIN de PBKDF2 y guardián sin OPRF tendrá que cambiar el
  PIN antes del corte (Ajustes ya lo pide).
- **B. Candado de Google (`copia_cripto.js` v2, `copia_cuenta.js`, `cuenta_inicio.js`).** Con PIN de Fénix o guardianes, la cuenta en
  Block Store (y el `wm` del archivo del teléfono) va con una llave M envuelta con HKDF(L ‖ a2) y con HKDF(L ‖ K_bt): «Ya tengo
  cuenta» pide el PIN de Fénix o «Pedir a un contacto que confirme» (Fénix tras arrancar; basta la K_bt de UN guardián en persona). Sin
  PIN ni guardianes, como antes y Ajustes → Copia de seguridad lo dice. Límite: quien tenga lo de Google (cuenta de Google + bloqueo de
  pantalla) puede probar el PIN fuera de línea (Argon2id frena); un guardián + Google abre.
- **C. Al rotar de época** todos los guardianes de la vieja reciben `fd` firmado con `n = 'hasta:<ep>'` (los que siguen, cuando ya
  tienen la nueva; los demás, cuando la nueva está en t); el guardián conserva lo más nuevo y, si borra todo, también la llave del
  Keystore de esa cuenta. Límite: un guardián malicioso puede no borrar.
- Pruebas: `tests/sim/fenixoprf.js` (OPRF, contador, bloqueo, migración, contraprueba del ataque X1, rotación C),
  `tests/sim/copiacandado.js` (candado de Google); simulador del Keystore `tests/sim/mock_oprf.js`.

## Archivos
- `src/fenix/fenix.js` (en la APK): todo lo anterior. Estado del dueño en `nexo_fenix.json` y sus segmentos de
  mensajes en `nexo_fenix_msgs.json`; lo que se guarda de otros en `nexo_fenix_store.json` (`owners` y `segs`).
- Paquetes de control: `fp`, `fo`, `fq`, `fd`. Entregas (`put`) y respuestas de recuperación (`rec`) van como
  archivo con `meta.type = 'fenix'` (flujo fiable de siempre; no se muestran en el chat).
- Fase 3 (06-12): `src/fenix/fenix_regla.js` (regla, llave en tres partes, PIN), `src/fenix/fenix_rec.js` (la recuperación, sacada
  de fenix.js por tamaño), `src/fenix/fenix_aviso.js` (aviso y «No fue él»; estado en `nexo_fenix_aviso.json`), `src/fenix/fenix_rev.js`
  (¿enlace del teléfono no confiable?), `src/ui/fenix_aviso_ui.js`; PIN en `nexo_fenix_pin.json`. 07-12: `src/fenix/fenix_archivo.js`
  (leer/guardar con copia, pausa y llaves aparte en `nexo_fenix_llaves.json`). Paquetes nuevos `fa` y `fn`; por el
  buzón de internet `t:'fx'` (`net_link.sendFenix`). Ganchos: `ble_receive` (descarta y apunta el `rd` del kx), `ble_send`
  (`FENIX_REVOKED`), `ble_keys` (`rd` en el kx), `net_link` (pausa con el contacto).
- Fase 3 (06-12), copia de la cuenta: `src/fenix/cuenta_datos.js` (la cuenta como datos: misma forma que `Fenix._account()`, y la
  escritura de la cuenta recuperada como `Fenix._restore()`; módulo aparte porque fenix.js lo cambiaba a la vez la sesión de los puntos
  4–5: cuando se junten, `_account`/`_restore` pueden llamar a estas funciones), `src/fenix/copia_cripto.js` (cifrado, sin estado),
  `src/fenix/copia_cuenta.js` (estado `nexo_copia.json`, refresco, Block Store, `copiaResetMark` para el «rs» del kx en `ble_keys.js`),
  `src/ui/cuenta_inicio.js` (portada, «Ya tengo cuenta», avisos, interruptor de Ajustes) y Kotlin `PluginCopia.kt` (métodos
  `copiaGuardar` (07-12, sustituye a `copiaCrear`/`copiaEscribir`), `copiaBorrar`, `copiaAbrir`, `copiaLeer`, `bsLeer`, `bsGuardar`,
  `bsBorrar`; permiso `almacen` solo para Android 8–9).
- Pruebas: `tests/sim/fenix.js`, `tests/sim/fenix3.js`; fase 3 (copia): `tests/sim/copiacuenta.js`.
