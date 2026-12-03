# Auditoría de caminos y cambios de camino — PENDIENTE GRANDE (dueño 01-12-2026 ~21:30)

> **Estado del documento (03-12):** VIGENTE · tipo: plan · 0 % (sin empezar) · prioridad 🟠 · índice: `docs/INDICE.md`

**Encargo del dueño:** revisar parte por parte TODAS las condiciones de conexión, reconexión y cambio de camino, para que cada
punto sea **instantáneo, eficiente, elástico y sin errores**. Es «nuestro caballo de batalla». Se hace **por partes y con calma**,
cuando haya menos carga (no compite con la tienda ni con lo urgente). PORQUÉ: primero se crearon los caminos, luego el cambio entre
ellos, y cada análisis (p. ej. el de Bluetooth) destapó detalles que se fueron puliendo build a build; falta una revisión de conjunto
que deje cada transición definida, medida y probada, en vez de arreglos sueltos.

**Lo que ya existe y NO se repite (se usa como base):**
- `CONTRATO_CAMINOS_28-11.md`: el DISEÑO (contrato de un camino, estados, tabla de decisiones S1–S9, anti-oscilación, calendario
  por mensaje, escenarios §C, orden de migración §D). Es el «cómo debería ser».
- `CAMBIO_CAMINOS_PLAN.md`: calidad medida E1–E4 (E1, E2 y lo principal de E3 hechos el 01-12).
- `historial/MEDICION_CAMINOS.md`, `ENRUTADO_27-11.md`, `DECISIONES_30-11.md` §7.
Esta auditoría es el «cómo ES hoy, cuánto tarda y dónde falla», contrastado con ese diseño.

**Diagnóstico de partida (Claude, 01-12; se confirma en la fase 2, no son medidas):** algunas transiciones ya son rápidas (Wi-Fi propio
caído → Bluetooth en ≤ 3 s, 3023; acuse de Wi-Fi Direct en 8 s, 3197; con E3, malo → camino ya preparado al momento). Otras siguen
lentas o sin definir: volver a enlazar el Bluetooth tras una caída (esperas del nativo, escaneo), enterarse de que el otro está por
internet (saludo hasta ~20 s), descubrir puente/Jump, y todo con la app dormida (la decisión la toma la app viva; el nativo solo en
parte). Y la decisión está repartida en ~10 sitios (resolvedor, `_markBleDead`, `_lanSoftDown/_lanDown/_lanDegraded`, `_netDown`,
`relink`, `upgradeLinks`, red de seguridad de entrega, Jump, Wi-Fi Direct, puente, llamada `_sendFrame`, `calidad_live`): cada uno
correcto en lo suyo, pero sin un mapa único es fácil que dos choquen o que un caso quede sin dueño.

## Fases (cada una se cierra, se apunta aquí y se le dice al dueño antes de la siguiente)
| # | Qué | Sale | Costo aprox. (límite semanal) |
|---|---|---|---|
| F0 | **Inventario:** cada lugar del código (app y Kotlin) que elige camino o reacciona a que uno aparezca, empeore, caiga o vuelva | mapa único: quién decide qué y cuándo | 3–4 % |
| F1 | **Matriz de transiciones:** camino de origen × evento (aparece / se pone flojo / malo / cae / vuelve) × estado de la app (abierta, fondo, dormida, cerrada, pantalla apagada) × qué se manda (texto, archivo, llamada, grupo) → comportamiento esperado y **tiempo meta** | tabla con meta por casilla (instantáneo = ≤ 1–2 s si hay camino listo) | 3–4 % |
| F2 | **Medir lo de hoy:** cada casilla en `tests/sim/mundo` (y donde no alcanza, con los diagnósticos reales `[CALIDAD]`, `[RUTA]`) | tiempo real vs meta, casilla por casilla | 5–8 % |
| F3 | **Huecos:** lo lento, lo indefinido, decisiones duplicadas o que chocan, casos sin dueño; cada uno con su causa raíz (regla: solución robusta primero, parche al final) | lista ordenada por lo que vive el usuario | 2–3 % |
| F4 | **Arreglos por bloques**, cada uno con su prueba en `tests/sim` y su APK | casillas en verde | según huecos (≈ 15–30 %) |
| F5 | **Un solo decisor:** darle el mando a `elegir()` (contrato §D.3 fase 5) quitando los órdenes viejos uno a uno, también en Kotlin para la app dormida | una sola tabla manda | ≈ 10–15 % |

F0–F3 son análisis (≈ 13–19 % en total, una semana tranquila); F4–F5 se planean con lo que salga. Se puede ir de a una fase por
sesión. Lo pendiente de E3 (gemelo Kotlin, mando a `elegir()`) y E4 (llamada que cambia de camino) caen dentro de F4/F5.

## Cuándo
Cuando haya menos carga, preferible justo tras el reinicio semanal del límite. Antes, lo que frena el lanzamiento (versión de tienda,
probadores). Avisar al dueño del costo de cada fase antes de empezarla.
