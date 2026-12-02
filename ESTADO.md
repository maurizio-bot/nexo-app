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

## Dónde estamos (actualizado: 2026-12-01 ~20:40, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior a este bloque, con el detalle de cada arreglo: `docs/historial/ESTADO_traspaso_hasta_2026-12-01.md`.
- **AHORA (02-12 ~00:30 México; la sigue `ccr-3dbf12de-6rv13o`): rama `ccr-e031d33b-08tol1` = la de la sesión anterior (`ccr-2cb3bd32-ou2vv7`) + NOVEDADES al
  día (3205 al historial; bloque nuevo) + `docs/PASO_A_TIENDA.md`. APK 3205 (E3) en verde y el dueño ya la tiene. Revisión previa
  sobre la rama: 223 ✓ y solo ✗ `fotocalidad`/`estadovideo` (Chromium del contenedor, como siempre); se cortó por tiempo al
  REPETIR esas dos, sin veredicto final: antes de subir, volver a correrla (por si la rama cambia). Tipos Kotlin y `gradle test` OK.
  **Dueño 02-12 ~00:10: «no subas nada todavía»** → NO juntar en NEXOCHAT hasta que él lo diga. Trae: tienda A4 · diagask ·
  sincronía (no repetir 6 h, lo recuperado CALLADO, `_floorOf` cuenta todo: causa de los avisos repetidos S23↔S24, diagnóstico
  automático 01-12 23:14 apuntado) · chat sin saltar al final · actualizar = deslizar ARRIBA al final · doble toque aleja en el visor.
- **DIAG. AUTOMÁTICO POR CAMBIO DE CAMINO HECHO (02-12, dueño; en la rama, sin subir):** `calidad_live.js` `_vigilarCamino`: cada 5 s,
  por contacto, por dónde saldría un texto (`caminoAhora`: lan/ble/net/puente/ninguno); al cambiar, `[CAMINO] nx de→a` y 45 s después
  `autoDiagReport('cambio_camino', 'nx lan→ble · ventana N s')` (vía `window.__nexoAutoDiag`, sin importar autodiag: rompía calidad.js).
  Límites propios en `autodiag.js` (CAM_*: 3 min, 40/día, misma secuencia 20 min); no pide el del otro (él lo detecta solo). Prueba:
  `wifioff.js` W6. OJO: solo con la JS viva; con la app dormida el cambio se ve al despertar (lo vigila otra vez).
- **SIGUIENTE (dueño 02-12: «empieza ya y no pares hasta acabar»): E3 con la app en SEGUNDO PLANO y DORMIDA** (gemelo nativo).
  Lo visto (sin medir aún): dormida, la bandeja nativa ya manda lo pendiente por Bluetooth (`OutboxBle`, reintentos 8 s…2 min) e
  internet (`NetOutbox`/`NetBg`) A LA VEZ hasta la ✓✓, así que no se «atora» en un camino; huecos probables: (1) el Wi-Fi local
  (`LanHub`) no lo usa la bandeja dormida; (2) sin rango de calidad nativo (el RSSI ya está: `LinkRssi.kt`): un Bluetooth malo se
  sigue reintentando con su espera en vez de soltarlo y apurar internet/marcar; (3) volver a enlazar Bluetooth dormido (`OutboxDial`);
  (4) la JS en segundo plano se duerme a los segundos (el E3 de JS deja de mandar). Plan: medir con `tests/kotlin` (OutboxBleTest,
  NetOutboxTest) y `tests/sim/mundo`, portar los rangos de `core/ruta/calidad.js` (vectores JSON) a Kotlin, y cerrar los huecos por
  orden de lo que vive el usuario. Decirle al dueño el costo antes (≈ 10–15 % de la semana).
- **Revisión previa:** la que corrió en esta sesión empezó ANTES de los cambios de burbujas y del diagnóstico por cambio de camino:
  volver a correrla entera antes de subir (`node tests/sim/prepush.js`). Lo nuevo ya probado: modosol, bloquecristal, chatvista,
  calidad, wifioff OK.
- **MODO SOL HECHO (02-12, rama `ccr-3dbf12de-6rv13o` = la anterior + esto; sin subir):** (1) entra AL INSTANTE (ENTRA_MS 0,
  sin `transition` en html) y sale con 3 s; (3) símbolo del camino de la cabecera separado de la foto (left 62, nombre a 100 px);
  (4) el fondo elegido (chat, compartido, otras pantallas) SE QUEDA: `_paintEl` lo pinta aclarado (velo blanco 60 %) y pre-invertido
  en lienzo (`_solImg`, caché por foto); el CSS no re-invierte `[data-nexo-wp]`; (5) gris claro: `brightness(0.91)` en el filtro.
  Prueba `modosol.js` (S1 instante, S7 fondo se queda) OK; visto en Chromium. FALTA (2) burbujas propias blancas en la tablet:
  ESPERA la respuesta del dueño (¿estilo normal/cristal/colores propios?). Luego, con su OK, UNA APK con la rama.
  **Bloque RECIBIDO sin líneas (02-12, foto del dueño):** cada línea tenía su propio cristal (backdrop-filter) y los desenfoques no
  casaban en la unión; ahora UNA superficie por bloque (::before de la primera línea, --nx-blk-h de `_widthsLater`; al deslizar se
  queda quieta con --nx-sw). Prueba `bloquecristal.js` (contraprueba falla). Lo mismo puede pasar con TUS burbujas en estilo
  «cristal» (Apariencia): sin tocar aún; quizá sea la causa de (2).
- **DECIDIDO (dueño 02-12 23:35): S4 sin tope de 2000 = ARCHIVAR lo viejo en el mismo teléfono** (archivos por tramos, p. ej.
  `…msgs.<año-mes>.json`), que cuente para la sincronía y entre en el respaldo de Fénix (hoy Fénix guarda los mensajes al llegar, en
  segmentos; al recuperar, rehacer también el archivo). Fluidez (su pedido): ya existe cola de 80 por chat para pintar al instante,
  caché de 20 chats en memoria y páginas de 60 al subir; FALTA: al tener un chat ABIERTO, ir cargando lo anterior poco a poco en
  segundo plano (los demás chats quietos, solo su cola). Hacerlo después de subir la APK; ~1 día. Antes de quitar el tope: el
  archivo principal debe quedar chico (los 2000 hoy se leen enteros: «leyendo lento 300–800 ms»).
  Otras pendientes: Captura EXTENDIDA (con desplazamiento) casi seguro no anda en chats (scroll interno del WebView): arreglo nativo
  (ScrollCaptureCallback), probar en teléfono real; la captura normal está permitida salvo Seguridad/bloqueo/«ver una vez».
  Segundo: en la S23 los mensajes del S24 de 10:24–10:25 mostraban 10:42 (hora de dibujado, no de envío): revisar.
- **Último publicado: APK 3204** (CI verde 01-12 ~21:40; trae 3201–3203: S1 sincronía, modo sol, aviso de señal débil, pistas, contactos).
  **APK siguiente (01-12 ~21:50, push a NEXOCHAT): E3 del cambio de caminos** (preparar en intermedio, cambiar en malo; detalle y lo que
  falta en `docs/CAMBIO_CAMINOS_PLAN.md` «E3»). Revisión previa: verde salvo `fotocalidad`/`estadovideo`, que aquí fallan porque el
  Chromium 1243 del contenedor bloquea `ws://127.0.0.1` (ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS), no por el cambio: revisar su CI.
  Al empezar en contenedor nuevo, enlazar Chromium ANTES de la revisión previa (si no, ~35 pruebas de pantalla fallan en 0 s).
- **Plática con el dueño 01-12 noche (decidido):** cuenta de Play PERSONAL (empresa cuando crezca); ubicación aproximada e IP se
  DECLARAN tal cual (DECISIONES 4 y 5 en el privado); se MANTIENE el 10-12 para la prueba cerrada → **siguiente: versión de tienda A4**
  (mucho ya existe: sabor release, AAB en el CI, marca nexo-store, sin actualizador; falta: `com.nexbeat.app` solo con el
  google-services.json nuevo en `android/app/src/release/` —el dueño lo registra en Firebase—, quitar `FOREGROUND_SERVICE_LOCATION` y
  el permiso de batería en el manifiesto de tienda con el botón a la lista de ajustes (DECISIÓN 6), paso del diagnóstico en la bienvenida
  y diagnóstico sin nombres (DECISIÓN 1), corregir «nunca incluye nombres» en las APK de GitHub). Correos de probadores: NO pedirlos,
  solo recordarlos en una línea. Pendiente grande nuevo: `docs/AUDITORIA_CAMINOS.md` (cuando haya menos carga).
- **S1 HECHO (01-12 ~16:25, NEXOCHAT con [skip ci], va en la próxima APK; decisión del dueño 16:00: S1 antes del E3).**
  `src/ui/ble_sync.js` (diseño en su cabecera): sobre el mismo «ss»/«sr» firmado, total + huella del chat; si difiere, «sd» firmados
  con el secreto de la pareja y atados al número del «ss» (meses → días → huellas de 8 cifras por partes de 150); cada lado reenvía
  lo SUYO que al otro le falta (texto 1 a 1) y lo recuperado entra con la hora del id (la del autor). Marcas de «eliminar para mí»
  (y temporales caducados) en `nexo_sync_tombs.json` = «lo tengo». El receptor deja pasar UNA vez lo pedido aunque lo recuerde
  recibido (`syncBypassDedup`). Se dispara al conectar (como antes), al entrar a un chat (1/min) y al deslizar abajo. Prueba
  `sincro.js` (contraprueba 851d9a0 falla). Sin tocar Kotlin. FALTA del plan §0: S2 archivos (con marcas de borrado), S3 grupos,
  S4 sin tope de 2000; tampoco recupera lo MÍO que perdí yo (el otro lo tiene como recibido). Siguiente: **E3**.
  NOVEDADES: al pasar el bloque de la 3202 al historial, poner en el nuevo «Los chats se sincronizan: si a ti o al otro le falta un
  mensaje, al entrar al chat vuelve y queda en su lugar.»
- **DIAGNÓSTICO DE TRANSPORTE HECHO en lo principal (01-12 ~17:00, NEXOCHAT con [skip ci], va en la próxima APK):** cuadre de hoy
  por contacto, pérdidas comprobadas por S1 (síntoma `perdido_recuperado`), archivos de hoy, calidad de los caminos, sin disparar
  por contactos con build vieja. Detalle y lo que FALTA (§5 resto, §6): `docs/DIAG_TRANSPORTE_PLAN.md` «Hecho». También: i18n-ok
  en 4 textos de diagnóstico (uno venía de la 3202: `i18n_audit` daba 26 > 25 → si el CI 3202 falla por eso, ya está arreglado).
  `pongclave.js` B_hueco_largo_con_tope falla también sin estos cambios (no investigado). **Siguiente: E3.**
- **PISTAS DE PRIMER USO HECHAS (01-12 ~17:20, NEXOCHAT con [skip ci], va en la próxima APK; dueño eligió la opción A):** archivo común
  `src/ui/pistas.js` (una burbuja arriba, una vez por pista, NO sale ni se marca con algo encima, una nueva cada 2 min como mucho, se
  cierra con un toque o a los 8 s). 5 pistas: chat (responder → / reenviar ← / ❤️ / seleccionar; reemplaza la de primeros.js), actualizar
  (deslizar abajo = sincronizar; en otra apertura de chat), quitar de la lista (con ≥ 3 chats), visor (cerrar/ampliar/pasar) y
  videollamada (zoom/pantalla completa/botones/minimizar). Prueba: `primeros.js` P10. NOVEDADES: «La primera vez que usas algo, Nexbeat
  te enseña sus gestos con una pista corta.» Falta (opción B, si la pide): fondo y gestos dentro de Estados.
- **En la 3202:** (1) «Eliminar» en el menú de un contacto ahora PREGUNTA antes (antes borraba al
  primer toque y se pierde la clave); (2) el diagnóstico muestra «Lista de contactos al arrancar» y «Contactos quitados (cuándo, por qué,
  cuántos quedan)» (`vault_contacts.js` `vaultRemovedLog`; prueba `readd.js`); (3) copia aparte de la última lista no vacía y recuperación sola si al arrancar sale vacía sin borrado del usuario (`contactoscopia.js`). Origen: Katy (HONOR, nx126df3f4)
  arrancó el 01-12 15:13 con 0 contactos (identidad intacta), el S24 le mandó por BT con su app cerrada, la parte nativa confirmó sin firma
  (sin el contacto no tiene su clave de pareja) y el S24 reenvió sin fin hasta que ella abrió la app (le entró como Solicitud). Ya pasó con
  Austin (otro HONOR) el 27-11. No hay en el código otro camino que vacíe la lista (solo borrar a mano, unir reinstalado o Fénix); se le
  preguntó al dueño si alguien la borró. Si vuelve a pasar, el diagnóstico nuevo dirá el motivo.
- **Esperando al dueño:** ECO al hablar desde el vivo en grupo (Samsung+vivo+tablet): no hay reenvío en la malla → lo devuelve el
  altavoz de OTRO teléfono; se le pidió probar vivo↔Samsung y vivo↔tablet de a dos + diagnósticos de los tres.
- **Tras el reinicio del límite (sáb 06-12 ~02:00 México):** E4 (llamada que cambia de camino); y con el otro solo con internet
  prestado, preferir Jump BT→puente→Wi-Fi local (la tablet tenía la ruta y eligió relés; el S24 eligió gw). Decir el costo antes.
- **Barato, cuando haya un rato:** `native_mock` `opts.dialWaitsRange` (hoy solo en `llamarsinenlace.js`) como lo normal del
  simulador (toca muchas pruebas).
- **NEGOCIO (01-12, en pausa: «terminamos los pendientes de negocio en otro momento»):** todo en el privado. Plan vigente APROBADO:
  `negocio/PLAN_NEXBEAT.md` (rumbo · escalera de lanzamiento por peldaños · metas de negocio aparte); los demás planes apuntan a él.
  Decidido hoy: escribir a los probadores (texto en `PROBADORES.md`; él manda y pasa los correos); `com.nexbeat.app` solo en la
  versión de tienda (conviven con la de GitHub; registrar en Firebase); diagnóstico en tienda = paso propio en la BIENVENIDA con el
  texto del dueño y SIN nombres ni IDs de contactos/grupos (`PLAY_FICHA/SEGURIDAD_DE_LOS_DATOS.md` DECISIÓN 1; hoy `diag_state.js`
  `_nameOf` pone nombres y el aviso de las APK de GitHub dice «nunca incluye nombres»: corregir ese texto); sin permiso de batería en
  tienda (abre la lista de ajustes, `PERMISOS_Y_SERVICIOS.md` DECISIÓN 6). Todo eso es código de la versión de tienda (O1.4).
  **Siguiente pendiente de negocio:** declarar ubicación aproximada e IP en «Seguridad de los datos» (DECISIONES 4 y 5; se le
  propuso A = declararlas); luego `PLAN_NEXBEAT.md` Parte 7.
- **Decisiones del dueño vigentes:** «leído» sin entregar = A (espera al siguiente enlace, no dispara búsqueda). (29-11) MiroFish NO;
  foto de GRUPO en grande SÍ; donaciones SÍ (falta la plática de cómo cobrar); correos de probadores AÚN NO; pistas de primer uso SÍ.
  PENDIENTE suyo: qué se congela del plan «Proof of Reliability».
- **Contenedor nuevo:** `npm ci` (raíz y `tests/sim`); `tests/sim/build.sh` (wip) antes de cualquier prueba; enlace de Chromium
  (`/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/` → los de `chromium_headless_shell-1243/chrome-headless-shell-linux64/`,
  `headless_shell` → `chrome-headless-shell`); Gradle: `~/.gradle/init.d/repos.gradle` con el espejo
  `https://maven-central.storage-download.googleapis.com/maven2` (+ `--refresh-dependencies`; si el portal está bloqueado, lo compila el
  CI). OJO: trabajar sobre `origin/NEXOCHAT` (puede haber una rama local vieja). Privado: `add_repo` + clonar en `/home/user/nexo-private`.

## ✅ Trabajo del teléfono — YA INTEGRADO
> Acá se anota lo que se hizo en el teléfono y se trajo al repo.

- **[✅ 04-11] Monetización + entretenimiento** — el dueño avanzó el plan en el teléfono; se integró a `nexo-private/negocio/MONETIZACION_Y_ENTRETENIMIENTO.md`. Tiene las fuentes de ingreso (Fundador 199 MXN, Negocios, etc.), el modo entretenimiento para el **15-nov** (sala de juegos: Conecta 4 + piedra-papel-tijera) y una **checklist de decisiones del dueño**.

---

## Documentos de referencia (el detalle largo)
- `docs/AREAS.md` — lo que falta, por área (lista 🔴 al día).
- `NOVEDADES.md` / `docs/PROGRESO.md` — lo de cada APK; bases estables y cómo volver.
- `docs/historial/` — lo viejo (traspasos, PENDIENTES y PROGRESO completos hasta el 01-12).
- `docs/ROBUSTEZ.md` — índice de robustez, mediciones y rutina diaria.
- `nexo-private/seguridad/AUDITORIA_FINAL_2026-11-23.md` — última auditoría completa (anterior: `AUDITORIA_COMPLETA_03-11.md`).
- `CLAUDE.md` — instrucciones del proyecto.
