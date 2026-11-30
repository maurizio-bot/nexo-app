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

## Dónde estamos (actualizado: 2026-11-30 madrugada, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
- **30-11 ~07:30 México (Opus): SUBIDO A NEXOCHAT (dueño: «sube la APK»).** Lleva pasos 2, 3 y 5 de Bluetooth, tormenta de repetidos
  RESUELTA (aceptación de «Agregar» antes que su kx; repetido solo si el enlace probó ser el contacto; `resumeciego.js` 4/4), regla «tras
  fallar la conexión, hasta verlo de nuevo» (`puente5` ~22 s), vídeo doble, lo chico primero, relés, foto de grupo grande, pista de
  llamada. Revisar su CI en la sesión nueva. Pendientes del dueño: permisos de tienda (4 decisiones, `PLAY_FICHA/PERMISOS_Y_SERVICIOS.md`),
  llave de firma (secrets `NEXO_UPLOAD_KEYSTORE_BASE64`/`NEXO_UPLOAD_KEY_PASS`), correos de probadores. Batería completa: solo en el CI
  (dueño 30-11). Siguiente: escalón 3 (reglas de escaneo + texto por Bluetooth).
- **30-11 ~03:30 México (Fable) — EMPEZAR AQUÍ. Manda `docs/DECISIONES_30-11.md`.** Rama de trabajo: `ccr-52985b3d-k98rfa`.
  **NO SE SUBIÓ APK: la verificación del paso 3 encontró dos fallos REALES sin cerrar** (regla del dueño: nada a medias; sigue
  valiendo la APK 3185). Todo lo hecho está en la rama, cada cosa en su commit `[skip ci]`.
  - **ABIERTO 1 — «tormenta de repetidos» (`resumeciego.js`, falla ~1 de cada 2 corridas; en la batería pasaba de suerte):** A y B
    enlazados, la app de B DORMIDA (`setFrozen`, su nativo vivo) y A con el NEXO ID menor. A abre su enlace de cliente con B; B no
    lo cuenta como enlace de A y, pasado `T_YIELD`, llama él; A corta esa llamada por «repetido»; B vuelve a llamar cada 5–10 s sin
    fin y los textos de A no llegan ni 90 s después de despertar B. Es el caso del Vivo/tablet. Visto: el nativo de B recibe la
    pregunta `lp` de A con `prueba=SIN_CLAVE` (B con 0 claves de pareja en su nativo en esa prueba); probé a contar esa pregunta
    como identificación (`LinkHost.lpRx`) y NO bastó: B siguió llamando → la causa está en otro sitio (¿`lpIn` identifica la dirección
    de conexión `aa81` y el deseo/visto es por la de anuncio `aa01`?, ¿el corte «suelta» de la app sobre un enlace que pidió «de
    paso»?). Reproducir: `NEXO_SIM_LINKLOG=1 node resumeciego.js builds/wip` varias veces (4 en paralelo) y mirar `[LINK A/B]`.
  - **ABIERTO 2 — llamadas a ciegas (`puente5.js`: 41–113 s, tope 40):** a un contacto que se alejó se le llama mientras conste
    «cerca» (2 min desde su último anuncio), 12 s por intento, y con una sola llamada en el aire los puentes de Jump no entran.
    Arreglo probado: regla en `LinkDial` «tras fallar la CONEXIÓN no se le llama hasta verlo en un anuncio posterior» (commits
    `3cda483` y `81192c7`, Kotlin + gemelo + vectores; `puente5` baja a ~23 s). **Retirada** porque al dejar libre la única llamada
    en el aire hace salir SIEMPRE el ABIERTO 1 (antes lo tapaban esas llamadas a ciegas). Orden: cerrar el 1, volver a poner la regla.
  - **Hecho y comprobado (se queda):** paso 5 (app cerrada = misma máquina; al abrir la app se ADOPTAN los enlaces de cliente listos:
    `RelayGattCallback`, `adoptClientLink(sFrom)`, `SinAppLinks.handOver`; `clientesigue.js` con contraprueba; NO hecho: `BleSinApp` no
    corre `LinkHost`; la adopción NO está probada en teléfono); el deseo de paso que no se retiraba (`ble_link_view.js`, `passfar.js`);
    el puente pregunta a los NEXO de paso en cuanto quedan listos (`gw_link.js`); vídeo que salía DOS veces (`main_chats.js`,
    `hddoble.js`); `NOVEDADES.md` escrito; diagnósticos del 29-11 apuntados en el privado.
  - **Pruebas que fallaban por la propia prueba (arregladas):** guarda de capas; `blobdup`, `blobe2e` y `estadosbig` (tras
    `_closeAll()` el cierre de cada relé repone su reintento a ~2 s y el teléfono vuelve solo a internet: **41 pruebas usan ese
    patrón** y pueden fallar por tiempos; arreglo general posible: que el cierre no acorte una espera más larga ya puesta); S8 de `lpvida`.
  - **Aquí NO pasan (con el código de la 3185 tampoco: es el contenedor):** `fotocalidad.js` (tramo internet) y `estadovideo.js`.
    Sin mirar aún: «3216 llamada en llamada» falló en la 2.ª batería (¿tiempos?).
  - **Dos baterías completas corridas** (paso 3 tal cual: 459 ✓ / 8 ✗; con arreglos + paso 5 + regla: 6 ✗, todos explicados arriba).
- **30-11 mañana (Opus, ligeros, cada uno con su commit `[skip ci]` y su prueba):** parpadeo «fuera de internet» al volver
  (`net_link.js`, margen 15 s; `volverlinea.js`); relé caído horas → 15 min y luego 30 min, y al volver la red se olvidan los fallos
  (`NetBg.kt`); relés: «no quiero archivos» = política y la pausa de política se dobla hasta 7 días (damus/offchain.pub quedan para
  escuchar; `politica_reles.js` + `RelayPolicy.kt` + vectores); el cierre de un relé ya no acorta una espera puesta (`net_relays.js`;
  arregla de raíz las 41 pruebas que cortaban internet). Repetidos por dos caminos: ya lo cubren `redseguridad.js` (S3) y `repetidos.js`.
  Lo chico adelanta a lo grande en el buzón de archivos (`blob_mailbox.js`; `blobchico.js`).
  Aviso falso «sin confirmar por Bluetooth» (§6.6): NO se reproduce (un envío por internet no arma la red); hace falta el registro del diagnóstico.
- **DESPUÉS de cerrar los dos ABIERTOS y subir la APK de los escalones 1+2 — ESCALÓN 3: reglas de escaneo (§3) + texto por Bluetooth (§4).**
  - Quién arranca escaneos hoy (todo esto se sustituye por el calendario): `ble_startup.js:51` y `:275` (al abrir),
    `ble_connections.js` `_startReconnectScanLoop` (re-búsqueda + presencia cada 15 s; lo llaman `_markPeerLost` y
    `_startPresenceSearch`), `ble_conn_scan.js:141`, `ble_messages.js:37`, `ble_camera_pause.js:86`, `main.js` `_autoScan`,
    `ble_relay.js:641` (`_scan` de Jump: es «falla internet», se queda). `ble_ui.js` `_startUserScan` («Agregar») se queda.
  - Propuesta: módulo puro `scan_cal.js` (por contacto: cada 30 s × 5 min, luego 1, 2, 3… 10 min, PARA; se para al entregarse por
    cualquier camino; reinicios: mensaje nuevo, abrir su chat, falla de un envío a él, cambio de red ≤ 1 cada 5 min) + UN temporizador
    en `ble_connections.js` en lugar del bucle. Entradas: primer mensaje de una plática (≥ 15 min sin hablar o tras cambio de red) →
    internet Y escaneo a la vez; falla = sin red o sin ✓✓ DEL OTRO (el ✓ del relé no cuenta).
  - **OJO 1:** con la regla de `LinkDial` (cuando vuelva), tras un fallo de conexión solo se vuelve a llamar al verlo en un escaneo:
    el calendario es quien lo trae de vuelta. **OJO 2:** muchas pruebas de la batería dan por hecha la re-búsqueda automática (se fue y
    volvió sin mensajes): habrá que adaptarlas (abrir el chat o mandar). VERIFICAR que el receptor descarta por id un texto que llega
    por dos caminos (§3.3).
  - Texto por Bluetooth con enlace LISTO verificado (§4.2) y, si no hay ✓✓, a internet: revisar y meter `6dc5c341` (rama `ccr-cca1a24c-2c3nqi`).
- **Después:** restos del paso 6 que estorben → arreglos sueltos de internet (§6.2–6.4, 6.6, 6.7) → Wi-Fi Direct → cambio entre caminos.
  **Mejora pendiente de la máquina (vista en S8):** si llega un enlace «repetido» del contacto mientras el nuestro consta listo y
  callado, preguntar YA por el viejo (hoy se corta el nuevo hasta 4 veces y el viejo cae a los ~24 s por la prueba de vida).
  Desvíos del paso 3 aún por confirmar con el dueño: nota «HECHO» del paso 3 en `docs/PLAN_BLUETOOTH_28-11.md`.
- **PRUEBAS PARA EL DUEÑO (cuando salga la APK; en LOS DOS teléfonos; Bluetooth, sin Wi-Fi ni datos salvo donde se dice):**
  (1) Juntos: un texto y una foto en cada sentido, ✓✓. (2) Cierra del todo la app de uno, espera 1 min y ábrela: el contacto sale
  conectado al momento y un texto sale sin esperar (antes se cortaba al abrir). (3) Aléjate hasta perder el Bluetooth 2 min y vuelve,
  abre su chat: reconecta en ≤ 30 s. (4) Apaga y prende el Bluetooth de uno: se ven de nuevo y el pendiente llega. (5) Con internet:
  manda un vídeo de 20–30 s: llega UNA burbuja, que pasa de la previa al HD. (6) Tras un día de uso, manda el diagnóstico de los dos.
- **Contenedor nuevo:** `npm ci` (raíz y `tests/sim`); enlace de Chromium (`/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/`
  → los archivos de `chromium_headless_shell-1243/chrome-headless-shell-linux64/` y `headless_shell` → `chrome-headless-shell`);
  Gradle: `~/.gradle/init.d/repos.gradle` con el espejo `https://maven-central.storage-download.googleapis.com/maven2` (+
  `--refresh-dependencies` la primera vez). **Batería sin contaminar:** `git worktree add --detach /home/user/bat HEAD`, enlazar
  `node_modules`, `tests/sim/node_modules` y `tests/sim/.deps`, `tests/sim/build.sh wip` allí y `CI_PARALLEL=4 node ci.js builds/wip`
  (~95 min con 4 núcleos); así se sigue trabajando en el repo principal. Privado: `add_repo` + clonar en `/home/user/nexo-private`.
- **Decisiones del dueño vigentes (29-11):** MiroFish NO; foto de GRUPO en grande SÍ; donaciones SÍ (falta la plática de cómo cobrar);
  correos de probadores AÚN NO; pistas de primer uso SÍ. PENDIENTE suyo (§5): qué se congela del plan «Proof of Reliability».
  Lo anterior (pasos 0–3 en detalle, piezas del paso 4, commits sueltos): `docs/historial/ESTADO_traspaso_hasta_2026-11-30.md`.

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
