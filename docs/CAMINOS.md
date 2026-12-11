# Caminos — documento vivo del área 2 (conexión, cambio de camino y robustez)

> **Estado del documento:** VIGENTE · tipo: estado + decisiones (hub del área) · al día 04-12 (§4 y §6 sin cambios desde entonces; lo nuevo, en AREAS §2 y `docs/PLAN_TOP3.md`) · índice: `docs/INDICE.md`
> El avance con su % y la lista de lo que falta, ítem por ítem, está en `docs/AREAS.md` §2 y 🔴 1–7 (no se repite aquí).
> Aquí: qué manda hoy en cada camino, en qué documento está el detalle y qué orden de trabajo sigue.

## 1. Principios vigentes (base de todo; reglas con su porqué en `docs/ESTANDAR.md` §1)
1. **Todos los caminos**, nunca recortarlos; se mide para arreglar, no para quitar. Caminos nuevos: bases ya, sin esperar la demanda.
2. **Un dueño por cosa** (contrato §0): el estado del enlace lo lleva su camino; qué camino se usa lo decide UN enrutador (`elegir()`);
   cuándo se reintenta un mensaje lo decide UN calendario. Los caminos informan, no deciden política. Una política, dos ejecutores
   (la app calcula; el nativo ejecuta el plan ya calculado).
3. **Cambiar de camino solo con causa medida**, de una lista cerrada (contrato B.2.4), con una línea `[RUTA]`; anti-brincos (B.3: 3
   lecturas para bajar de rango, 8 para subir). Sin autolimitarse.
4. **Tres vidas distintas** (contrato A.3): «el camino vive» ≠ «la app del otro contesta» ≠ «el teléfono del otro tiene el mensaje».
5. **Nada se pierde y nadie se rinde con un texto:** los topes frenan el ritmo, nunca borran.
6. **Malla abierta:** Jump, puente, internet prestado y banderas del anuncio, para cualquier Nexbeat cercano (sin datos que identifiquen).

## 2. Qué documento manda (cuando chocan, gana el de arriba)
1. `docs/DECISIONES_30-11.md` §3 (escaneo Bluetooth), §4 (qué camino según dónde está el otro) y §7 (rangos bueno/intermedio/malo):
   decisiones del dueño; mandan sobre el plan BT y el contrato.
2. `docs/CONTRATO_CAMINOS_28-11.md`: contrato común de un camino (§A), diseño del enrutador y tabla `elegir()` (§B), escenarios (§C),
   orden de migración (§D). Dentro, **§G** (decisiones 29-11) reemplaza a las opciones de §F. §B.2.10 = caminos nuevos.
3. `docs/PLAN_BLUETOOTH_28-11.md`: capa Bluetooth en el nativo (`LinkHost`, `LinkFsm`, prueba de vida, «vuelve sola»); **§7.0** manda sobre
   el detalle de §4–§5. Fases 1–2 hechas (APK 3190).
4. `docs/CAMBIO_CAMINOS_PLAN.md`: cambio por calidad medida, escalones E0–E4 (rangos de partida en su §2).
5. `docs/COORDINACION_CAMINOS.md`: dos Nexbeat se dicen su estado (`est`) y eligen juntos; escalones P1–P5; §10 decidido.
6. `docs/CALIDAD_CAMINOS.md`: estándar de medición (casillas M1–M12, nivel 0–5) por camino; §4 huecos de Bluetooth.
7. `docs/ENRUTADO_27-11.md`: enrutado por contacto con causa (base del contrato; se conserva porque el código lo nombra).
Referencia (fotos de un día; no se mantienen, el código las nombra): `docs/REDES.md` (panorama de cada red, 20-11), `docs/WIFI.md`
(cómo se armó el Wi-Fi local). Historia: `docs/historial/AUDITORIA_CONEXIONES_28-11.md` (base del contrato y del plan BT),
`docs/historial/INTERNET.md` (cómo se armaron relés y Tor), `docs/historial/MEDICION_CAMINOS.md`.

## 3. Elección de camino hoy (DECISIONES_30-11 §4)
- Los dos en la MISMA Wi-Fi → **Wi-Fi local** (margen 2–5 s sin brincar). PORQUÉ: gratis para los dos.
- Cerca → **texto por Bluetooth**; fotos y audios medianos por L2CAP; vídeos y archivos grandes por **Wi-Fi Direct**; el corte por
  VELOCIDAD MEDIDA (por contacto, M4b), no por tamaño fijo. Si falla (sin ✓✓) → internet. PORQUÉ: si solo uno tiene Wi-Fi, internet le
  cobra datos al otro.
- Lejos → **internet** (relés Nostr + Tor + relés de reserva; relé propio en espera de ingresos: `docs/SERVIDOR_PROPIO.md`).
- Wi-Fi Aware, cuando LOS DOS lo tengan: prioridad sobre Wi-Fi Direct y Bluetooth para lo que se manda (contrato §B.2.10).

## 4. Estado por camino (resumen; el detalle de lo que falta, en AREAS §2)
| Camino | Calidad (CALIDAD_CAMINOS) | Estado vigente | Detalle |
|---|---|---|---|
| Bluetooth | 49 % medido (04-12, APK 3219) | Capa entera en el nativo (fases 1–2); chico/mediano de §4 hecho 03/04-12; falta **M1c paso B** (`ScanPlan` decide los escaneos, GRANDE: tras el reinicio) | PLAN_BLUETOOTH, CALIDAD §3–4, DECISIONES §3 |
| Wi-Fi local | sin medir | cambio al instante, Wi-Fi ↔ datos (3023, 3085) | WIFI.md, contrato A.8 |
| Wi-Fi Direct | sin medir (siguiente) | funciona cuando se intenta (≈ 22 MB/s); «ocupado» sin castigo de 10 min (04-12); falta la prueba del dueño sin Wi-Fi ni datos (vagón) | contrato A.8, AREAS 🔴 4 |
| Internet | 58 % medido (04-12, CALIDAD §6) | relés por puntos, pausas por clase de evento (contrato §G), ahorro con datos móviles | contrato §B.5, §G |
| Puente / Jump | sin medir | en cadena (3072); falta preferir Jump BT → puente → Wi-Fi local con internet prestado | contrato §B.6, AREAS 🔴 3 |
| Internet prestado | sin medir | el de MI propio Bluetooth no cuenta como otro camino (P3, 04-12) | COORDINACION §9 |
| Caminos nuevos | nivel 0 | diseño (Wi-Fi Aware, punto de acceso local, BT clásico, satélite; LoRa solo el hueco); descartados SMS, NFC, UWB | contrato §B.2.10 |

## 5. Cambio entre caminos y coordinación
- **Rangos del dueño (DECISIONES §7):** bueno = nada; intermedio = avisar al otro y preparar juntos la mejor alternativa (si no hay,
  avisar a los dos); malo = cambiar al camino ya preparado, sin corte. El parche «Conectando…» de la llamada, solo como último recurso.
- **Escalones (CAMBIO_CAMINOS_PLAN):** E1 medir, E2 aviso entre los dos y lo principal de E3 HECHOS (01-12). Faltan el gemelo Kotlin
  (app dormida, M11b), el mando entero a `elegir()` (M11c) y **E4** = llamada que cambia de camino sin cortarse (M11d).
- **Coordinación (COORDINACION_CAMINOS):** P1 y P2 hechos en la app (estado en el saludo y en «cq», con batería baja/cargando); P3 hecho
  en la app y su gemelo Kotlin (`EstRegla.kt`, 04-12); faltan el tope de enlaces del nativo en la foto, P4 (banderas abiertas en el
  anuncio + a quién conectar) y P5 (multitud: reparto de puentes; con `docs/EDC_LIMITES.md`).
- **Orden del dueño (30-11 y 03-12):** terminar los arreglos de cada camino (Bluetooth → Wi-Fi Direct → internet), luego Wi-Fi Aware, luego
  el «modo switcheo»: UN solo sitio decide y mueve el cambio de camino (`elegir()`, «no quiero cosas repartidas»), y al final la llamada
  que cambia de camino. Cada parte: chico y mediano primero, probado. PORQUÉ: cada paso se apoya en el anterior.

## 6. Auditoría de caminos F0–F5 (encargo del dueño 01-12; EN CURSO desde 07-12: F0 hecho, F5 casi, 4 hallazgos arreglados)
Revisar parte por parte toda condición de conexión, reconexión y cambio de camino para que sea **instantánea, eficiente, elástica y sin
errores** («nuestro caballo de batalla»), por partes y con calma, tras el reinicio semanal y avisando el costo de cada fase.
PORQUÉ: los caminos y el cambio se hicieron por etapas y cada análisis destapó detalles; falta una revisión de conjunto. Hoy la decisión
está repartida en ~10 sitios (resolvedor, `_markBleDead`, `_lanSoftDown/_lanDown/_lanDegraded`, `_netDown`, `relink`, `upgradeLinks`, red
de seguridad, Jump, Wi-Fi Direct, puente, `_sendFrame` de la llamada, `calidad_live`). El estándar de medición es `CALIDAD_CAMINOS.md`.
| # | Qué | Sale | Costo aprox. |
|---|---|---|---|
| F0 | Inventario: cada lugar (app y Kotlin) que elige camino o reacciona a que uno aparezca, empeore, caiga o vuelva | mapa único de quién decide | 3–4 % |
| F1 | Matriz: camino × evento × estado de la app (abierta, fondo, dormida, cerrada, pantalla apagada) × qué se manda → comportamiento y tiempo meta | tabla con meta (instantáneo = ≤ 1–2 s con camino listo) | 3–4 % |
| F2 | Medir lo de hoy en `tests/sim/mundo` (y con `[CALIDAD]`/`[RUTA]` de diagnósticos reales) | tiempo real vs meta | 5–8 % |
| F3 | Huecos con su causa raíz (solución robusta primero) | lista ordenada por lo que vive el usuario | 2–3 % |
| F4 | Arreglos por bloques, cada uno con su prueba y su APK (incluye lo pendiente de E3 y E4) | casillas en verde | ≈ 15–30 % |
| F5 | Un solo decisor: el mando a `elegir()` (contrato §D.3 fase 5), quitando los órdenes viejos uno a uno, también en Kotlin | una sola tabla manda | ≈ 10–15 % |
Texto original del encargo: `docs/historial/AUDITORIA_CAMINOS.md`.

**Avance 07-12 (prueba única `tests/sim/auditcaminos.js`, en el CI; roja antes en la base 706dec7, verde después):**
- **F0 (mapa de quién decide), HECHO.** Decide SOLO `elegir()` (`src/core/ruta/elegir.js`: orden por tipo, P3, `wdPlan`, Wi-Fi Direct
  contra Bluetooth, `l2BeatsWd`, prestado, error tipificado, MALO). Le preguntan: el resolvedor (`_rutaElegir`), los avisos de cada camino
  (`_lanUp/_lanSoftDown/_lanDown/_lanDegraded`, `_netUp/_netDown`, `_markBleDead`, `_rutaError` → `_relinkPorTipo`), lo que va en vuelo
  (`relink`, `upgradeLinks`, `_betterPathNow`, `_doSend`), archivos (`_sendFileBest`, `planFor`, `eligible`, `fasterThanWd`, `big_file.route`),
  calidad (`preparar/cambiar`, `alternativa`), llamada (`calls._link`), Jump (`nextHop`, envío) y el reenvío (`_resendPendingMessages`).
  Con la app dormida decide Kotlin «por todos a la vez» (`OutboxBle/OutboxLan/NetOutbox`, `EstRegla.kt`; gemelo = M11b, grande).
- **F5, casi:** `wd.eligible`/`_slowSetup` (y su `_whyNot`, que contaba distinto) → `elegir()` (`wdContraBt`); `big_file.route` → `elegir()`.
- **Hallazgos arreglados:** A1 el contacto sale de internet con el Wi-Fi local listo: lo de internet quedaba pendiente y se le buscaba por
  Bluetooth (ahora sigue por el Wi-Fi); A2 un texto que encuentra el Wi-Fi caído al salir iba con el orden de los archivos (internet) en vez
  del de los textos (Bluetooth); A3 la pausa de reenvío sin confirmar (hasta 2 min) frenaba también a un camino NUEVO (ahora es por camino);
  F5 el diagnóstico de Wi-Fi Direct decía «no» con el envío yendo por él (MTU mínima + montaje lento).
- **Apuntados, HECHOS 07-12 (cada uno roja antes / verde después):** (1) `lan.canReach` cede con el Wi-Fi MALO solo a un camino que no
  esté también MALO, como `elegir()` (`lanmalo.js`); (2) `chat_stream._sendFailed`: un texto sigue con el orden de los textos y, si da el
  mismo enlace que falla, sin ese camino (`auditcaminos.js` A4); (3) el archivo grande que espera el Wi-Fi sale al quedar listo un camino
  (`nexo:ble:linkChange` → `bigFiles.kick`; 12,8 s → 0 s, `lanespera.js`); (4) `_markBleDead` pasa lo del enlace soltado al mejor camino
  listo por tipo, también OTRO enlace Bluetooth del contacto (`_relinkPorTipo`, `btotroenlace.js`). **Queda:** F1–F2 (matriz y tiempos),
  F3–F4 y M11b (E4 ya hecho: `llamadacamino.js`).

## 7. Cómo se actualiza
Al cerrar un escalón: su documento de detalle (§2), la fila de §4 si cambia el estado y AREAS §2 con su %. Lo cumplido de un plan largo
pasa a `docs/historial/` dejando aquí una línea.


## Regla: buzón y cercanía a la par (dueño, 04-12)
Si el contacto no está a la vista, lo que se manda (texto o archivo) se sube COMPLETO al buzón de internet y, al mismo tiempo, se le busca por Bluetooth/Wi-Fi local. Lo primero que entregue gana; el otro se cancela. Porqué: es más probable que el otro tenga red y lo baje del buzón antes de estar cerca; pero si está cerca, la cercanía es más rápida. Un rechazo de un servidor no deja nada a medias: se sube por otro.
