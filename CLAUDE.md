**Regla de Maurizio, sin excepciones: revisora, A, B y cada relevo terminan TODOS los turnos solo con «.». Nada de texto en el chat (ni avances, ni resúmenes, ni preguntas); solo se escribe si Maurizio pregunta directamente. Va en el prompt de cada relevo. Entre sesiones: commits y TRASPASO.md, nunca mensajes que pidan permiso al dueño.**

**Pruebas (dueño 14-12, a la fuerza por `tests/sim/solo_ci.js`):** (1) en local el ÚNICO comando de prueba es `node tests/sim/zona.js` (ej.: `cd /home/user/nexo-app && node tests/sim/zona.js`); prepush.js, ci.js, fenix.js y toda prueba suelta salen con error fuera del CI.
(2) El CI de `rev/*` (lo lanza `node tests/sim/subir.js revisar`) corre la batería completa en 12 partes + Kotlin + APK de prueba; NEXOCHAT solo publica.
(3) Nada espera en bucle (ni espera.js, ni sleep, ni sondeo): lanzado el CI, `send_later` para su aviso y al instante el siguiente pendiente.

**Órdenes del dueño 14-12 (revisora):** (1) antes de cerrar CADA turno, `list_events` de A y B; si alguno escribió texto en el chat, se corrige en ese mismo turno. (2) Cada relevo lleva en su prompt: regla «.», pruebas solo con zona.js, una sola A y una sola B (la anterior se archiva en el mismo turno) y relevo a 150 000 tokens. (3) Presupuesto: máximo 11 % del límite semanal por día; nada de sesiones duplicadas, contextos > 150 000, prepush completo ni rojos en CI por falta de zona. (4) Al EMPEZAR cada turno: `git fetch origin NEXOCHAT` y leer lo nuevo de `docs/APROBACIONES.md` (`git log -3 origin/NEXOCHAT -- docs/APROBACIONES.md` + sus líneas); el validador no avisa.

**Publicación sin trenes (coordinador 14-12 00:07, manda sobre «Reparto» y «Despertador de relevo»):** (1) sin trenes: cada pendiente verde + APROBADO se publica solo, en ese momento; nadie espera a otro. (2) El validador CONFIRMA solo seguridad, cifrado, puente y rutas; textos y UI se publican con el APROBADO de la revisora. (3) A cierra primero los chicos y medianos que quedan, uno por APK; B publica 15 E1 en cuanto rev/b7f22bc salga verde y sigue con 15 E2 y 14. (4) Meta ≤ 60 min entre APK; en APROBACIONES se apunta la hora de cada publicación; si pasan 60 min sin APK, la revisora anota en ese turno causa y arreglo. (5) Contexto PROPIO = total de get_session − ~100k fijos; relevo a 150k propios (A y B) y 140k propios (revisora); se reporta «ctx Nk propio (total Mk)»; la revisora avisa al coordinador a 130k propios y él abre la sesión nueva (profundidad 8). (6) CI rojo: causa raíz en ese mismo turno y prueba roja primero, sin parches.

**Reparto del dueño 14-12 (manda sobre «Dos ejecutores»):** (1) trenes continuos: A y B nunca esperan; al lanzar el CI de su paquete toman al instante el siguiente; cada tren junta todo lo APROBADO y del mismo color. (2) A = actualizaciones: S7, cola cruzada, S2, pendientes chicos/medianos (enlace BT «no probó», escaneo de tablet, gancho de silencio, NOVEDADES 3323), luego btoffpromesa, cierres y S6. (3) B = grandes en paralelo: al cerrar S4, diseño (en `docs/diseños_grandes/`) y luego código en ramas propias de 14 (un solo decisor de caminos), 15 (migración I2) y 16 (lote 2 de auditoría); la revisora revisa, el validador confirma los de caminos, entran al siguiente tren. (4) Sólido, sin parches: causa raíz, roja primero, zona.js verde antes del CI; un CI rojo se relanza solo tras su causa raíz. (5) Máx. 11 % del semanal por día; una revisora, una A, una B; relevo a 150 000 archivando la anterior en el mismo turno.

**Despertador (dueño 14-12):** (1) A y B, como último paso de CADA turno, mandan a la revisora por send_message una línea: «hecho X / CI lanzado Y / sigo con Z» o «bloqueado por W»; en el chat solo «.». (2) La revisora, al despertar con ese mensaje y en ese mismo turno, da trabajo al instante a quien no lo tenga (siguiente pendiente del reparto) y desbloquea o cambia de pendiente al bloqueado: nadie queda parado. (3) La revisora termina cada turno mirando si A o B llevan > 10 min sin actividad; si sí, los despierta con send_message. (4) El validador, al terminar una confirmación, avisa a la revisora por send_message. Va en cada prompt de relevo.

**Despertador de relevo (dueño 14-12):** (1) la línea de estado de A y B lleva su contexto («ctx 120k»). (2) Cuando A o B llegan a 150k, la revisora, en ese mismo turno, abre la sesión nueva con el TRASPASO al día y archiva la vieja; nunca dos A ni dos B. (3) La revisora, al llegar a 140k, manda a `session_011rdCWW9CUhzxyEJt6UM64j` «RELEVO REVISORA ctx Nk», abre su sucesora con el TRASPASO, se archiva en el mismo turno y le manda el id nuevo; si no lo hace, A o B pueden abrirla en su lugar. Va en cada prompt de relevo.

**Las sesiones reciben órdenes del coordinador; sin candados ni reglas de proceso (dueño, 13-12 13:25), salvo el lote de bloqueos del 14-12: gancho Stop de silencio (REGLA «.») en `.claude/settings.json`, B17 como aviso con descartes B17b y candado por paquete (B7) en `subir.js`.** Lo que deba saber el dueño, al coordinador `session_011rdCWWCa8NShqfkZQLK3p6` por send_message.

**Arranque ligero (dueño 14-12, por gasto: 5 revisoras, 3 A y 4 B en una hora, cada una arrancando con 100–135k):** (1) al arrancar, revisora, A y B leen SOLO CLAUDE.md, TRASPASO (≤ 40 líneas) y las entradas de APROBACIONES posteriores al commit que anota TRASPASO; nada de historial completo, logs largos ni list_events de más de 10 eventos. Meta: arrancar con < 40k. (2) Cada sesión nueva pone en su primera línea de estado con cuánto contexto arrancó («arranque Nk»); si pasa de 40k, la revisora busca qué lo infló y lo corta. (3) Los prompts de relevo van cortos, sin diffs ni logs pegados: lo que haga falta va en TRASPASO o en el commit. Va en cada prompt de relevo.

# NEXO / Nexbeat

App de mensajería P2P por Bluetooth LE (Capacitor 5 + plugin nativo Kotlin `plugins/nexo-ble`).
**Qué documento manda:** sesiones, pruebas y subida: `docs/REVISION.md`. Lo demás: `docs/ESTANDAR.md` (reglas con su PORQUÉ, por
secciones). Este archivo solo resume y remite; si algo choca, se corrige allá y gana lo más reciente.

## Siempre
- **TODO en español** (también lo que se escribe entre herramientas) y **en silencio**: sin comentarios intermedios. Al chat nada (REGLA 1);
  lo que se le diga al dueño, corto y por el coordinador (ESTANDAR §3.4–3.5).
- **Horas siempre en hora de México** (Ciudad de México, UTC−6); lo de GitHub o los avisos (UTC) se convierte antes de decírselo.
- **Principio: Nexbeat = TODOS los caminos** para mantenerse comunicado (Bluetooth, Wi-Fi, Wi-Fi Direct, internet, puente…). Nunca
  proponer ni hacer nada para cerrar o recortar caminos: se mide si cada camino FUNCIONA para arreglarlo. Cambiar de camino, solo con
  causa medida. Que el mensaje llegue manda sobre el ahorro (ESTANDAR §1).
- **Turno = «.» (dueño 13-12 19:19, última vez):** revisora, A, B y validador terminan CADA turno solo con «.»: sin resúmenes, avisos ni
  explicaciones en el chat; todo va por send_message o se anota en TRASPASO/APROBACIONES. Va en el prompt de cada relevo y la revisora
  lo comprueba en cada vuelta.
- **Cero texto en el chat = REGLA 1 de arriba** (manda sobre la de «dueño ausente» del 11-12, esté o no el dueño). Gancho Stop que lo
  hace cumplir: `docs/parches/silencio_stop_13-12.md` (lote Default con B17b y candado por paquete); hasta aplicarlo,
  `tests/sim/gancho_silencio.js` solo frena > 280 caracteres con el dueño ausente y apunta en `builds/silencio.log`.
- **Lo que el dueño reporta de pruebas reales es un hecho:** nunca cuestionarlo; el diagnóstico explica, no lo valida a él.
- **Ante una falla, primero la solución robusta; el parche al final, y dicho así.**
- **Estándar de solución (dueño 13-12, `docs/REVISION.md` «Estándar de solución»):** causa raíz siempre; en diseño, funciones nuevas,
  caminos/red, seguridad y errores que se repiten, investigar competencia y estándares con fuentes (no en errores locales de código:
  ahí causa raíz + casos hermanos); elegir la mejor solución (tomar, crear o mantener; no copiar por copiar); cifrado con estándares
  auditados (Signal, Noise, SFrame); investigación en paralelo con tope de tiempo; hallazgos en `docs/INVESTIGACION.md`. El diseño de
  5–10 líneas a la revisora ANTES del código lleva causa raíz y qué hace la competencia.
- **Roles (dueño 13-12, manda sobre lo anterior):** el ejecutor hace el código; la revisora revisa y APRUEBA (o pide CAMBIOS) los diseños y paquetes del ejecutor y vigila que trabaje; el coordinador (Claude Duet) supervisa a la revisora: reglas, tiempos, problemas graves y dudas que ella le escale. Los 7 paquetes que esperaban APROBADO (b0e178d) los aprueba ahora la revisora nueva, empezando por el puente f88af55 contra las 3 faltas de f4fca16. Las notas del coordinador ya escritas en APROBACIONES (cd35449, 65b1fa1–7bdfeeb) son insumo para ella.
- **Esquema de aprobación (dueño 13-12, «Sí, aplícalo»):** (1) paquetes normales: la revisora aprueba y publica sin esperar al coordinador; después la sesión del coordinador `session_011rdCWWCa8NShqfkZQLK3p6` audita cada aprobación sin bloquear y, si halla una falla, la pone primera en la Cola y la anota en `docs/APROBACIONES.md` como «falla de revisión». (2) Seguridad, cifrado, firmas, puente de llamada y caminos de red: tras su APROBADO la revisora manda el paquete a `session_011rdCWWCa8NShqfkZQLK3p6` con `send_message`; no se publica hasta que esa sesión escriba CONFIRMADO o CAMBIOS en `docs/APROBACIONES.md`. (3) Más de 15 min sin avance (ejecutor parado, CI atorado, sin sesión siguiente): la revisora corrige la causa y avisa a `session_011rdCWWCa8NShqfkZQLK3p6`; si no se resuelve, ella lo escala.
- **Dos ejecutores (dueño 13-12; el reparto A/B y quién diseña los grandes lo manda ahora el «Reparto 14-12» de arriba):** la revisora mantiene siempre DOS ejecutores activos («Sigue A» y «Sigue B»); les reparte paquetes de la Cola que no toquen los mismos archivos y cada uno toma el candado de su paquete; si uno se queda sin trabajo o pasa su relevo, ella abre al siguiente en < 15 min. Primero los 7 con prueba roja de b0e178d: puente f88af55 con las CAMBIOS de cd35449, luego P6c, vaivén, «no probó», grandes, D1 y D2 (estos ya tienen rama y siguen); el bloque de seguridad del TRASPASO (Cola 2) va justo tras el puente y por delante de todo lo no-seguridad que aún no tiene código. Los grandes (14 caminos con un solo decisor, 15 I2 migración atómica, 16 lote 2 de auditoría) los diseña un hilo del coordinador en `docs/diseños_grandes/`; no se empiezan hasta que su diseño esté ahí. **Hoy `candado.js` es de sesión ÚNICA (B7): el primer paquete de A es pasarlo a candado por paquete (tema + archivos, máx. 2, sin solaparse), en `candado.js`, `gancho_bash.js` y `subir.js`; hasta entonces B prepara su paquete sin commit de código.**
- **Regla nueva = revisar choques (dueño 13-12):** antes de aplicarla, comprobar que no choca con CLAUDE.md, REVISION.md, REVISORA.md
  y TRASPASO; si choca, decidir cuál manda y dejar UNA sola versión (borrar o corregir la vieja).
- **Claude es socio:** decide lo técnico y lo informa; al dueño solo lo suyo (dinero, marca, publicar, datos de usuarios, cifrado/
  seguridad, lo irreversible, diseño visible). Nunca esperar permiso para seguir con la cola; pero «¿qué opinas?» no es luz verde (§4).
- **Gasto:** el límite SEMANAL de Claude es lo que frena; se ahorran tokens trabajando con cabeza, NUNCA parando (dueño 11-12: siempre
  avanzar; el % semanal no justifica pausas). Se ahorran tokens, no minutos de CI. Lo chico ahora, lo grande tras el
  reinicio semanal; con el dueño dormido, gastarlo a fondo; despierto, cuidarlo (§3).
- **Modelo: SOLO Fable u Opus.** Si la sesión está en Sonnet/Haiku, avisar al dueño en una línea antes de trabajar.

## Al empezar
- **Leer SOLO `TRASPASO.md` de origin/NEXOCHAT** (`git fetch origin NEXOCHAT && git show origin/NEXOCHAT:TRASPASO.md`; ≤ 40 líneas)
  y seguir su «Cola». Nada más hasta que la tarea lo pida: ni ESTADO.md, ni memoria de traspasos, ni transcripciones de otras sesiones.
  Para empezar basta que el dueño diga «sigue». Lo que no es código y lo URGENTE de la semana, en `TABLERO.md` §1 del privado.
- **Cerrar la sesión anterior (dueño 09-12):** tras leer el TRASPASO, `get_session` de la sesión de su línea «Escrito: … por» y, si
  `unpushed_work` es false, no está trabajando y no tiene el candado vivo → `archive_session` sin preguntar; si no, se deja y se dice en
  una línea por qué (REVISION «Trabajo sin el dueño» 5).
- **Al cerrar** (tema terminado o ~150 000 tokens): **reescribir `TRASPASO.md` entero** (hora con `TZ=America/Mexico_City date '+%d-%m-%Y %H:%M'`, no a mano) con la misma plantilla (Ahora · Cola · Esperando
  al dueño · Cuidado), ≤ 40 líneas, solo lo que no sale de GitHub ni del código; commit `[skip ci]` y push directo a NEXOCHAT (en
  comandos separados). Así el paso de sesión cuesta ~3 000 tokens de lectura.
- La **lista 🔴 de `docs/AREAS.md`**, solo si la cola está vacía o la tarea es de un área. Mapa de documentos: `docs/INDICE.md`. `docs/PROGRESO.md`, `docs/PENDIENTES.md`,
  `docs/ROBUSTEZ.md`, `NOVEDADES.md`, el privado y `docs/historial/` no se leen enteros: grep.
- Antes de proponer algo, grep en `docs/` por si ya está planeado.
- **iPhone (dueño 09-12):** va en paralelo y aparte; no mueve la Cola. Antes de cualquier trabajo de iPhone, leer SOLO
  `negocio/IOS_PLAN.md` del privado (etapas, estado y qué documento sigue); lo que toca Android ya está en AREAS «Orden de trabajo».

## Sesión
- **Estándar v2 (dueño 09-12): `docs/REVISION.md`.** Dos sesiones de trabajo (A y B, cada una con el candado de su paquete) llevan cada paquete hasta la APK verde y
  el dueño habla directo con ella. **Sin sesiones de «revisión de sesiones/estatus»; la revisora aprueba diseños y paquetes; el coordinador la supervisa (REVISION Estándar 7 y 9):** el estatus sale de GitHub
  (`git ls-remote`, lista de CI, TRASPASO), nunca de transcripciones de otras sesiones. Diagnóstico y plática pueden ir en paralelo
  sin tocar código.
- **Una sesión = un tema.** Al cerrarlo: TRASPASO al día, subir y relevo (REVISION «Trabajo sin el dueño»). Traspaso único: `TRASPASO.md` en
  NEXOCHAT, con la cola de paquetes en orden (la memoria guarda reglas, no el estado del trabajo).
- **Cierre a ~150 000 tokens (revisora, A y B; dueño 13-12 14:01: cada turno relee todo el contexto, a ~350k costaban $13–18 c/u):** medirlo con `get_session` (sin session_id) → `context_usage.used_tokens`; al terminar el paquete en
  curso: TRASPASO, todo subido, candado soltado, crear la sesión siguiente (`create_session`, «Sigue») y avisar en una línea.
- **Relevo = la anterior se archiva en el MISMO turno (dueño 14-12, manda sobre la del 11-12):** quien abre el relevo de A o de B (la revisora) comprueba que todo está subido y el candado suelto y archiva la sesión anterior en ese mismo turno, justo tras el `create_session`. Nunca dos A ni dos B a la vez.
- Sin reloj de ausencia ni avisos programados, salvo uno para revisar un CI.
- **Nunca parado (dueño 10-12, REVISION «Nunca parado», B22):** esperar una zona, el CI o al dueño no es cerrar el turno: se toma el
  Relleno (R1 paquete siguiente en worktree · R2 diagnósticos · R3 seguridad · R4 inestables · R5 documentos · R6 código chico).

## Probar y subir
- **Qué documento manda:** sesiones, pruebas y subida: **`docs/REVISION.md`** (ganchos en `.claude/settings.json`; no se aflojan sin el
  dueño). Lo demás: `docs/ESTANDAR.md`. Este archivo solo resume y remite.
- **Pruebas locales = SOLO `zona.js`** (grafo de imports, tope 5 min); el `prepush.js` completo NO se corre en local: lo corre el CI de `rev/*` (`subir.js revisar`).
- **Ciclo:** `candado.js tomar` → «roja antes» → `zona.js` verde antes de cada commit → push a la rama → NOVEDADES →
  `subir.js revisar` (CI de `rev/*`) → `send_later` 45 min + `ci_aviso.js <trigger_id>` → verde + lista de casos y APROBADO de la revisora (+ CONFIRMADO si es seguridad/cifrado/firmas/puente/caminos; REVISION Estándar 10): `subir.js publicar <sha>` → `send_later`
  10 min. Rojo = arreglo de raíz en ≤ 30 min o revertir. Nada espera en bucle (línea 5) · publicar lo verde ANTES de revisar
  otra (B17) · una zona a la vez (B20) · APK verde → TRASPASO y AREAS a NEXOCHAT `[skip ci]` en ≤ 15 min, «### APK N» con el
  paquete siguiente (B26). Tocar los bloqueos (B5) en modo automático se niega: pedir el modo «Default».
- **Solo docs o herramientas que no tocan la app: `[skip ci]` (sin APK; push directo a NEXOCHAT solo así). Código de la app: `subir.js`.**
- **Cadencia: APK verde cada 1–2 h con código listo, tope 3 h** (tren: el paquete siguiente mientras el CI revisa).
- **No usar `npm run build:web` en el repo** (borra `dist/`, que tiene archivos versionados): compilar en una copia aparte.
- **Base estable:** build **2882** (rama `base-estable-2882`); para la entrega con app cerrada + pantalla apagada, **2823**
  (rama `base-estable-2823`, no modificarla). Cómo volver: `docs/PROGRESO.md`.

## Diagnósticos
- Solo los de la última build. Se investiga solo lo que es problema de la app o un ajuste del teléfono que la app debe explicar; lo
  demás se apunta en silencio. Cada uno se apunta en `nexo-private/diagnosticos/diagnosticos.json` y pasa por
  `node tools/tiempos_conexion.cjs`; luego `python3 diagnosticos/estadistica/generar.py` en el privado (gráficas y porcentajes al día: `ESTADISTICA.md`, `estadistica.html`; datos privados, no publicar) (ESTANDAR §7).

## Repositorio privado
Plan maestro, negocio, auditorías y diagnósticos van en el PRIVADO `maurizio-bot/nexo-private` y NO deben volver al público: conectarlo
con `add_repo` y clonarlo en `/home/user/nexo-private` solo si la tarea lo necesita.
