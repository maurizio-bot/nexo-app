# 📌 ESTADO ACTUAL DE NEXO — LEER ESTO PRIMERO

> **Estado del documento (04-12):** VIGENTE · tipo: estado (bloque TRASPASO = lo inmediato) · índice: `docs/INDICE.md`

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

## Dónde estamos (actualizado: 2026-12-04, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior a este bloque, con el detalle de cada arreglo: `docs/historial/ESTADO_traspaso_hasta_2026-12-01.md`.
Detalle de cada arreglo hasta el 04-12 (archivos, funciones, pruebas): `docs/historial/ESTADO_traspaso_hasta_2026-12-04.md` (grep, no leer entero).
- **04-12: orden de «no subir» LEVANTADA** (sin fallas que noten los usuarios, se sube a criterio de Claude; ver CLAUDE.md).
- **Dueño 04-12: lo que importa ahorrar es tiempo y TOKENS de Claude, no minutos de CI.** Leer poco, paquetes por zona, sesiones cortas.
- **Rama viva: `ccr-c7ee70d7-m29g96`** (= ccr-b9ff2805 + esto). Lo que lleva y aún NO está en una APK verde:
  · De la 3214/3215 (CI 3215 ROJO solo por la PRUEBA `lpvida` S8, ya arreglada): (a) internet prestado por MI BT no es otro camino;
    (b) llamada fuera de la app con aviso y Colgar; (c) barra del modo concierto; (d) aviso con los últimos 10 mensajes; (e) P3; (f) vaivén BT.
  · Bluetooth chico/mediano ✅: btcopias inestable (espera del acuse 8→15 s), M9c (medidas en el resumen diario), gemelo Kotlin de P3
    (`EstRegla.kt`), M1c paso A (`ScanHub.kt`, cupo de escaneos de todo el proceso), M10d (reanudar L2CAP), M5b (prueba de vida app cerrada,
    `SinAppVida.kt`), M4c (reintentos espaciados con app dormida, `OutboxDial`), M10c (texto largo entero a app dormida).
  · Revisión externa de la 3213 ✅: enviar sin dirección no congela el hilo; `index.html` sin styles.css; «Agregar» vacío con Reintentar/Invitar.
  · Forma de trabajo ✅ (04-12): CI en 4 partes (sale con la próxima APK); `node tests/sim/preflight.js --base` = base publicada en
    `builds/base` para la «roja antes»; paquetes por zona (CLAUDE.md GASTO). Script de Gradle descartado (Default; falta NEXO_DIAG_PRIV).
  · NOVEDADES (bloque APK) escritas para (a)–(d); faltan las de lo demás antes de subir.
- **Antes de subir (cuando el dueño diga):** `prepush.js` con todo + NOVEDADES al día; commit normal encima (un push solo de [skip ci] no
  dispara el CI). Pruebas para el dueño: llamada con la app atrás; modo concierto; aviso con varios mensajes; prestar internet por BT.
- **04-12: APK subida a NEXOCHAT** con todo lo de arriba + Wi-Fi Direct «ocupado» sin 10 min de castigo (pausa 30 s; `wdoff` W7).
  Revisión previa: rojas explicadas — `wdoff` (prueba nueva contra código viejo; con el arreglo verde), `pressall` (ajustada: «Reintentar»
  quita el aviso a propósito y se prueba al final; verde 139/139), `estadovideo` (Chromium del contenedor: falla también con la base).
  Kotlin `gradle test` y tipos Android verdes. **= CI 3216** (lanzado 04-12 01:12 México, commit 48feaa6; 1.º con 4 partes).
  CI 3216: las 4 partes de pruebas VERDES (04-12 01:42 México); la APK aún armándose al cerrar este bloque.
- **04-12 madrugada (sesión `claude/apk-3216-ci-review-hv19z8`, sin APK, todo [skip ci]):** internet medido (CALIDAD_CAMINOS §6: 58 %,
  todo ≥ 2; prueba nueva `tocadeg`); ✕ de la cámara fuera; `READ_MEDIA_IMAGES/VIDEO` fuera del manifiesto (sin uso; PROBAR en Android
  13+: elegir foto/archivo y guardar adjunto); borrador de términos de uso (privado `PLAY_FICHA/TERMINOS_DE_USO.md`, revisa el dueño);
  roja-antes del domingo `tests/sim/chat2000.js` (hoy 2000 de 2101 y 692 KB reescritos por mensaje; NO está en ci.js: se añade con el
  arreglo). Docs al día y ordenados: `docs/INDICE.md` = puerta de entrada; cada doc con su línea de estado (público y privado).
  DTX en llamadas: NO es chico (sin latido, el otro ve «Reconectando…» a los 4 s y corta a los 15 s): mediano, con latido de control.
- **04-12 diag. S23 (3213):** propios con una ✓ 47 h con el chat igual → la sincronía firmada ahora pone ✓✓ (`ble_sync._syncHasIt`,
  `sincro.js` paso 4; [skip ci], va en la siguiente APK).
- **04-12 día (misma rama, [skip ci]):** sin «›» gris en la cabecera del chat; internet «listo» solo con alguno de SUS relés abierto
  (`canReach`, `leeen` E7); cuadre con «texto hasta ✓✓ (media)» por contacto y camino. Internet prestado «Jump→puente→Wi-Fi» = parte
  del mando único (grande). Siguiente chico de caminos: MEDIR Wi-Fi local, Wi-Fi Direct, puente, `net.gw` y cambio (CALIDAD §2).
- **Siguiente APK (a criterio, cuando haya más):** commit normal encima de esta rama → NEXOCHAT, con NOVEDADES al día y `prepush.js`.
- **Pendiente:**
  · DOMINGO 06-12 tras el reinicio (2:00), en este orden y por qué: (1) diagnósticos/pruebas del dueño; (2) chats > 2000 (pérdida
    silenciosa e irreversible; PLAN_CAPACIDAD §1; arranca con `chat2000.js` en rojo); (3) mando único `elegir()` (M11c;
    dueño 04-12: conexiones y cambio dirigidos desde un solo sitio; incluye internet prestado Jump→puente→Wi-Fi); (4) medir Wi-Fi local,
    WD, puente, `net.gw` y cambio (CALIDAD §2); (5) M1c paso B (mejora sin falla visible). Editor de fotos más ágil: NO es prioridad.
  · Hasta el domingo, lo chico NO de caminos (lista completa en AREAS «Falta»): aviso con texto con la app cerrada (`BgInbox.kt`),
    revisar adjuntos por su contenido real (seguridad, aprobado), sincronía S2/S3, notas de vídeo. Del dueño: quitar «por Bluetooth/en
    línea por…» en la versión de tienda (¿ya?), ubicación en vivo (choca con «sin ubicación en segundo plano»), APK de tienda antes del 10-12.
  · Después: Wi-Fi Direct mediano → internet mediano (M3 «listo» según dónde lee él) → Wi-Fi Aware → «modo switcheo» (`elegir()`).
  · Temporizadores en segundo plano → con rendimiento.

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
