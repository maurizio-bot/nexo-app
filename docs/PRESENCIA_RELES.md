> **Estado del documento (06-12 noche):** APROBADO por el dueño 06-12 ~21:45 México · **pasos (a) y (c) HECHOS** (sin APK; ver «Hecho» al final); faltan (b), (d), (e) · tipo: diseño + plan · índice: `docs/INDICE.md`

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
  AES-GCM con la llave (AAD con la ventana), TTL 20 min. Sale al conectar, al volver (si el último tiene > 2 min o decía «fuera»), cada 2 min
  a la vista y al irme (v = 0). Lleva lo del saludo (`_helloFields`). En línea = oído < 150 s **o** su aviso «a la vista» < 170 s (y uno «me voy» más nuevo que lo último oído lo da por ido; con MI app oculta el aviso no cuenta). Cada 2 min y no 5 (modelo): «en línea» casi tan al día como con el saludo de cada minuto, por ~1 sobre cada 2 min a la vista. Suscripción:
  segundo filtro `{kinds:[30078], authors}` (net_relays `_subscribe`). Llave (`pk`) en cada saludo y en el PRIMER sobre a cada contacto
  (`presSent`); `hp` = la suya que tengo (si no cuadra, se la doy otra vez); `pv` = mi build sabe de presencia (`state.peerPv`).
- **(a)** Con quien tiene `pv`: al volver/actualizar/cambiar dónde leo, UN aviso y ningún saludo; al abrir el chat, saludo-PREGUNTA (`q`)
  solo si su aviso tiene > 2 min y una por contacto y entrada (entrada = volver tras ≥ 10 min); solo se contesta la pregunta (`rp`, que
  no se contesta). **Decisión de Claude:** la condición 4 se cumple para todo salvo la pregunta de abrir el chat: contestarla es ∝ acciones
  (regla 6) y es lo que deja «en línea en < 5 s» (riesgo vigilado). A los dormidos (> 30 min sin señales) ya no se les saluda, ni en fila
  (su app, al volver, me saluda y le contesto). Builds viejas (sin `pv`): saludo de siempre, solo con ellas (condición 9).
- **Pendiente / notas:** el nativo (NetBg) contesta la pregunta sin `pk` (la llave llega en el primer mensaje o en un saludo de la app);
  rotar la llave al BORRAR un contacto (hoy no rota: un borrado podría seguir viendo «en línea»); (b) 2 copias, (d) grupo con un sobre,
  (e) cupo con prioridades; e2e con teléfonos simulados de dos builds nuevas viéndose por el aviso.
