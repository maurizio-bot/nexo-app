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
- **AHORA (02-12 ~00:30 México): rama `ccr-e031d33b-08tol1` = la de la sesión anterior (`ccr-2cb3bd32-ou2vv7`) + NOVEDADES al
  día (3205 al historial; bloque nuevo) + `docs/PASO_A_TIENDA.md`. APK 3205 (E3) en verde y el dueño ya la tiene. Revisión previa
  sobre la rama: 223 ✓ y solo ✗ `fotocalidad`/`estadovideo` (Chromium del contenedor, como siempre); se cortó por tiempo al
  REPETIR esas dos, sin veredicto final: antes de subir, volver a correrla (por si la rama cambia). Tipos Kotlin y `gradle test` OK.
  **Dueño 02-12 ~00:10: «no subas nada todavía»** → NO juntar en NEXOCHAT hasta que él lo diga. Trae: tienda A4 · diagask ·
  sincronía (no repetir 6 h, lo recuperado CALLADO, `_floorOf` cuenta todo: causa de los avisos repetidos S23↔S24, diagnóstico
  automático 01-12 23:14 apuntado) · chat sin saltar al final · actualizar = deslizar ARRIBA al final · doble toque aleja en el visor.
- **SIGUIENTE (dueño 02-12: «guárdalo y lo hacemos en sesión nueva»): MODO SOL, observaciones del dueño en la tablet** (`src/ui/modo_sol.js`,
  `nexo_theme.css` §MODO SOL, `wallpaper.js` `_paintEl`; prueba `modosol.js`, capturas `sol_shots.js`). Propuesto y sin objeción:
  (1) ENTRAR al instante (hoy ENTRA_MS 4 s + `transition: filter 0.5s` en html: quitar ambos); SALIR con 2–3 s (hoy 8 s) para no
  parpadear bajo un árbol. (2) Burbujas PROPIAS blancas con letra blanca (tablet; parece un BLOQUE de mensajes propios de ayer;
  «Gghh» suelto se ve bien): NO se reproduce en el simulador (ni bloque ni cristal); se le preguntó el ESTILO de burbuja de la tablet
  (normal/cristal/colores propios): esperar su respuesta. Sospecha: `backdrop-filter` (cristal) o el degradado partido del bloque
  (`chat_layout.js` `_widthsLater`) en el WebView real; red de seguridad posible: `background-color` sólido bajo el degradado.
  (3) El icono de conexión (Wi-Fi/BT) de la cabecera del chat tapa el borde de la foto del contacto: separarlo. (4) **Regla del
  dueño: el modo sol NUNCA quita lo que eligió el usuario**: fondo de chat compartido o propio y los fondos de otras pantallas se
  quedan (hoy `_paintEl` los quita con nx-sol: error de la 3204); solo cambia lo que no eligió. (5) En vez de blanco puro, gris
  claro (~#E8E8E8): en AMOLED gasta algo menos y deslumbra menos (se le dijo honesto: cualquier claro gasta más que el negro).
  Luego: revisión previa y, con el OK del dueño, UNA APK con la rama + esto.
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
