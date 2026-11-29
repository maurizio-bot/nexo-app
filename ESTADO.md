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
- **29-11 08:00 México (Fable) — EMPEZAR AQUÍ. FASE 2 DE BLUETOOTH: PASO 0 HECHO; sigue el PASO 1** (`docs/PLAN_BLUETOOTH_28-11.md`
  §7; un paso = una APK; el paso 1 es `LinkHost` en Kotlin + la vista JS `ble_link_view.js`, cabe en una sesión entera: empezar por
  las clases puras `LinkFsm.kt` con sus vectores en `tests/kotlin`). Antes de programarlo leer el AVISO del 29-11 al inicio del plan.
  **Paso 0 (solo JS, en NEXOCHAT con `[skip ci]`: va con la siguiente APK que se suba, no merece una propia):**
  (a) **clave única de «la última vez que lo oí»**: `_lastPongTime` es ahora un `MacMap` (`ble_helpers.js`), que normaliza la
  dirección al escribir y al leer. El fallo: se escribía con la dirección tal cual («AA:BB:…») y el tope de enlaces y el desempate de
  repetidos la leían normalizada → siempre «nunca oído» (el tope soltaba por hora de apertura; el desempate podía cerrar el único
  enlace que funcionaba). Las pruebas viejas no lo veían porque usaban direcciones ya normalizadas.
  (b) **línea de base** (`src/ui/ble_base.js`, solo cuenta): reconexiones por contacto (total y máximo por minuto), cortes NUESTROS
  de enlaces listos por motivo (repetido, tope, medio muerto, la app, cámara), segundos con enlace repetido y escaneos pedidos por
  la app (total y máximo en 30 s). Sale en el diagnóstico, bloque **«Bluetooth de hoy:»**; se guarda 14 días (`nexo_bt_base`).
  Ganchos: `_setDeviceState`, `_safeNativeCall` (`startScan`), los 5 sitios que cortan y el ciclo del vigilante.
  Prueba nueva `pongclave.js` (con contraprueba de la clave cruda) + 14 cercanas en verde. **Batería completa local del paso 0 (terminó 29-11 08:45): en verde salvo `fotocalidad.js` y `estadovideo.js`, las dos que fallan solo en este contenedor (en el CI 3181 pasan).**
  **CI 3181** (APK de las 06:23 con la fase 1b): **EN VERDE**, terminó 29-11 08:00 México (pruebas Kotlin y simulador completas, APK firmada y publicada, paquete de tienda subido).
  **Al comparar pasos:** pedir al dueño un diagnóstico tras un día de uso normal con la APK que lleve el paso 0 y guardar su bloque
  «Bluetooth de hoy» como referencia (reconexiones/min, cortes, repetido, escaneos) antes de instalar la del paso 1.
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
- **DECISIONES DEL DUEÑO (29-11 ~07:00, contestadas):** MiroFish para Nexbeat: **NO**. Foto de GRUPO en grande: **SÍ** (hacerla
  igual que la de perfil: `avatar_crop.js` `renderCropBig`, acción `avg`, archivo oculto `avbig`; prueba `fotogrande.js`). Donaciones
  («Apoya a Nexbeat», DOC1 6.5): **SÍ** (sigue faltando la plática de cómo cobrar y la contadora antes de programarlo). Correos de
  los probadores (`negocio/PROBADORES.md`): **AÚN NO**. Pistas de primer uso: **SÍ** (idea mínima en el historial del 29-11 ~00:00;
  medido el 28-11: no es barato, hacerlo con el límite fresco). Orden: Bluetooth fase 2 primero («arranca con fase 2»); estas tres
  van en sesiones propias (un tema por sesión) y pueden viajar en la APK del paso 1.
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
