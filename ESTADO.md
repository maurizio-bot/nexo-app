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
- **30-11 madrugada México (Fable) — EMPEZAR AQUÍ. Manda `docs/DECISIONES_30-11.md`** (dueño 29/30-11: escalones, pruebas al mínimo
  útil, reglas de escaneo, caminos). Rama de trabajo: `ccr-52985b3d-k98rfa` (contiene todo lo anterior).
  **ESCALONES 1 y 2 HECHOS Y SUBIDOS JUNTOS → APK «ESTADO_APK»** (pasos 2, 3 y 5 de Bluetooth + vídeo doble). Se juntaron en UNA
  APK porque el dueño dormía y solo va a instalar la última: una batería y un CI en vez de dos (~3 h ahorradas); cada cosa va en su commit.
  - **Verificación del paso 3** (lo que el ayudante dejó sin comprobar): tipos 0, JVM en verde, batería completa. Fallos de la PRUEBA
    (arreglados): guarda de capas (contaba lo abierto 60 ms después), `blobdup`/`blobe2e` (B volvía solo a internet a los 2 s), S8 de
    `lpvida` (medía los cortes por «repetido»). **Fallos REALES del paso 3 (arreglados):** (1) el deseo de una conexión de paso no se
    retiraba si seguía «conectando»: el nativo rellamaba sin parar a un NEXO que no conecta (`ble_link_view.js`, `passfar.js`);
    (2) a un contacto que se alejó se le llamaba a ciegas 2 min (12 s por intento) y los puentes de Jump no entraban: regla nueva en
    `LinkDial` (Kotlin + gemelo + vectores): **tras fallar la CONEXIÓN no se le llama hasta verlo en un anuncio posterior**, tampoco
    por un gesto del usuario; (3) el puente a internet pregunta a los NEXO de paso en cuanto quedan listos (`gw_link.js`; venía de
    antes: `puente5.js` de 53–143 s a ~23 s).
  - **PASO 5 HECHO (sin mudar la fontanería):** con la app CERRADA sigue la misma máquina del enlace (fuera `outDial.pick` del plugin;
    solo calla la instancia `retired`) y **al abrir la app se ADOPTAN los enlaces de cliente listos** en vez de cerrarlos:
    `RelayGattCallback` (el objeto de avisos viejo pasa cada aviso al nuevo), `adoptClientLink`/`adoptClientLinksFrom` (PluginGatt.kt),
    `SinAppLinks.handOver` + `BleSinApp.handToApp` (los del servicio sin la app). Prueba `clientesigue.js` (contraprueba `--kpaso3`).
    **NO hecho del paso 5:** `BleSinApp` (servicio sin la app) NO corre la máquina `LinkHost`: sigue llamando con `OutboxDial` y su
    propio cliente; sus enlaces listos sí se adoptan al abrir. Queda para el paso 6 si estorba.
    **NO probado en teléfono (Kotlin solo con tipos y JVM): la adopción.** Si algo falla se verá al abrir la app con un contacto
    cerca: enlace «listo» que no manda (lo cortaría la prueba de vida en ≤ 30 s, «medio muerto») o desconexión al abrir.
  - **Vídeo que salía DOS veces (§6.1): arreglado** (`main_chats.js`: el HD que llega como mensaje mejora la burbuja de su previa;
    `hddoble.js`). Diagnósticos del 29-11 noche apuntados en `nexo-private/diagnosticos/diagnosticos.json`.
  - **Aquí NO pasan (y con el código de la 3185 tampoco: es el contenedor, Chromium no alcanza los relés simulados):**
    `fotocalidad.js` (tramo internet) y `estadovideo.js`. En el CI de GitHub sí corren.
- **SIGUE — ESCALÓN 3 (sesión nueva, un tema): reglas de escaneo (§3) + texto por Bluetooth (§4) → batería → APK.**
  - Quién arranca escaneos hoy (todo esto se sustituye por el calendario): `ble_startup.js:51` y `:275` (al abrir),
    `ble_connections.js` `_startReconnectScanLoop` (re-búsqueda + presencia cada 15 s; lo llaman `_markPeerLost` y
    `_startPresenceSearch`), `ble_conn_scan.js:141`, `ble_messages.js:37`, `ble_camera_pause.js:86`, `main.js` `_autoScan`,
    `ble_relay.js:641` (`_scan` de Jump: es «falla internet», se queda). `ble_ui.js` `_startUserScan` («Agregar») se queda.
  - Propuesta: módulo puro `scan_cal.js` (por contacto: cada 30 s × 5 min, luego 1, 2, 3… 10 min, PARA; se para al entregarse por
    cualquier camino; reinicios: mensaje nuevo, abrir su chat, falla de un envío a él, cambio de red ≤ 1 cada 5 min) + UN temporizador
    en `ble_connections.js` en lugar del bucle. Entradas: primer mensaje de una plática (≥ 15 min sin hablar o tras cambio de red) →
    internet Y escaneo a la vez; falla = sin red o sin ✓✓ DEL OTRO (el ✓ del relé no cuenta).
  - **OJO 1:** con la regla nueva de `LinkDial`, tras un fallo de conexión solo se vuelve a llamar al verlo en un escaneo: el
    calendario es quien lo trae de vuelta. **OJO 2:** muchas pruebas de la batería dan por hecha la re-búsqueda automática (se fue y
    volvió sin mensajes): habrá que adaptarlas (abrir el chat o mandar). VERIFICAR que el receptor descarta por id un texto que llega
    por dos caminos (§3.3).
  - Texto por Bluetooth con enlace LISTO verificado (§4.2) y, si no hay ✓✓, a internet: revisar y meter `6dc5c341` (rama `ccr-cca1a24c-2c3nqi`).
- **Después:** restos del paso 6 que estorben → arreglos sueltos de internet (§6.2–6.4, 6.6, 6.7) → Wi-Fi Direct → cambio entre caminos.
  **Mejora pendiente de la máquina (vista en S8):** si llega un enlace «repetido» del contacto mientras el nuestro consta listo y
  callado, preguntar YA por el viejo (hoy se corta el nuevo hasta 4 veces y el viejo cae a los ~24 s por la prueba de vida).
  Desvíos del paso 3 aún por confirmar con el dueño: nota «HECHO» del paso 3 en `docs/PLAN_BLUETOOTH_28-11.md`.
- **PRUEBAS PARA EL DUEÑO (APK nueva en LOS DOS teléfonos; Bluetooth, sin Wi-Fi ni datos salvo donde se dice):**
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
