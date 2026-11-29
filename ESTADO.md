# 📌 ESTADO ACTUAL DE NEXO — LEER ESTO PRIMERO

> **Este archivo es el punto de encuentro entre el Claude de la compu (Claude Code) y el Claude del teléfono.**
> Quien entre —sea quien sea— lo PRIMERO que hace es leer este archivo para saber en qué punto está el proyecto.
> Vive en GitHub (rama `NEXOCHAT`), así que los dos lo pueden leer desde donde estén.

## ⭐ Regla del dueño (prioridad SIEMPRE)
**Funcional y robustez primero.** El error que aparece se resuelve **en el momento**, no se dejan cabos sueltos.
No preguntar «¿qué priorizo?» cuando hay un error o algo roto: se corrige. (Monetización/entretenimiento van después de que lo funcional esté firme.)

## 🔄 Cómo usar este archivo (la regla)
- **Claude de la compu (yo, Claude Code):** actualizo este archivo al terminar cada bloque de trabajo y lo subo a GitHub. Es lo primero que leo al empezar.
- **Claude del teléfono:** leé este archivo primero (pedí «traé la última versión de `ESTADO.md` de GitHub»). Si hacés algo nuevo:
  1. Anotalo en el apartado **«⚠️ Trabajo del teléfono sin subir»** de abajo.
  2. **Si podés escribir en GitHub:** commiteá tu trabajo a una rama (p. ej. `monetizacion-telefono`) y anotá acá el nombre de la rama. Así el de la compu lo trae.
  3. **Si solo podés leer GitHub:** avisale al dueño que el trabajo quedó en el teléfono, para que lo pegue en la compu. (Si no se sube a GitHub, el otro Claude NO lo puede ver.)
- **Dueño (Maurizio):** si trabajaste en el teléfono y quedó algo sin subir, decímelo en la compu y lo integro.

---

## Dónde estamos (actualizado: 2026-11-29 madrugada, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
- **29-11 06:25 México (Fable) — EMPEZAR AQUÍ.** APK subida a NEXOCHAT a las **06:23** (commit `e171543`; CI ~100 min: **revisarlo
  hacia las 08:10**; si falla, arreglar eso primero). **Lleva TODO: lo de la madrugada + la FASE 1b entera.** La subida de las 04:38
  (CI 3180) FALLÓ sin sacar APK por UNA prueba: `diagtend.js` buscaba `diagnosticos.json`, que desde hoy vive en el repo privado y en
  el CI no está (aquí pasaba porque el privado está clonado al lado). Corregido: si no está, prueba solo con el ejemplo.
  Batería local completa de la 1b: 3 fallos reales, corregidos y repetidos en verde con las cercanas: (1) de la APP: el reenvío por
  «causa APP» (el contacto acaba de saludar) pedía un toque FCM de más y gastaba el freno del siguiente mensaje → ahora va sin toque
  (`noWake`; `calnet.js` C4, `fcmwake.js`); (2) y (3) de las pruebas (`archivodoble.js` contaba la reentrada de «juntar»; `netmark.js`
  repetía un id ya guardado). Las 2 que fallan solo en este contenedor (Chromium): `fotocalidad.js` (pasa con
  `--disable-features=LocalNetworkAccessChecks`) y `estadovideo.js` (punto HEVC). Kotlin en verde.
  **SIGUIENTE (sesión nueva): revisar ese CI y empezar la FASE 2 de Bluetooth, paso 0** (ver viñeta «FASE 1b», al final).
  **Lleva** (todo junto, UNA APK): DOC2 «primeros 10 minutos», avance de la carga de estados (los dos del 29-11 madrugada, detalle en
  `docs/historial/ESTADO_traspaso_hasta_2026-11-29.md`) y lo de esta noche:
  1. **Relés, pausa por CLASE** (`politica_reles.js` + `RelayPolicy.kt`, vectores comunes; `net_publish.js`): el «no» de un relé a un
     sobre PESADO (trozo de archivo o ≥ 4000 caracteres) pausa solo lo pesado (`r.bulkLim`); a uno ligero pausa todo. «No» de política a lo
     ligero: se sondea a los 15 min → 30 → 60… 6 h (antes 6 h de golpe). «rate-limited»/«banned» pausan todo. El olvido cuenta desde el
     FIN de la pausa. Un solo clasificador (`motivos.deRele` usa `tipoLimite`; `policy`/`paid` como palabras enteras). Prueba `relepausa.js`.
  2. **Diagnóstico completo**: bloque «Relés (n):» con cada pausa (tipo, a qué afecta, TEXTO del «no», desde, hasta) y, en «Teléfono»,
     la señal (Wi-Fi en dBm, datos en barras 0–4, bajada/subida estimadas; nativo `PluginLog.kt`, sin permisos nuevos).
  3. **«Dónde leo» con versión** (`lv` en el saludo): la versión mayor gana aunque el reloj del otro vaya atrás; al cambiar mi conjunto
     se re-anuncia a TODOS tras un latido (15 s) (`_readsChanged`, lo llama `tick`). Prueba `leoversion.js`.
  4. **Puente «relé desconocido»** (`gw_link.js`, `GwServe.kt`): acepta cualquier relé que ofreció (10 min) o de su lista aunque no esté
     abierto; si de verdad no lo conoce, el «no» lleva su lista de ahora y el que pide sigue con ella. Pruebas `puenteoferta.js`, `GwServeTest`.
  5. **Foto de perfil en alta calidad** (pedido del dueño 28-11): el recorte sale también en GRANDE (hasta 1080 px, `avatar_crop.js`
     `renderCropBig`); se guarda aparte (`nexo_my_avatar_big.json`), el contacto la pide al tocar la foto (acción oculta `avg`) y llega
     como archivo oculto `avbig` por el enlace directo (igual que la media de un estado); se guarda (`nexo_avb_<nx>.json`) y los dos
     visores (lista y cabecera del chat) cambian de la chica a la grande. Prueba `fotogrande.js`. NO hecho: foto de GRUPO en grande.
  6. `run.js` fallaba a ratos (esperaba 1,5 s al contacto; el alta de cerca es una solicitud): ahora espera hasta 20 s. `welcome.js` al
     día con el texto del nombre del DOC2 («queda fijo»). `tests/sim/build.sh` acepta `NEXO_OUT=dev` (compilar aparte de `builds/wip`).
- **FASE 1b (dueño 29-11 03:10: «cierra primero la 1b y luego Bluetooth; termina una cosa y pasa a la siguiente; las pruebas físicas las
  hago después; los horarios de los documentos son aproximados»).** Programado y con prueba + contraprueba cada cosa (rama de arriba):
  (a) el nativo lee CADA paquete de un sobre juntado (`NetBg.partsOf`); (b) **juntar** textos y confirmaciones en un sobre si la app
  del otro lo anunció (`jv` en el saludo; `net_link.js` `_joinSend`; prueba `juntar.js`); (c) **el calendario manda en internet**
  (`src/net/net_cal.js`: compuerta en `net.send`; un mensaje ya guardado donde él lee no se vuelve a subir salvo causa APP / LISTA_NUEVA
  / RELE_PERDIO —se pide por id a los 10 min, 1 h, 6 h— / CADUCA / USUARIO; sobrevive al reinicio; une lo que subió el nativo;
  línea «Calendario de internet» en el diagnóstico; prueba `calnet.js`: de 7 sobres a 1); (d) **testigo** app/nativo: el nativo espera
  a la app si ella está subiendo ese texto (`h` en la bandeja, `NetOutbox.graceMs`); (e) el nativo anuncia solo los relés que escucha
  (`NetBg.myReadsOf`); (f) abrir uno de los relés del contacto si no tengo ninguno abierto (`abresuyos.js`); (g) **dormido**: espera
  creciente con tope de 30 min en el calendario (`dormido.js`: de 480 intentos en 8 h a 20). Kotlin: en una copia sin `builds/wip`
  fallan las pruebas que necesitan esa compilación (no es un fallo real): correr `tests/sim/build.sh wip` antes de `gradle test`.
  **Queda de la 1b (opciones, no bloquean):** tope diario de sobres por relé; avisar «lee también en X» por Bluetooth/Wi-Fi si todos
  sus relés niegan lo ligero; plazo de textos por p90 (hoy fijo). **Después: fase 2 Bluetooth** (`docs/PLAN_BLUETOOTH_28-11.md` §7,
  pasos 0–6, un paso = una APK; empezar por el paso 0, solo JS). Preguntas P1–P4 del plan sin contestar: usar las opciones A
  (las que el plan prefiere) salvo que el dueño diga otra cosa.
- **Análisis propio pedido por el dueño:** `docs/REVISION_FABLE_29-11.md` (los 5 fallos del 28-11 paso a paso, qué confirmo y qué
  rebato de la revisión adversaria, lo que no vio, 10 problemas con su prueba) y **decisiones en la sección G** de
  `docs/CONTRATO_CAMINOS_28-11.md`. Hallazgo propio: la pausa de un relé era ciega a QUÉ evento se rechazó (raíz de 2 de los 5 fallos).
- **NO va en esta APK:** (a) MTU 23 → otro carril y un enlace por contacto: fase 2 de Bluetooth. (b) con todos sus relés negando
  lo ligero, decirle «lee también en X» por Bluetooth/Wi-Fi/puente. (c) el nativo no manda `lv`. (d) del DOC2: #5 corregir el nombre
  una vez en 7 días, Bluetooth pedido «cuando hace falta», símbolo del camino en la cabecera, pistas de llamada; `web/i.html` nueva
  sin publicar (espera la ficha de Play).
- **PRUEBAS PARA EL DUEÑO (APK nueva en los dos teléfonos):** (1) pon una foto de perfil nueva desde una foto buena; en el otro
  teléfono tócala en la lista: debe verse grande y nítida a los pocos segundos. (2) Teléfono recién instalado (o datos borrados): portada →
  nombre → lista vacía con 3 tarjetas; abre un enlace de invitación: un toque y ya están hablando. (3) Estado con foto y mala señal: se
  ve el % y los segundos. (4) Manda un diagnóstico: abajo debe salir «Relés (n):» y en «Teléfono» la señal. (5) Wi-Fi apagado y sin
  datos, con el otro teléfono al lado con internet: un texto debe salir por su internet en ≤ 15 s. (6) Con internet, manda 3 textos seguidos al otro con su app cerrada, ábrela y
  vuelve a la tuya varias veces: llegan una sola vez, con ✓✓, y el diagnóstico trae la línea «Calendario de internet».
- **DECISIONES DEL DUEÑO pendientes:** orden entre «Bluetooth fase 2» (MTU 23, un enlace por contacto) y «comprobar por id» (mi
  opinión: Bluetooth fase 2 primero, es lo que falló en la mano el 28-11); foto de grupo en grande (¿sí?); donaciones («Apoya a
  Nexbeat», DOC1 6.5: falta plática y contadora); correos de los probadores (`negocio/PROBADORES.md`); pistas de primer uso (idea
  mínima en el historial del 29-11 ~00:00).
- **Para la sesión que siga:** contenedor nuevo → `npm ci` en la raíz y en `tests/sim`; Chromium: crear
  `/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/` con enlaces a `chromium_headless_shell-1243/chrome-headless-shell-linux64/*`
  y `headless_shell` → `chrome-headless-shell`. Batería: ~85 min con 4 núcleos; mientras corre NO recompilar `builds/wip` NI editar
  archivos de `tests/sim` (los lee en vivo: la batería base de esta noche se contaminó así). Privado clonado en
  `/home/user/nexo-private` (diagnósticos y negocio). Commits sueltos fuera de NEXOCHAT por revisar: `6dc5c341` (rama
  `ccr-cca1a24c-2c3nqi`: envío por Bluetooth que no confirma se rehace por internet/Wi-Fi) y `b0192ffd` (`ccr-578f057f-h662uj`:
  `docs/PLAN_ENTREGA_27-11.md`). Lo anterior al 29-11 02:15: `docs/historial/ESTADO_traspaso_hasta_2026-11-29.md`.

## ✅ Trabajo del teléfono — YA INTEGRADO
> Acá se anota lo que se hizo en el teléfono y se trajo al repo.

- **[✅ 04-11] Monetización + entretenimiento** — el dueño avanzó el plan en el teléfono; se integró a `nexo-private/negocio/MONETIZACION_Y_ENTRETENIMIENTO.md`. Tiene las fuentes de ingreso (Fundador 199 MXN, Negocios, etc.), el modo entretenimiento para el **15-nov** (sala de juegos: Conecta 4 + piedra-papel-tijera) y una **checklist de decisiones del dueño**.

---

## Documentos de referencia (el detalle largo)
- `docs/PROGRESO.md` — historial completo de builds.
- `docs/PENDIENTES.md` — todo lo que falta + reglas del dueño.
- `docs/ROBUSTEZ.md` — índice de robustez, mediciones y rutina diaria.
- `nexo-private/seguridad/AUDITORIA_FINAL_2026-11-23.md` — última auditoría completa (anterior: `AUDITORIA_COMPLETA_03-11.md`).
- `CLAUDE.md` — instrucciones del proyecto.
