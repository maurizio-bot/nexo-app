**Regla de Maurizio, sin excepciones: revisora, A, B, validador y cada relevo terminan TODOS los turnos solo con «.». Nada de texto en el chat (ni avances, ni resúmenes, ni preguntas); solo se escribe si Maurizio pregunta directamente. Entre sesiones: send_message, commits, TRASPASO.md y docs/APROBACIONES.md. Gancho Stop de silencio en `.claude/settings.json`.**

# NEXO / Nexbeat — reglas VIGENTES (lo histórico: `docs/historial/CLAUDE_hasta_14-12.md`, solo con grep si hace falta)
App de mensajería P2P por Bluetooth LE (Capacitor 5 + plugin Kotlin `plugins/nexo-ble`). Sesiones, pruebas y subida: `docs/REVISION.md`;
lo demás: `docs/ESTANDAR.md`. Si algo choca, gana lo más reciente y se deja UNA sola versión (revisar choques antes de aplicar una regla nueva).

## Siempre
- **Todo en español**, en silencio. Horas en hora de México (UTC−6). Modelo: solo Fable u Opus.
- **Nexbeat = TODOS los caminos** (BT, Wi-Fi, Wi-Fi Direct, internet, puente…): nunca cerrar ni recortar caminos; se mide si cada uno
  FUNCIONA para arreglarlo; cambiar de camino solo con causa medida; que el mensaje llegue manda sobre el ahorro.
- **Lo que el dueño reporta de pruebas reales es un hecho.** Ante una falla: causa raíz y solución robusta; el parche al final y dicho así.
- **Estándar de solución:** causa raíz + casos hermanos; en diseño, funciones nuevas, caminos/red, seguridad y errores que se repiten,
  competencia y estándares con fuentes (`docs/INVESTIGACION.md`); cifrado con estándares auditados (Signal, Noise, SFrame). Diseño de
  5–10 líneas (causa raíz + competencia) a la revisora ANTES del código; grandes en `docs/diseños_grandes/`.
- **Claude es socio:** decide lo técnico; al dueño solo lo suyo (dinero, marca, publicar, datos de usuarios, cifrado/seguridad,
  irreversible, diseño visible), por el coordinador. «¿Qué opinas?» no es luz verde. Nunca esperar permiso para seguir con la cola.

## FOCO (dueño 14-12, 44 % del plan semanal sin cerrar nada grande) — manda sobre todo lo de abajo
1. **Solo** cerrar 14 y 15 completos y los chicos 8, 9 y 12. Congelado hasta cerrar 14 y 15: 17, sin clave por NET, cola S, mejoras,
   refactors, herramientas nuevas (lo ya verde + APROBADO se publica). Guarda: `subir.js revisar` niega ramas fuera de `docs/FOCO.txt` (guardas en `claude/huella-sin-tools`, entran sin rev/* verde esperando).
2. **Una sola rama EN CI por ejecutor**; mientras corre, el ejecutor sigue programando el siguiente pendiente del FOCO (nunca ocioso
   esperando CI; regla 13-12 16:38). Nada especulativo ni fuera del FOCO.
   **APK juntadas:** ver FOCO 13 (todo lo verde + APR por APK), cada una con su zona local verde antes de juntarlas. Nada de trenes grandes.
3. **Espera de CI: UN send_later de ≥ 25 min**; ningún turno de sondeo.
4. **Subagentes con el modelo más barato** (`model: haiku`, o sonnet si no basta) para explorar y leer logs.
5. **Validador solo para la seguridad de 14 y 15.**
6. **Una APK cuenta solo si sale en `gh api repos/maurizio-bot/nexo-app/releases`**, con su número real.
7. **Documentos, diagnóstico o MEDICIÓN nunca se publican solos** (dueño 14-12 15:21: «ya nada de diagnóstico, puro conectividad y seguridad»; incluye etapas de solo medición en src/ como 17 E1, que salió sola en la 3438 por error de la revisora: cada APK lleva un cambio de conducta de conectividad o seguridad, y la revisora no publica un rev/* sin él) (ni APK ni CI propia): van juntados con una mejora de la app; docs sueltos,
   `[skip ci]` directo. Guarda: `subir.js publicar` niega la rama que solo toca docs/.md/rutas con «diag» y TODA APK sin línea de la revisora en
   APROBACIONES con «rev/<sha7>» y «conducta: conectividad|seguridad — <qué cambia>» (la medición en src/ no se ve por rutas).
8. Gasto: la revisora lo mide cada hora (cost_usd de get_session) y lo anota en TRASPASO.
0. **SEGURIDAD ÚTIL (dueño 15-12 06:35 MX):** seguridad hasta su límite factible SIN trabar la funcionalidad ni lo fácil de agregarse
   unos a otros (si cuesta, el usuario se va a otra app). Lo que es responsabilidad del usuario: aviso visible y él decide; no lo
   bloqueamos nosotros (ej. D1: clave por internet «sin verificar» con aviso, los pendientes salen).
9. **PAREJAS (dueño 15-12 07:44):** al terminar lo en curso, A toma el S y B el F de cada pareja de `PENDIENTES_15-12.md` (privado,
   sección PAREJAS, 18; sin archivos ni lógica cruzados), en orden P1→P18, en paralelo. Cada APK lleva lo aprobado de ambos en ese
   momento, sin esperar al otro (meta < 1 h).
10. **CONDUCTA EN CASOS LÍMITE (dueño 15-12 13:04, caso 3490):** antes de APR, la línea «conducta:» de cada ítem describe qué hace en
   los casos límite reales que le apliquen (app cerrada o muerta, cola acumulada, sin red, relé saturado o con límite, BT apagado, dos
   caminos a la vez) y cada caso aplicable tiene su prueba roja en zona. Sin eso no hay APR. El coordinador las revisa cada hora.
11. **PAREJA POR APK Y CERO ROJOS (dueño 15-12 13:13 por coordinador, sin excepciones):** (a) y (b) reemplazados por FOCO 13. (c) Ningún rev/* sube
   sin zona local verde de TODAS las pruebas que toca el cambio más las inestables conocidas (PRESENCIA, LANHECHOS, UI4); un rojo en CI
   cuenta como falla de la revisora. (d) Nadie para (avisos según 18); la revisora se programa send_later y despierta a
   quien lleve > 10 min sin línea. (e) Menos gasto: arranque ligero, lecturas con subagentes sonnet ≤ 25 líneas, sin releer lo aprobado,
   relevo solo al tope (240k totales revisora, 250k A/B).
12. **PRESUPUESTO (dueño 15-12 13:31 por coordinador):** plan semanal en ~75 %, renueva dom 20-12 02:00 MX: ~0,22 %/h de media
   (hoy 1–2 %/h: bajar 4–8×). (a) Pendientes S y F en orden estricto de gravedad: lo más grave hecho primero. (b) Relevos de A y B
   arrancan en sonnet; revisora y validador en opus; el validador solo trabaja con «PIDE CONF». (c) Revisar solo el diff y sus pruebas;
   nada de archivos completos ni re-revisar lo aprobado; subagentes solo si ahorran contexto (≤ 25 líneas). (d) CI solo con zona verde;
   cero reintentos a ciegas. (e) send_later ≥ 15 min; mensajes entre sesiones de una línea. (f) Cada línea de estado lleva el ctx; el
   coordinador mide el gasto cada hora.
13. **LOTES Y PRESUPUESTO (dueño 15-12 16:27 MX por coordinador; plan 80 %, renueva dom 20-12 02:00 MX: ~0,19 %/h):** terminar TODOS
   los pendientes sin perder robustez. (a) Lotes por área: pendientes que tocan los mismos archivos van en UN cambio, UNA revisión y UN
   CI; lista de lotes por gravedad en TRASPASO. (b) Cada APK lleva TODO lo verde + APR (mín. 1 S y 1 F si existen), cada ~60–90 min; no
   se espera pareja. (c) Prohibido sleep/poll en bash dentro del turno: zona en segundo plano + send_later ≥ 15 min y fin con «.».
   (d) CONF por lote y solo seguridad, cripto y caminos (UI pura sin caminos no pide); un PIDE CONF por APK. (e) Revisar solo el diff
   nuevo. (f) Relevos A/B en sonnet, arranque con TRASPASO «Ahora» + su lote. (g) Aviso de APK publicada al coordinador: número, ítems,
   F hechos/31, S hechos/26, ctx. (h) Si no alcanza: lotes restantes × costo medio al coordinador; el dueño corta por gravedad. Nada de
   bajar pruebas ni robustez.
14. **INTEGRACIÓN Y DISEÑO PRIMERO (dueño 16-12 01:55 UTC por coordinador):** terminar L1–L9 sin rojos ni retrabajo. (a) Todo lote
   pasa zona sobre el árbol YA COMBINADO con lo demás en vuelo (rebase sobre la rama de integración, nombre en FOCO.txt); sin esa zona
   no hay APR (rojo cc74907). (b) Lotes con CONF: diseño ≤ 1 página (qué cambia, amenazas, pruebas rojas) al validador ANTES del código;
   la CONF del código es solo del diff contra ese diseño. (c) Sucesoras (revisora, A, B) leen solo TRASPASO «Ahora» y los archivos de
   su lote: meta < 60k al arrancar. (d) Quien pase de 10 min quieto se despierta con su siguiente lote en el mismo turno. (e) APK con
   todo lo verde cada 60–90 min, sin esperar parejas. (f) Si el presupuesto no alcanza: lista de cortes por gravedad al coordinador; no parar.
15. **UN SOLO CIERRE (dueño 16-12 02:07 UTC por coordinador; reemplaza la cadencia de APK de 2, 11, 13 b y 14 e):** cerrar L1–L9
   completos y robustos; UNA APK al final. (a) A (S) y B (F) en paralelo con lotes sin archivos cruzados; al cerrar uno, el siguiente.
   (b) Por lote: diseño corto → CONF si seguridad/cripto/caminos → roja → código → zona sobre el árbol combinado → APR del diff →
   merge a la rama de integración `claude/s15-lote1` → UN CI completo (rev/*) verde antes de que entre el siguiente lote. (c) Sin APK
   intermedias salvo riesgo que solo se vea en el teléfono (lo decide la revisora). (d) Al cerrar L1–L9: revisión final del diff
   completo + CONF final solo de seguridad + CI + una APK. (e) Por lote cerrado, línea al coordinador: lote, F x/31, S y/26, ctx, $/h.
   (f) Si no alcanza el presupuesto: lista de corte por gravedad; no parar.
16. **GASTO DE RELEVOS (dueño 20-12 14:59 MX por coordinador, permanente):** todo dentro de $4/h. (a) Bloque de TRASPASO por rol corto
   (ítem, rama/sha, siguiente paso, pendientes del grupo; sin historia). (b) La sucesora lee solo su bloque y lo que va a tocar.
   (c) Al cerrar su primer turno: `node tests/sim/freno_ctx.js --arranque --ctx <used_tokens>`; > 60k propios (160k used_tokens,
   ver 17 b) = error y la revisora corrige ese bloque. (d) Cero relevos antes del tope (240k/250k); anticipado solo por linaje. (e) Una
   sesión por papel: duplicadas se archivan al instante; la saliente, según 17 d. (f) $/h de las sesiones al coordinador cada hora.
17. **APK Y RELEVOS SIN PAROS (dueño 20-12 21:04 UTC por coordinador; medido: 3 APK en 9 h, ~$14/h, paros de 43 y 45 min):**
   (a) El tren de cada hora sale con TODO lo verde + APR y deja fuera lo rojo: `node tests/sim/subir.js tren <sha…>` junta por ítem
   (CI verde de su rev/* + APR; rojo, sin APR o choque → fuera con motivo) y un rojo no frena a los demás. (b) UNA sola medida de
   contexto para todo: `used_tokens` de `get_session` (`freno_ctx.js --ctx <used_tokens>`); relevo SOLO a ≥ 240k (revisora) / ≥ 250k
   (resto); la cifra de la transcripción (gancho) solo pide confirmarla. Una sesión nueva marca ~100k fijos antes de leer nada: el
   arranque se mide en propios (≤ 60k = ≤ 160k used_tokens). (c) Bloques de TRASPASO mínimos (≤ 5 líneas útiles; lo demás, grep).
   (d) Relevo sin paro: la sucesora se abre ANTES de archivar la saliente; la saliente sigue trabajando en su ítem hasta que la
   sucesora manda «arranque Nk», y solo entonces la revisora la archiva (la revisora saliente se archiva tras pasar los ids).
18. **MENOS DESPERTARES (dueño 20-12 15:30 MX por coordinador, permanente; medido ≈$15/h con tope $4: cada línea de estado despertaba
   a la revisora y releía todo su contexto):** (a) A, B y validador escriben a la revisora solo al terminar un ítem (con rev/sha), al
   trabarse («PARO <motivo>») o en el relevo; nada de estado por turno. (b) El cruce en anillo solo manda mensaje cuando encuentra una
   falla. (c) Vigilante de la revisora: a lo mucho cada 20 min (send_later ≥ 20). (d) La revisora agrupa: en un turno asigna, revisa y
   responde todo lo pendiente; no un turno por mensaje.
19. **RECORTE FÉRREO DEL GASTO (dueño 20-12 15:31 MX por coordinador, permanente; costo = pasos × contexto: B35, 20 pasos a ~200k
   = 3,6M tokens = $5,27 en un turno):** (a) Pasos mínimos: varios comandos en UNA llamada Bash; nada de pasos sueltos para mirar
   estado, git status o tails. (b) Lecturas grandes (código, logs de CI, zona) por subagente Explore que devuelve solo el resultado.
   (c) Zona y CI en segundo plano y UNA consulta al terminar; cero sondeos. (d) Freno de gasto: cada sesión, al cerrar ítem o cada
   hora, `node tests/sim/freno_ctx.js --gasto --cost <cost_usd> --desde <created_at>` (de su get_session); > $1/h sale ≠0 y avisa a la
   revisora: se revisa en qué se fue el gasto y se quita el desperdicio (revisiones repetidas, pasos sueltos, relecturas, sondeos,
   retrabajo por rojas evitables) SIN frenar el trabajo: ni pausas ni ítems dejados; el ritmo de ítems y APK se mantiene o sube
   (corrección del dueño 15:41 MX). Total de las 4 sesiones: $4/h. (e) El validador solo despierta con algo que validar.
   (f) La revisora manda cada hora al coordinador el $/h por sesión.
20. **LA REVISORA PASA LAS REGLAS (dueño 20-12 16:00 MX, permanente):** toda regla u orden nueva la pasa la revisora ELLA MISMA a A, B
   y validador en el mismo turno en que la escribe, y vigila que la cumplan. Nunca pide al dueño ni al coordinador que avise a nadie.
## Roles y sesiones
- **Una revisora, una A, una B** (nunca dos); validador `session_011rdCWTQZcZRx52P4Hw5qwB`; coordinador = sesión del dueño que manda órdenes.
- **A = actualizaciones** (chicos/medianos, uno por APK; S-cola de seguridad); **B = grandes** (14 → 17 → 15 → 16: diseño → revisora →
  validador si caminos/seguridad → código en rama propia).
- **Revisora:** revisa con subagente y escribe APROBADO/CAMBIOS en `docs/APROBACIONES.md`; seguridad, cifrado, firmas, puente y caminos
  de red necesitan además CONFIRMADO del validador; textos y UI, solo su APROBADO. Da trabajo al instante a quien no lo tenga, despierta
  a quien lleve > 10 min sin actividad, mira `list_events` (kinds result, ≤ 10) de A y B cada turno y corrige texto en el chat.
- **Despertador (reemplazado por 18):** A, B y validador escriben a la revisora SOLO al terminar un ítem («hecho X rev/<sha> / ctx Nk»),
  al trabarse («PARO <motivo>») o en el relevo («arranque Nk»). Nada de estado por turno.
- **Cruce en anillo (dueño 20-12 13:10 MX, permanente):** revisora → A → B → validador → revisora (ids en la línea «> Anillo:» de
  TRASPASO; cada relevo pone su id ahí en el mismo turno). Al cerrar CADA turno: `get_session` de la siguiente y
  `node tools/cruce.cjs --yo <rol> --status <session_status> --model <model> --ctx <used_tokens> --upd <updated_at> [--pend 0]`
  (revisa > 10 min sin avance con pendiente, modelo ≠ Opus, ctx ≥ 240k/250k sin relevo, rev/* sin run de CI, archivada sin sucesora).
  Sin salida: nada. Con salida: esa línea «CRUCE …» por send_message a la revisora y a la afectada en ese turno; la revisora corrige
  en su siguiente turno; si la falla es de la revisora, el validador la despierta y, si no responde en 10 min, avisa al coordinador.
- **Relevo SOLO a 240k TOTALES (revisora) y 250k TOTALES (A/B)** (= 140k/150k propios con ~100k fijos; 0351a16, coordinador 16-12).
  Medir, nunca estimar: `node tests/sim/freno_ctx.js` (o `--ctx <total>`); el gancho Stop y subir.js frenan ahí. Al tope: TRASPASO al
  día, todo subido, candado suelto; la revisora abre la sucesora con prompt corto (regla «.», pruebas solo zona.js, una A/una B, relevo
  a 250k totales medido con freno_ctx.js, despertador, arranque ligero) y archiva la anterior en el MISMO turno. Revisora a 240k
  totales: abre su sucesora, le pasa los ids y se archiva. Antes del tope nadie se releva (`tests/sim/frenotope.js` lo vigila).
- **Arranque ligero (meta ≤ 40k al empezar; coordinador 20-12):** CLAUDE.md ya viene cargado; leer SOLO el bloque de tu rol
  (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`; APROBACIONES y docs solo por grep
  cuando un ítem lo pida. TRASPASO = un bloque por rol (≤ 8 líneas, ≤ 40 en total): cada relevo REEMPLAZA el suyo y lo viejo va a
  `docs/traspaso_historia.md`. Prompt de sucesora: `docs/prompt_sucesora.md`. Guarda: `tests/sim/arranque_ligero.js` (zona).
  La revisora comprueba que el relevo esté completo y archiva la saliente en el mismo turno; si no puede, la pasa al coordinador.
- **Presupuesto de contexto de A y B: ≤ 50k propios por hora (≥ 3 h hasta el relevo a 250k totales).** Medido 14-12 (3 sesiones): crecían
  80–190k/h; 35–38 % era leer código/logs a trozos grandes y releerlos, 13–22 % ediciones con heredoc, 8–22 % mensajes entre sesiones
  (~1,7k cada uno aunque digan una línea), 4–8 % git diff/show completos. Por eso, sin excepción:
  1. **Explorar, diagnosticar y leer logs/CI con un subagente** de encargo acotado que devuelve ≤ 30 líneas (archivo:línea y
     conclusión); en el hilo propio solo lo que vas a editar. Lo que ya leíste no se relee: anótalo.
  2. **Leer:** primero `grep -n -m20`, luego `sed -n a,b` de ≤ 40 líneas con `cut -c1-160`; nunca un archivo entero, nunca
     `git show` de un documento entero; varias lecturas en UN comando.
  3. **CI rojo:** `bash tools/ci_fallos.sh <run_id>` (≤ 30 líneas), nunca el log entero ni `gh api …/logs`. zona.js/subir.js con `| tail -5`.
  4. **git:** `--stat` o `-U1 | head -40` por archivo. **Editar con Edit** (old/new mínimos), no heredocs que repiten el archivo.
  5. **Mensajes:** la revisora escribe a A/B solo cuando hay acción para ellos (lo demás va a APROBACIONES y se lee con
     `git log -3 --format=%s origin/NEXOCHAT -- docs/APROBACIONES.md`); A/B mandan su línea de estado de ≤ 200 caracteres.
     get_session ≤ 1 por hora; list_sessions/list_events solo la revisora, con `kinds` y ≤ 10.
  Docs grandes (PROGRESO, PENDIENTES, ROBUSTEZ, NOVEDADES, historial, privado): solo grep. Antes de proponer algo, grep en `docs/`.
- **Gasto:** máx. 11 % del límite semanal por día; se ahorran tokens, no minutos de CI; nunca parar por ahorrar.

## Probar y subir
- **Pruebas locales SOLO `cd /home/user/nexo-app && node tests/sim/zona.js`** (prepush.js, ci.js, fenix.js y pruebas sueltas salen con
  error fuera del CI: `tests/sim/solo_ci.js`). El CI de `rev/*` (`node tests/sim/subir.js revisar`) corre todo; NEXOCHAT solo publica.
- **zona.js corre SIEMPRE las pruebas estáticas baratas** (tamano.js, guardas, lint) además de las elegidas por área (coordinador 15-12
  19:19, rojo #3507 NetBg.kt 1001 líneas que zona no vio). Hasta que entre (A14, chico con roja primero): correr `node tests/sim/tamano.js` a mano antes de subir.
- **Ciclo:** roja antes → zona verde → commit (y push aparte) → NOVEDADES → candado → `subir.js revisar` → soltar candado →
  `send_later` para el aviso del CI (quien no pueda, se lo pide a la revisora) → al instante el siguiente pendiente. Verde + APROBADO
  (+ CONFIRMADO si toca) → candado → `subir.js publicar <sha>` → soltar → hora en APROBACIONES; APK verde → TRASPASO y AREAS en ≤ 15 min.
- **Candado B7 (`candado.js`, máx. 3 patrones por paquete, dueño 20-12): se toma SOLO para `subir.js revisar`/`publicar` y se suelta al instante;**
  zona y código en worktree propio sin candado (paro de CI del 14-12 07:19–07:46).
- **Sin trenes grandes:** cada verde + APROBADO se publica en ese momento (todo lo listo, ver FOCO 13); cada ~60–90 min entre APK (si pasa, la revisora anota causa y arreglo).
- **CI rojo:** causa raíz en ese mismo turno y prueba roja primero, sin parches; se relanza solo tras su causa raíz.
- **Tras un rojo, solo del rojo en adelante (dueño 14-12 16:22):** la revisora re-revisa solo el diff desde su CAMBIOS y que cada punto
  quedó hecho; el validador igual. El arreglo va en commit NUEVO encima de la rev roja (sin amend ni rebase; NEXOCHAT con merge) para que
  `reuso_ci.js` reuse las partes verdes (CI sin fail-fast): solo corren la parte roja y las que toca el arreglo.
- **Nada espera en bucle** (ni espera.js, ni sleep, ni sondeo).
- Solo docs/herramientas que no tocan la app: `[skip ci]` y push directo a NEXOCHAT (también en el mensaje de un MERGE).
- No usar `npm run build:web` en el repo (borra `dist/`). Tocar los bloqueos (B5) en modo auto se niega: pedir modo «Default».
- Base estable: build 2882 (`base-estable-2882`); app cerrada + pantalla apagada: 2823 (`base-estable-2823`, no tocar).

## Diagnósticos
- Solo los de la última build y lo que es problema de la app. Se apuntan en `nexo-private/diagnosticos/diagnosticos.json`, pasan por
  `node tools/tiempos_conexion.cjs` y `python3 diagnosticos/estadistica/generar.py` en el privado (datos privados, no publicar).

## Repositorio privado
Plan maestro, negocio, seguridad, auditorías y diagnósticos van en `maurizio-bot/nexo-private` (nunca al público): `add_repo` y clonar
en `/home/user/nexo-private` solo si la tarea lo necesita. iPhone: leer solo `negocio/IOS_PLAN.md` del privado; no mueve la Cola.
