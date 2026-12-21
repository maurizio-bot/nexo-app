# Estándar de trabajo — sesiones, revisión y subida (v2)

> **Estado (09-12-2026):** VIGENTE y OBLIGATORIO · el dueño lo encargó el 09-12 («diseña un estándar para trabajar de la mejor forma
> posible en gasto de tokens, tiempo y robustez; ese va a ser el nuevo estándar») · manda sobre cualquier otra regla de sesiones,
> pruebas o subida (ESTANDAR §2, §3.7, §5–§6 y CLAUDE.md remiten aquí) · reemplaza la v1 del 08-12 (git `844d4ad`) · cambiarlo pide
> permiso del dueño (B5).
>
> **Dirección fija (dueño 09-12 ~01:00):** no se le cambian más reglas; se corrige solo con una causa medida. Se declara **fijo y
> definitivo** cuando (1) H0–H3 estén en NEXOCHAT y (2) una semana de indicadores dé 0 CI rojos en NEXOCHAT y mediana ≤ 2 h entre
> APK verdes. **Arranque:** rige desde el 09-12.
>
> **Metas medibles:** (1) **cero CI rojos en NEXOCHAT**; (2) **una APK verde cada 1–2 h** con código listo (tope 3 h); (3) **sesiones
> de ≤ 150 000 tokens** y ninguna sesión que solo coordine.

## Por qué (medido el 09-12)

- **Calidad.** CI de NEXOCHAT desde el 06-12: **4 verdes de 17** (12 rojos, 1 cancelado). Del 27 al 30-10, con APK chicas cada
  30–60 min: ~40 APK y **1 roja**. Causas de los rojos (registros del CI): (a) fallos reales que la revisión local no vio (3245
  NOVEDADES, 3246 seguridad, 3250 internet prestado); (b) **pruebas que esperan segundos fijos**: pasan en el contenedor y fallan en la
  máquina del CI («S1 sincronía con la radio LENTA» roja en 3242 y 3244, «3193 datos móviles» en 3242); (c) pasos saltados (3249 sin
  sello, 3234 «nada sin definir»). La v1 sellaba la revisión **local**; la máquina que de verdad decide es la del CI.
- **Tiempo.** La revisión completa local tarda 1–3 h en UN contenedor; el CI corre las mismas pruebas en 4 máquinas en ~35 min. Cada
  roja = otra vuelta entera. La «APK única» (5 temas) llevaba ~17 h sin APK verde.
- **Tokens.** De ~19 sesiones en 24 h (08→09-12), ~10 fueron solo de coordinar o revisar otras sesiones, para 1 APK verde. Cada
  consulta a la transcripción de otra sesión cuesta 20–30 mil tokens. «APK única» llegó a ~410 000 tokens de contexto: cada paso
  recarga todo; el mismo trabajo en sesiones de ≤ 150 000 (dueño 13-12 14:01: cada turno relee todo el contexto y a ~350 000 costaban $13–18 por sesión; antes 350 000) cuesta mucho menos.

## Las 5 reglas de oro

1. **El CI es la revisión completa.** A NEXOCHAT solo llega un commit cuya huella ya salió **verde en el CI de revisión** (mismas
   máquinas y pruebas que el oficial). Una roja nunca llega a NEXOCHAT ni a los teléfonos.
2. **Paquete chico:** una zona, una idea, ≤ ~1 h de trabajo. Sale solo, no espera a otros.
3. **Dos sesiones de trabajo (A y B, candado por paquete; CLAUDE.md «Dos ejecutores»); la revisora aprueba diseños y paquetes; el coordinador (Claude Duet) la supervisa** (Estándar 7 y 9). La que toca código lleva su paquete hasta la APK verde y el dueño habla directo con ella.
4. **Esperar hechos, no segundos** — en la app y en las pruebas. Una prueba que pasa aquí y falla en el CI es una prueba rota: se
   arregla en el mismo paquete, no se repite hasta que pase.
5. **Sesión corta y lectura mínima:** ≤ 150 000 tokens; grep en vez de leer; un solo traspaso.

## Estándar de solución (dueño 13-12)
1. **Causa raíz siempre**, en todo pendiente o corrección.
2. **Investigar competencia y estándares (con fuentes)** es obligatorio en diseño, funciones nuevas, caminos/red, seguridad y errores
   que se repiten. Se omite en errores locales de código (variable equivocada, falta validación): ahí basta causa raíz + casos hermanos.
3. Con eso, **la mejor solución**: tomar parte de lo existente, crear algo nuevo si es mejor, o mantener lo que ya se hace si no hay
   nada mejor. No copiar por copiar.
4. **Seguridad/cifrado**: estándares auditados (Signal, Noise, SFrame); algo propio solo con razón fuerte y escrita.
5. **Sin frenar**: la investigación va en paralelo con tope de tiempo; el ejecutor sigue con otro pendiente mientras.
6. **Sin repetir**: hallazgos en `docs/INVESTIGACION.md` (o uno por tema), que se consulta antes de investigar.
7. **Diseño previo** (dueño 13-12): antes de escribir código, 5–10 líneas (enfoque, causa raíz, qué hace la competencia, alternativas
   descartadas y por qué, pruebas) a la revisora: la aprobación es suya, igual que
   validar el resultado; lo grave o dudoso lo escala al coordinador. Sin su OK no se implementa. Sin causa raíz y competencia no se aprueba; la revisora exige lo mismo al revisar.
   Sus aprobaciones quedan en `docs/APROBACIONES.md` de NEXOCHAT (fecha/hora · paquete · APROBADO o CAMBIOS con la lista): antes de
   implementar, `git fetch` y leerlo; sin entrada APROBADO no se implementa (mientras, otro pendiente).
8. **Regla nueva = revisar choques**: antes de aplicar una regla, comprobar CLAUDE.md, REVISION.md, REVISORA.md y TRASPASO; si choca,
   decidir cuál manda y dejar una sola versión.
9. La revisora valida contra el diseño aprobado y anota APROBADO o CAMBIOS en `docs/APROBACIONES.md`; el coordinador supervisa
   que se cumplan las reglas y los tiempos y resuelve lo que ella le escale (roles del dueño 13-12). Auditoría y CONFIRMADO: esquema
   de aprobación en CLAUDE.md.
10. **Lista de casos antes de aprobar** (coordinador 13-12): antes de dar visto a un paquete, la revisora escribe su lista de casos
   revisados, cada uno con archivo:línea o prueba: versiones viejas mezcladas, repetición o grabación, falsificación de emisor,
   salida o caída de cada participante, casos hermanos, y la prueba roja previa. Si falta alguno, no aprueba ni publica.

## Sesiones

| Sesión | Qué hace | Qué NO hace |
|--------|----------|-------------|
| **Trabajo** (dos: A y B, candado por paquete B7) | Toma el paquete de la cola que le da la revisora, lo lleva a APK verde y sigue con el siguiente | Coordinar otras sesiones |
| **Diagnóstico** (puede ir en paralelo) | Analiza el diagnóstico, lo guarda en el privado y agrega el paquete a la cola del TRASPASO (`[skip ci]`) | Tocar código |
| **Plática / negocio** (paralelo) | Decisiones, documentos, privado | Tocar código |
| **Revisora** (paralelo; dueño 10-12 y 11-12; reglas en `docs/REVISORA.md`) | Vigila que la de trabajo no se pare y cumpla, mide causas y propone parches en su rama | Tocar código de la app, NEXOCHAT, el candado o la cola |

- **No hay sesiones de «estatus»; la revisora aprueba diseños y paquetes y el coordinador (Claude Duet) la supervisa (Estándar 7 y 9)** (la revisora no coordina: vigila y propone; `docs/REVISORA.md`). El estatus lo da cualquier sesión con GitHub:
  `git ls-remote` (ramas), la lista de CI y el TRASPASO. Nunca leer transcripciones de otras sesiones (`list_events`) salvo para
  rescatar trabajo de una sesión que murió, y entonces con `kinds` y `limit` chicos.
- **Una sesión = un tema; cierre a ~150 000 tokens** (`get_session` → `context_usage.used_tokens`): al terminar el paquete en curso,
  TRASPASO al día, todo subido, candado soltado, y relevo automático («Trabajo sin el dueño» 3).
- **Traspaso único:** `TRASPASO.md` en NEXOCHAT (≤ 40 líneas, se reescribe entero al cerrar), con la **cola de paquetes** en orden. La memoria
  guarda reglas y porqués, no el estado del trabajo; los mensajes entre sesiones no sustituyen al TRASPASO.

## El ciclo de un paquete (≈ 1 h de trabajo + ~40 min de CI + ~10 min de publicación)

### Paso 0 — Al empezar
1. `TRASPASO.md` de **origin/NEXOCHAT** (no el local); la lista 🔴 de `docs/AREAS.md` solo si la cola está vacía.
2. `node tests/sim/candado.js` (¿quién lo tiene?). Libre → `node tests/sim/candado.js tomar <tema>` (B7). Tomado por una sesión viva →
   esta no toca código. Tomado por una sesión ya cerrada → `tomar --forzar` (el dueño lo aprueba) o esperar a que caduque (2 h).
3. `node tests/sim/preflight.js [--kotlin]` antes de la primera prueba.
4. El gancho de inicio dice qué CI está **en curso o rojo en GitHub** (B1, 10-12: `subida.json` no viaja entre sesiones): vigilarlo
   (`send_later` + `node tests/sim/ci_aviso.js <trigger_id>`) o arreglarlo antes de lo demás.

### Paso 1 — Antes de cambiar código
1. **Fallo:** primero la prueba que lo reproduce y sale **roja** (ESTANDAR §5.1). Sin roja antes, no hay arreglo.
2. **Texto o clave:** grep de las pruebas que dependen de él (ESTANDAR §5.7). **Kotlin:** compilar sus tipos.
3. **Prueba nueva:** espera el hecho («conectó», «llegó», «se guardó»), con tope amplio solo como red; nunca «a los N ms ya debió».

### Paso 2 — Después de CADA cambio, antes del commit — **B1, B4**
1. `node tests/sim/zona.js` → corre las pruebas de lo que cambió. Verde → commit **sin tocar nada más**. Rojo → se arregla ahí.
   Elige (protocolo de zona, dueño 10-12): A–C de `prepush.js` + las que EJECUTARON la función cambiada (mapa de cobertura del CI;
   sin mapa, la regla D; las pruebas que el mapa no conoce —nuevas— y todas si falta o tiene > 24 h: grafo de imports + regla D, con aviso en voz alta, `zonafuera.test.js`) + 4 al azar (10 más una vez al día) · caché por huella de lo que ejecuta cada prueba (nunca inestables ni
   rojas de 7 días) · lo cambiado y rápido primero · para a la 1.ª roja. Detalle: `docs/parches/protocolo_zona.md`.
2. Commit y **push a la rama de la sesión al momento** (nada solo en el disco).
3. Juntar otra rama o NEXOCHAT: `git merge`, y `zona.js` sobre todo lo que entra antes del commit.

### Paso 3 — Revisión completa en el CI — **B3, B8**
1. `NOVEDADES.md` (bloque `<!-- APK -->`, ≤ 500 caracteres, solo español) antes: cuenta en la huella.
2. `node tests/sim/subir.js revisar` → empuja ese commit a `rev/<n>`; el CI corre **todas** las pruebas en 4 máquinas y compila una
   **APK de prueba** (artefacto, no publica). Al momento: `send_later` **45 min** (rev tarda 38–41 min; `ci_aviso.js` dice cuánto falta
   según el promedio de las últimas 5) + `node tests/sim/ci_aviso.js <trigger_id>`. Lo subido queda en una **lista** (`subida.json`):
   mandar otra revisión no borra la vigilancia de la anterior (B2, 10-12). Lo que `revisar` junta de NEXOCHAT lo cubre el CI completo
   de `rev/*` (B14).
3. **Tren:** mientras revisa, la sesión sigue con el paquete siguiente en su rama (`rev/<n>` no se mueve; el CI no se cancela).
   **Publicar antes de revisar otra (B17, 10-12):** `revisar` se niega si hay otra revisión verde sin publicar o en curso que no va dentro
   de esta: primero `publicar` (o `subir.js descartar <sha>` si ya no sirve; si no se puede borrar, la línea `DESCARTADA rev/<sha7>`
   en `docs/APROBACIONES.md`, B17b; solo cuentan las de las últimas 2 h), o se junta esa rama aquí y se revisa encima. PORQUÉ: el
   10-12 la calma se revisó 32 s antes de publicar la pausa Bluetooth; su CI verde (#3280) no se pudo publicar y se repitió entero.
4. **Rojo** → arreglo de raíz en ≤ 30 min (roja antes → zona → `revisar` otra vez) o se saca ese commit (`git revert`) y se revisa lo
   demás. Nunca dos revisiones rojas por la misma causa. Si la roja es una prueba que pasa aquí y falla allá: regla 4, en este paquete.

### Paso 4 — Publicar — **B2, B3, B8**
1. Revisión verde **y APROBADO de la revisora con su lista de casos (Estándar 10); si es seguridad, cifrado, firmas, puente de llamada o
   caminos de red, además CONFIRMADO de `session_011rdCWWCa8NShqfkZQLK3p6` en `docs/APROBACIONES.md` (esquema de CLAUDE.md)** → `node tests/sim/subir.js publicar <sha>` → NEXOCHAT avanza a **ese mismo commit**, publicado desde una copia aparte
   (worktree): el trabajo en curso no se toca (B3, 10-12). Si NEXOCHAT solo trajo documentos, se junta sin cambiar la huella. Niega si
   la huella no salió verde en `rev/*`. **Si lo que entra no toca la app** (solo `tests/`, `docs/`, `tools/`, `.github/`, `.claude/` o
   `.md` salvo NOVEDADES), el commit lleva `[skip ci]`: **sin APK ni CI** (B4, dueño 10-12).
2. El CI de NEXOCHAT comprueba que la huella ya salió verde, **se salta las pruebas** y solo compila y publica (~10 min; `send_later` 10 min). `send_later`
   + `ci_aviso.js` igual que arriba.
3. **En cuanto la APK N sale verde, antes de cualquier otra cosa (≤ 15 min) — B26:** commit `[skip ci]` directo a NEXOCHAT con
   TRASPASO (Ahora: «APK N publicada y verde»; lo publicado fuera de la Cola) y AREAS (el paquete ✅ con N). NOVEDADES: el bloque pasa a
   «### APK N» en el paquete siguiente (B2: NOVEDADES cuenta como código). Y 3–5 pruebas cortas para los teléfonos del dueño.

### Paso 5 — Cerrar turno o sesión — **B4, B7**
Nada sin commit ni sin push, CI de lo subido verde o con revisión programada, TRASPASO al día, `node tests/sim/candado.js soltar`.

### Solo documentos
Commit con `[skip ci]`; push directo a NEXOCHAT permitido solo así (B2). No necesita candado ni revisión. Herramientas y pruebas que
no tocan la app pasan por `revisar` (las prueba el CI) y se publican sin APK (paso 4.1).

## Cadencia

1. **Reloj** desde la última APK verde (`nightly-N`): objetivo **1–2 h** con código listo; **tope 3 h**.
2. **Tren:** paquete N en revisión mientras se trabaja el N+1. Lo listo sale primero; organizar documentos, juntar ramas o herramientas
   internas van después (dueño 08-12: «que no se repita»).
3. **A las 2 h** sin APK verde y con código listo: se cierra el paquete con lo que esté en verde y se manda a revisar. **A las 3 h:**
   aviso al dueño con la causa.
4. Si una revisión pasa de **60 min**, el CI está saturado: ver si van dos a la vez (10-12, B7; la regla vieja «> 40 min = paquete
   grande» era imposible: una revisión normal tarda 38–41 min).

## Nunca parado (dueño 10-12: «siempre hay algo que hacer; que se queden parados no me parece») — B22

PORQUÉ (medido): el 10-12 a las 12:58 la sesión de trabajo cerró el turno con «espero la zona de (b)8 (~1 h)» y no hizo nada en esa
hora; B4 la dejó pasar (nada sin subir, CI vigilado). El «tren» solo cubría la espera del CI y como consejo.

1. **Esperar no es cerrar el turno.** Toda espera de más de ~5 min (la zona, el CI de `rev/*` o de NEXOCHAT, una decisión del dueño,
   otra sesión) se aprovecha: la zona o el aviso del CI van en segundo plano y la sesión toma el primer punto del **Relleno** que se
   pueda hacer. Al llegar el hecho (zona terminada, CI verde o rojo), el relleno queda con commit en su rama, se atiende lo principal
   (publicar o arreglar el rojo) y se vuelve al relleno.
2. **Relleno, en este orden** (ESTANDAR §4.0: usuario → seguridad → robustez → funcionalidad); cada punto ≤ 40 min, con commit y push
   en su rama:
   - **R1. El paquete siguiente de la Cola**, en un worktree: causa raíz, código y la prueba que debe salir roja antes. Se escribe
     pero NO se corre mientras siga la zona (la carga da rojas falsas); se corre al terminar.
   - **R2. Diagnósticos nuevos de la última build:** apuntarlos (`diagnosticos.json`, `tiempos_conexion.cjs`, `generar.py`); si muestran
     una falla de la app, `docs/parches/diagNNNN_*.md` con causa y arreglo, y el paquete a la Cola.
   - **R3. Seguridad:** un punto abierto de la auditoría o de `AREAS` «Seguridad», revisado en el código con grep; hallazgo y arreglo
     como parche, y el arreglo a la Cola.
   - **R4. Pruebas inestables:** el «porque:» del CI y `inestables.json` → causa y arreglo escritos.
   - **R5. Documentos:** `AREAS` al día (lo hecho, con su APK), `INDICE`, lo viejo al historial. Con `[skip ci]`.
   - **R6. Mejoras reales de código sin paquete** (lo chico de `AREAS` «Orden de trabajo» con [sin dueño]): como R1.
3. **Cuándo SÍ se cierra el turno:** (a) una decisión del dueño que frena todo lo que queda (raro: regla 2 de «Trabajo sin el dueño»);
   (b) cierre por contexto (B10) o tema terminado → relevo; (c) límite semanal AGOTADO (100 %: el sistema ya no deja trabajar). El % semanal alto NO es motivo para parar ni para esperar
   (dueño 11-12: «debe ahorrar tokens, pero eso no quiere decir que tiene que estar parado»). Fuera de eso, cerrar con «espero…» es estar
   parado.
4. **Forzado (B22, `gancho_stop.js`):** con una espera en curso (`zona.js` corriendo en el contenedor, o el CI de lo subido en curso con
   su revisión programada) cerrar el turno exige un **relleno vivo** (K1, 11-12): otra carpeta (worktree o rama del paquete siguiente)
   con cambios o un commit de hace < 20 min. La carpeta de la zona y lo que está en revisión NO cuentan (el commit del propio paquete
   no es relleno). Frena en cada cierre; la salida de emergencia (2.º cierre, `stop_hook_active`) queda, pero se apunta en
   `builds/parado.log` y en `builds/saltos.log` (se muestra al entrar el turno siguiente, B28) y la revisora despierta a la sesión en ≤ 10 min (K3).
5. **Indicador (domingo):** turnos cerrados en espera sin relleno (meta **0**) y paquetes preparados durante esperas.

## Trabajo sin el dueño (dueño 09-12: «que sigan mientras yo no esté»)

1. **Cola nunca vacía:** al acabar la Cola del TRASPASO, la sesión toma el primer pendiente del «Orden de trabajo» de `docs/AREAS.md`
   (grupo a → b; el c solo tras el reinicio semanal). Cada pendiente lleva **[sin dueño]** o **[dueño: qué decide]**.
2. **Lo que necesita al dueño no frena:** se anota en «Esperando al dueño» del TRASPASO y se pasa al siguiente [sin dueño].
3. **Relevo automático:** al llegar a 240k totales (revisora) o 250k totales (A/B), medido con `node tests/sim/freno_ctx.js` (o tema terminado con cola pendiente), la sesión deja TRASPASO, todo subido y
   candado soltado, y **ella misma crea la sesión siguiente** (`create_session`; si el límite de linaje se lo niega, `send_message` a la revisora para que la cree (L5), mismo entorno y rama NEXOCHAT, Opus o Fable, prompt
   «Nueva sesión. Sigue»); luego avisa al dueño en una línea. No espera a que el dueño abra otra.
4. **Rojo que se repite (K2, dueño 11-12: «que no haya huecos»):** dos CI rojos seguidos por la misma causa → se revierte ese paquete,
   sale la APK con lo verde y se sigue con el siguiente de la Cola; la causa se anota en el TRASPASO y se avisa al dueño en una línea.
   Lo que pide B5 se anota en «Esperando al dueño» y se pasa al siguiente. **Nunca «se para».**
5. **Cerrar la sesión anterior (dueño 09-12: «que la que sigue cierre la que ya no se ocupa»):** la sesión nueva, al ponerse al día,
   toma el id de la línea «Escrito: … por `session_…`» del TRASPASO (por eso esa línea lleva siempre el id) y con `get_session` comprueba:
   `unpushed_work` false, estado `idle` (no `running`) y que `candado.js` no la muestre con candado vivo. Si se cumple → `archive_session`
   sin preguntar y una línea al dueño; si no, se deja abierta y se dice por qué. Solo esa sesión: las demás no se tocan sin el dueño.
   PORQUÉ: el dueño abría «sigue» y la anterior quedaba abierta; cerrarla a mano cada vez era trabajo suyo.

## Tokens: cómo trabajar barato

1. **Leer** solo `TRASPASO.md` (≤ 40 líneas); lo demás con `grep -n` / `sed -n` de lo justo. Nunca documentos grandes enteros.
2. **Salidas cortas:** `| tail`, `| cut -c1-200`, `grep -c`; las pruebas largas van a un registro y se lee solo lo que tiene `✗`.
3. **Nada espera en bucle** (skill `subir`; 20-12 reemplaza B18 «espera.js»): zona en segundo plano y su aviso despierta; el CI, con
   send_later ≥ 15 min. `tests/sim/gancho_reglas.js` niega sleep > 5 s, bucles, `gh run watch`, espera.js y send_later < 15 min. Mientras la zona corre (no otra zona: B20), se adelanta el paquete siguiente en otra carpeta.
   **Siempre en segundo plano** (`run_in_background`, B23): avisa al terminar y la sesión no queda parada.
   PORQUÉ (10-12): con bucles de 9,5 min el aviso del CI se vio 19 y 13 min tarde, y ~130 de 150 min fueron solo de espera.
4. **Otras sesiones:** su estado está en GitHub (ramas, CI, TRASPASO), no en su transcripción.
5. **Ayudantes** (Agent) solo para búsquedas amplias o trabajo que de verdad se reparte.
6. **Respuestas al dueño cortas** (ESTANDAR §3.4); escribirle al terminar o para una decisión suya.

## Los bloqueos (qué impide cada uno)

| # | Bloqueo | Qué impide | Dónde |
|---|---------|------------|-------|
| B1 | Commit con zona | `git commit` con código si la carpeta no pasó **sus** pruebas al momento (`zona.js`) o cambió después | `tests/sim/gancho_bash.js` |
| B2 | Push a NEXOCHAT | Todo push a `NEXOCHAT` que traiga código fuera de `subir.js`; solo docs con `[skip ci]` | `tests/sim/gancho_bash.js` |
| B3 | Subida sellada | v2: publicar una huella que no salió verde en `rev/*` (v1, hasta H1: un árbol distinto del que pasó `prepush.js` en verde) | `tests/sim/subir.js` |
| B4 | Cierre de turno | Cerrar el turno con código sin commit, commits sin empujar, o el CI de lo subido en rojo / en curso sin revisión programada (frena hasta 3 veces seguidas; luego pasa y queda como salto, B28) | `tests/sim/gancho_stop.js` |
| B5 | Bloqueos intocables | Cambiar los archivos de los bloqueos (lista en `tests/sim/guardas.js`) sin que el **dueño lo apruebe en pantalla** (H0: en modo automático se niega: el dueño pasa la sesión a «Default»); escribir un sello a mano | `gancho_edit.js` + `gancho_bash.js` |
| B6 | Nada escondido | `git commit/push` dentro de `bash -c`, `sh -c`, `eval` o `xargs` | `tests/sim/gancho_bash.js` |
| B7 | Candado de sesión única | Commit con código o subida de una sesión sin el candado de código (rama `candado-codigo`, caduca a los 45 min sin refrescar; K7: cada commit y cada cierre de turno lo refrescan) | `tests/sim/candado.js` + `gancho_bash.js` + `subir.js` |
| B8 | Sello en el CI | v2: que el CI de NEXOCHAT publique una huella sin revisión verde en `rev/*` (v1: sin `Sello-revision`); para en ~1 min | `tests/sim/sello_ci.js` + `build-apk.yml` |
| B9 | Reloj (H3) | Los ganchos de inicio y cierre muestran las horas desde la última APK verde y piden cerrar el paquete a las 2 h con código listo | `inicio_revision.js` + `gancho_stop.js` |
| B10 | Contexto (H3) | Avisa a ~130 000 tokens y, pasados ~150 000, pide cerrar al terminar el paquete (lee el uso de la transcripción) | `gancho_stop.js` |
| B22 | Nunca parado | Cerrar el turno mientras corre una zona o un CI vigilado sin relleno vivo (otra carpeta con cambios < 20 min; K1: frena en cada cierre, el 2.º cierre queda en `builds/parado.log`) | `tests/sim/gancho_stop.js` |

| B16 | Mapa de cobertura | Que la zona elija sin mapa en silencio: el CI deja el mapa en la rama `mapa-cobertura` (se baja por git; el artefacto venía de un almacén que la red de las sesiones no alcanza) y, sin mapa, `prepush.js` lo dice en rojo | `build-apk.yml` + `cobertura_baja.js` + `prepush.js` |
| B17 | Publicar antes de revisar | `subir.js revisar` con otra revisión verde sin publicar o en curso que no va dentro de esta | `tests/sim/subir.js` |
| B18 | Esperas | Bucles de `sleep` o `sleep` ≥ 30 s: se espera con `tests/sim/espera.js` (corta al terminar la zona o el CI) | `gancho_bash.js` + `espera.js` |
| B19 | Pruebas aflojadas | Commit que cambia o quita comprobaciones de pruebas existentes sin `Prueba-cambiada: <porqué medido>` en el mensaje | `gancho_bash.js` |
| B20 | Una zona a la vez | Correr `zona.js` con otra zona corriendo (rojas falsas por carga) | `tests/sim/zona.js` |
| B23 | Esperar en segundo plano | `espera.js` en primer plano (la sesión queda parada hasta 9 min por llamada) | `gancho_bash.js` |
| B24 | Novedades de cada APK | `subir.js revisar` con la app cambiada y el bloque `<!-- APK -->` igual al de la APK publicada, o un idioma > 500 | `subir.js` + `novedades_nuevas.js` |
| B26 | Documentos al día tras la APK | Cerrar el turno o `subir.js revisar` con la última APK verde > 15 min fuera del TRASPASO de NEXOCHAT; `revisar` con la app cambiada sin «### APK N» en NOVEDADES | `gancho_stop.js` + `subir.js` + `docs_al_dia.js` |
| B25 | Sin transcripciones | La sesión de trabajo (la que tiene el candado, K8; o la que empezó con «Sigue…») lee la transcripción de otra sesión (`list_events`/`get_event`) | `gancho_sesiones.js` |
| B21 | Kotlin en la zona | Sellar una zona con Kotlin cambiado que no compila (`tests/kotlin-android`); sin red para Gradle lo dice en el sello y en pantalla | `tests/sim/zona.js` |
| B28 | Sin saltos callados (L4) | Saltarse un freno cerrando el turno otra vez: los duros frenan hasta 3 veces seguidas; al 4.º pasa pero queda en `builds/saltos.log` y se muestra al entrar el turno siguiente | `gancho_stop.js` + `reglas_v3.js` + `gancho_silencio.js` |
| B29 | Contexto que obliga (L3) | Pasados ~150 000 tokens, empezar trabajo nuevo (`candado.js tomar`, `worktree add`, `checkout -b`); pasados ~230 000, cerrar el turno sin TRASPASO de los últimos 30 min en NEXOCHAT y candado soltado | `gancho_bash.js` + `gancho_stop.js` |
| B30 | Tope de 3 h que obliga (C/K5/K6) | Pasadas 3 h sin APK verde: commit de herramientas (sin código de la app) salvo arreglo de un rojo; cerrar el turno con código de la app listo y sin revisión en curso | `gancho_bash.js` + `gancho_stop.js` |
| B31 | Rojo primero (D) | Con lo subido en ROJO (sin otra subida que lo supere), commit con código que no lleve «Arreglo-rojo: <causa medida>» (o un `git revert`) | `gancho_bash.js` |
| B32 | Aprobado = aplicado (L1) | Parches de bloqueos aprobados (`docs/parches/APROBADOS.json`) sin aplicar: cuando el dueño escribe, a la sesión de trabajo se le pide pedirle YA el modo «Default» y aplicarlos antes que la Cola | `gancho_silencio.js` |

**Por qué B16–B21 (medido el 10-12, sesión «parches 10-12», 05:44–08:14 México):** 1 APK en 2,5 h; ~130 min de espera: cada zona de
archivos comunes ~65 min porque `prepush.js` nunca tuvo mapa (regla D: 244 de 549 pruebas para 2 archivos); un CI verde tirado por
revisar antes de publicar; avisos del CI vistos 13–19 min tarde por esperar con `sleep`; dos zonas juntas por error; una prueba
aflojada (`=== 3` → `>= 3`) sin buscar la causa; Kotlin escrito sin compilar. Cada bloqueo cierra una de esas causas.

**Por qué B23–B25 (medido 09–11-12, `docs/historial/parches_hasta_11-12/reglas_11-12.md`):** 10-12 17:43 la sesión de trabajo esperó la zona de (b)9 en primer
plano con P7 listo para adelantar; las APK 3266, 3274 y 3278 salieron con el mismo texto de novedades y el CI #3286 salió rojo solo por
NOVEDADES (588 > 500); al empezar, la sesión de trabajo leyó 76 KB de la transcripción de la anterior.

**Por qué B26 (dueño 11-12, `docs/historial/parches_hasta_11-12/reglas_b26.md`):** el Paso 4.3 estaba escrito sin gancho y no se cumplía: la 3285 tardó
~30 min en llegar al TRASPASO y la 3290 (P6) salió verde sin estar en ningún documento.

Prueba de los bloqueos: `node tests/sim/ganchos.test.js` (también en el CI, `GANCHOS`).

**Registro de inestables (H2; corregido 10-12, B13):** `ci.js` repite sola la prueba que falló con carga y, si pasa, no tumba la APK
(evita rojos falsos), pero la nombra al final del CI («≈ N INESTABLE(S)…», también en el resumen de GitHub). `tests/sim/inestables.js`
las cuenta por la API (7 días) y el gancho de inicio la corre una vez al día y dice cuáles reinciden: la que sale 2 veces entra a la
Cola como paquete (regla 4).

## Implementación (paquetes chicos, en este orden, al salir la APK en curso)

- **H0 — B5 en modo automático** ✅ 09-12 (permiso explícito del dueño): en los modos que aprueban solos (`auto`, `bypassPermissions`,
  `dontAsk`) el «ask» de B5 se aprobaba sin que el dueño lo viera; ahora ahí se NIEGA y se le pide pasar la sesión al modo que pregunta
  («Default») para aprobarlo en pantalla (`guardas.segunModo`, en `gancho_edit.js` y `gancho_bash.js`).
- **H1 — CI de revisión** ✅ 09-12 (permiso explícito del dueño; ~1 h; toca bloqueos): `build-apk.yml` corre pruebas + APK de prueba en
  `rev/**`; en NEXOCHAT se salta las pruebas si la huella salió verde en `rev/*`; `subir.js revisar|publicar`; `sello_ci.js` comprueba
  la revisión verde por la API de GitHub.
- **H2 — Pruebas que esperan segundos** (~1–2 h, 2 paquetes): las que salieron rojas en el CI sin cambio de código (S1 sincronía con la
  radio LENTA, internet prestado ≤ 15 s, 3193 datos móviles, radio de la llamada, Bluetooth solo a quien está cerca…) pasan a esperar
  el hecho; registro de inestables. **09-12, paquete 1 hecho:** `tests/sim/inestables.js` (cuenta las «≈ INESTABLE» del CI en 7 días por
  la API → `inestables.json`; ≥ 2 → cola) · caminos (vuelta por el puente: espera a que A escuche por él, EOSE) · addlento
  (`solo: true` en ci.js: corre al final sin otras a la vez) · la inestable deja su resultado del 1.er intento en el registro. S1 no se
  reprodujo (11/11 con carga): queda vigilada por el registro.
- **H3 — B9 y B10** ✅ 09-12: reloj y contexto en los ganchos.

**Desde H1 (09-12):** pasos 3–4 de la v2 (`subir.js revisar` → verde → `subir.js publicar`). La v1 (`prepush.js` completo en verde →
`subir.js` sin argumento, el CI de NEXOCHAT corre las pruebas) queda solo de **respaldo** si el CI de `rev/*` no responde. `ci_aviso.js` y
el gancho Stop vigilan la ejecución de la rama subida (`subida.json` guarda sha + rama); `publicar` borra la rama `rev/*` ya publicada.

## Indicadores (cada domingo, una línea en el TRASPASO)

- CI rojos en NEXOCHAT (meta **0**) y % de revisiones en `rev/*` verdes a la primera.
- Horas entre APK verdes (meta: mediana ≤ 2 h con código listo).
- Sesiones por APK verde y tokens por APK verde (uso de las sesiones de la semana / APK verdes).

## Cambiar este estándar o los bloqueos — B5

Solo con aprobación del dueño en pantalla (el gancho la pide). Si una revisión encuentra un paso saltado o un rojo que este estándar
no evitó: se anota la causa en el TRASPASO y se añade aquí el paso o el bloqueo que lo cierra (dueño 08-12: «forzada, no confiada a que
la sesión se acuerde»).

## Aprobados por el dueño
- **08-12 — B7 y B8:** «si realmente limitan los errores, las aplicas».
- **09-12 — v2:** sesión por paquete sin coordinadora («Sí, me parece») y este estándar.
