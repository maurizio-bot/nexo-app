> **Estado del documento (06-12 noche):** APROBADO por el dueño 06-12 ~21:45 México · **pasos (a), (b), (c), (d) y (e) HECHOS** (sin APK; ver «Hecho» al final) · pendiente: lo nativo (ver notas) y juntar las ✓✓ de grupo · tipo: diseño + plan · índice: `docs/INDICE.md`

# Presencia y carga en los relés (que el tráfico dependa de lo que hace el usuario, no del tamaño de su lista)

## Por qué (diag. S24 3229, 05-12 19:34)
465 saludos/h de un solo teléfono (≈1300 publicaciones con las copias): nos.lol, nostr.mom y primal nos frenaron («too many gift wraps
from this address») y los textos a Stefany esperaron hasta 173 s «en espera». Causa: el saludo es UN sobre por contacto y sale al volver a la
app (a TODOS), cada 60 s a cada contacto en línea, al abrir chat/escribir y como respuesta a cada saludo; cada sobre va a los 4–6 relés del
contacto (`politica_reles.js destinos()`), y un mensaje de grupo es un sobre por miembro (`groups.js sendText`). Nunca se midió el volumen
(pruebas con 2–3 teléfonos, relé de prueba sin límite por defecto): por eso salió tarde.

## Condiciones (dueño + Claude, 06-12)
1. **Un aviso de presencia por persona**, no uno por contacto: sobre reemplazable (el relé guarda solo el último) con una etiqueta que solo
   mis contactos calculan (rota cada cierto tiempo, para que el relé no sepa quién habla con quién) y cifrado con una **llave de
   presencia** que se da a cada contacto al agregarse (y a los de ahora, por el canal cifrado de siempre). Lleva lo que hoy lleva el
   saludo: «dónde leo», token FCM, onion, build. Los mensajes no cambian.
2. **Al volver a la app no se saluda a nadie**: se publica mi aviso (si el último tiene > 2 min). La suscripción que ya está abierta trae
   el de cada contacto sin pedirlo.
3. **Al abrir un chat o enviar**: se mira el aviso de ESE contacto (gratis). Saludo directo solo si su aviso tiene > 2 min, como mucho 1
   por contacto y ENTRADA a la app (entrada nueva = volver tras ≥ 10 min fuera). Tiempo Y acciones (dueño).
4. **Un saludo no se contesta con otro saludo.**
5. **Prioridades cuando un relé no da cupo** (orden del dueño): mensaje, saludo/presencia y ✓✓ NUNCA se recortan; estados solo si es
   grave; la sincronía es lo PRIMERO que se recorta (se rehace después).
6. **Regla de diseño: los sobres son proporcionales a las acciones** (mensajes, chats abiertos), nunca al número de contactos de la lista.
7. **Grupos: un solo sobre por mensaje** con la llave del grupo (etiqueta del grupo), no uno por miembro. Las ✓✓ de grupo: juntarlas
   (pendiente de diseño fino: concierto de 500).
8. **Hasta 2 copias aceptadas, no a todos sus relés**: los 2 mejores de los que lee el destino (aceptación, rapidez del OK, sin castigos,
   más hueco libre mío este minuto), rotando; si uno no da OK a tiempo, el siguiente. Si solo lee 2, esos 2. Cerca del tope aprendido de
   un relé, se desvía a otro de los suyos antes del castigo.
9. **Compatibilidad**: con builds viejas (sin llave de presencia) se sigue el saludo de hoy, solo con ellas, hasta que actualicen.

## Números (tools/modelo_trafico.cjs; validado: 503 sobres/h modelo vs ~580 medidos)
Por hora, perfil «app secundaria» (supuesto), 50 contactos, grupos de 26, 6 relés:

| usuarios | hoy | 1–7 | 1–8 |
|---|---|---|---|
| 50 | 20 k | 1,4 k | 573 |
| 1 000 | 525 k | 37 k | 15 k |
| 100 000 | 52,5 M | 3,8 M | 1,5 M |
| pico 1 usuario en 1 relé/min (mediana · p99) | 47 · 84 | 2 · 6 | 1 · 3 |

Nos frenaron a partir de 37/min (nos.lol), 47 (nostr.mom), 96 (primal). Relé propio (VPS, decisión de dinero del dueño): no hace falta
todavía con 1–8.

## Plan (orden) y pruebas
- **Prueba roja antes** en `tests/sim`: N contactos (≥ 30) con el código real, 1 h simulada con entradas/salidas de la app, cuenta de
  sobres publicados por tipo y por relé/min; umbral: pico por relé y usuario < 10/min y saludos ∝ acciones. Debe salir ROJA con la 3231.
- Pasos: (a) 4 + 3 (quitar contestar y el saludo a todos al volver; saludo por acción) · (b) 8 (2 copias) · (c) 1–2 (llave de presencia,
  sobre reemplazable, etiqueta rotatoria, compatibilidad 9) · (d) 7 (grupo con un sobre) · (e) 5 (cupo con prioridades). Cada paso:
  roja → verde → contraprueba; prepush; UNA APK con todo.
- Riesgos a vigilar: «en línea» que tarda más en verse (medir con la prueba: < 5 s al abrir chat), contactos con build vieja, el ✓ solo
  con OK de un relé que el destino lee (ya existe).

## Hecho (06-12 noche, sesión «Optimización ExoChat»; sin APK todavía)
- **Prueba** `tests/sim/traficoreles.js` (en `ci.js`, tag TRAFICORELES): NetLink real, reloj falso, 1 h, 30 y 60 contactos (mitad en línea con
  saludo cada minuto, una pregunta cada 5 min). **3231: 1110 saludos/h con 30 y 2220 con 60, pico 31 y 61/min → ROJA. Ahora: 24 y 24,
  pico 4, 26 avisos de presencia, en línea al abrir el chat en 1 s → VERDE.** Contrapruebas: contestar todo saludo, saludar a los pv al
  volver o repreguntar al reabrir el chat → roja.
- **(c) aviso de presencia** `src/net/net_pres.js`: kind 30078 reemplazable (d = «nx»), firmante = HMAC(llave, ventana de 6 h) (rota),
  AES-GCM con la llave (AAD con la ventana), TTL 20 min. Sale al conectar, al volver (si el último tiene > 2 min o decía «fuera»), cada 100 s
  a la vista y al irme (v = 0). Lleva lo del saludo (`_helloFields`). En línea = oído < 150 s, como siempre: el aviso «a la vista» cuenta como oírlo (cada 100 s, no 5 min como el modelo: «en línea» igual de al día que con el saludo de cada minuto, por ~1 sobre cada 100 s a la vista); un «me voy» más nuevo que lo último oído lo da por ido. Suscripción:
  segundo filtro `{kinds:[30078], authors}` (net_relays `_subscribe`). Llave (`pk`) en cada saludo y en el PRIMER sobre a cada contacto
  (`presSent`); `hp` = la suya que tengo (si no cuadra, se la doy otra vez); `pv` = mi build sabe de presencia (`state.peerPv`).
- **(a)** Con quien tiene `pv`: al volver/actualizar/cambiar dónde leo, UN aviso y ningún saludo; al abrir el chat, saludo-PREGUNTA (`q`)
  solo si su aviso tiene > 2 min y una por contacto y entrada (entrada = volver tras ≥ 10 min); solo se contesta la pregunta (`rp`, que
  no se contesta). **Decisión de Claude:** la condición 4 se cumple para todo salvo la pregunta de abrir el chat: contestarla es ∝ acciones
  (regla 6) y es lo que deja «en línea en < 5 s» (riesgo vigilado). A los dormidos (> 30 min sin señales) ya no se les saluda, ni en fila
  (su app, al volver, me saluda y le contesto). Builds viejas (sin `pv`): saludo de siempre, solo con ellas (condición 9).
- **(b) 2 copias** (`net_publish _publishNow`, puro en `reles_puntos.js` `elegirCopias`/`cercaDelTope`): con su anuncio de «dónde leo», 2 copias
  en los 2 mejores de los suyos (fuera los que están cerca de su tope —le queda ≤ 20 %—, luego puntuación, luego hueco libre; rota entre
  los que están a 0,2 del mejor); el resto es reserva: si una copia no da OK en 4 s o dice que no, sale a la siguiente (la tardía que luego
  dice OK también cuenta). El ✓ sale con el PRIMER OK (de uno que lee, como antes); las copias que falten siguen en segundo plano. Sin
  anuncio, como siempre (a todos los míos). Prueba `tests/sim/doscopias.js`: **base 4 copias por sobre y 5 al relé con tope 5 → ROJA;
  ahora 2 copias, reparto 8/9/12/11 entre 4 relés, el mudo y el que rechaza pasan al siguiente, 4 al relé con tope 5 → VERDE.**
  Contrapruebas: sin tope de copias, sin reserva por tiempo, sin desvío o sin rotar → roja.
- **(d) grupo con un sobre** (`src/ui/group_sobre.js`, `src/net/net_grp.js`): llave de REMITENTE por miembro y grupo (como las «sender keys»;
  atada a la lista: si cambia, llave nueva y quien salió no lee lo siguiente), en mis sobres por miembro (gv = 1 siempre; gk mientras alguno no la
  tenga confirmada y una vez por hora: no carga de más lo que va por Bluetooth/Jump). A los miembros con
  build nueva que ya tienen mi llave (✓✓ de un sobre que la llevaba), con la app a la vista (aviso «a la vista» o saludo de su app < 150 s)
  y que sé dónde leen: UN sobre (kind 1059, etiqueta del grupo que rota cada día, cifrado AES-GCM con mi llave, firmado con mi clave de
  identidad) en los relés que los cubren (hasta 2 de cada uno). Su copia por miembro no sube por internet (net.send la deja GUARDADA en el
  calendario con el sobre del grupo: si no confirma, el calendario la reenvía como siempre); Bluetooth/Wi-Fi/Jump siguen igual. Builds
  viejas: el de siempre, solo a ellas (9). Quien lo abre comprueba la firma y lo mete como un mensaje suyo por internet (sus ✓✓ salen como
  siempre). Prueba `tests/sim/gruposobre.js` (4 teléfonos solo por internet, D build vieja): **base 12 sobres para 4 mensajes → ROJA; ahora
  4 de grupo + 4 a D, todo llega en ~2 s y ✓✓ → VERDE.** Contrapruebas: sin cubrir a nadie, o sin dejar entrar lo de dentro (llega tarde por
  el calendario) → roja.
  **Etiqueta SECRETA (06-12, seguridad, aprobado por el dueño):** la etiqueta salía solo del id del grupo (quien lo conociera —un ex miembro,
  quien vio una invitación— podía vigilar en los relés cuándo y cuánto habla el grupo). Ahora sale de la **llave de remitente** de quien manda:
  `HMAC(llave, «nexo-gtag2|id|dia|fecha»)` → escalar → etiqueta (`net_grp._grpTag`). Una etiqueta por remitente: rota cada día, cambia con
  la lista de miembros (la llave es nueva si la lista cambia) y quien recibe sabe de quién es sin probar todas las llaves. Cada miembro
  escucha la de cada otro miembro de AHORA (`group_sobre.sobreListenKeys`: llave de ahora hoy y ayer, la anterior hoy); con una llave nueva
  se re-suscribe (como mucho cada 3 s, sin perder ninguna). Además se cerró una fuga: el aviso de «expulsado» llevaba la llave NUEVA al
  expulsado (la llave cambia justo en ese mensaje); ahora un sobre que va a alguien fuera de la lista no lleva la llave. Sin compatibilidad
  con la etiqueta anterior: nunca salió en una APK (todo esto sigue sin APK). Prueba `gruposobre.js` G5/G6: **base → ROJA** (con el id se
  calculaba la etiqueta; el expulsado calculaba la de lo siguiente); **ahora VERDE**, todo llega en ~2 s.
- **(e) cupo con prioridades** (`politica_reles.js` `CUPO_PARTE`/`limitePrio`/`cabePrio`, `net_publish _prioPaquete`): mensaje, saludo/presencia
  y ✓✓ = todo el tope y esperan su sitio (≤ 20 s); estados (ids en `ble._estadoOut`, estados.js) hasta el 80 %; la sincronía («sd» y el
  reenvío de lo que vio que falta) la mitad, sin esperar (se rehace). Antes la mitad era del saludo. Prueba `tests/sim/cupoprio.js`: **base:
  saludo y ✓✓ recortados (alta 6/8), estados 3/3 → ROJA; ahora alta 8/8, estados 2/3, sincronía 0/3, el relé nunca pasa de 10 → VERDE.**
- **Decisiones de Claude:** (b) con el ✓ en el primer OK (no se espera a la segunda copia: el ✓ no se retrasa); (d) la etiqueta del grupo sale
  del id del grupo (no de la lista): si dos miembros tuvieran listas distintas, igual se oyen (que llegue manda); un expulsado podría
  calcularla y ver CUÁNDO hay tráfico, nunca leerlo (la llave rota) — **para el dueño (seguridad):** si prefiere atarla a la lista; (d) las
  llaves de remitente se guardan en `nexo_groups.json` como el resto del grupo; (d) solo con la app a la vista porque la parte nativa no
  conoce el sobre del grupo (con la app cerrada, el de siempre: el aviso nativo no se pierde).
- **Pendiente / notas:** el nativo (NetBg) contesta la pregunta sin `pk` (la llave llega en el primer mensaje o en un saludo de la app);
  rotar la llave al BORRAR un contacto (hoy no rota: un borrado podría seguir viendo «en línea»); la parte nativa (RelayPolicy.kt / NetBg)
  **ya hace 2 copias y prioridades (06-12 noche: `RelayPolicy.elegirCopias`/`Copias`/`limitePrio`/`cabePrio`, mismos vectores
  `politica_reles.json`; `NetBgRelesTest.dosCopiasConReserva`: base 4 copias → ROJA, ahora 2, rota y la reserva entra tras un «no» → VERDE;
  puntuación fija 0,5 en el nativo: sin estadística propia de relés)** y
  no escucha la etiqueta de los grupos (por eso el sobre de grupo es solo para quien tiene la app a la vista); **✓✓ de grupo sin cambiar:
  una por miembro de vuelta (juntarlas: diseño fino pendiente, concierto de 500)**; las claves de identificación (AUTH) se cortan a 40: con
  muchos contactos las de los grupos pueden quedar fuera (relés con NIP-42 no darían el sobre del grupo: llega la copia del calendario);
  e2e con teléfonos simulados de dos builds nuevas viéndose por el aviso.
