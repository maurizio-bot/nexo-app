---
name: relevo
description: Usar al abrir una sesión nueva, al medir contexto (freno_ctx), al llegar al tope 240k/250k y relevar, o al preparar la sucesora (arranque ligero, bloques de TRASPASO, presupuesto de lectura).
---
# Relevo, arranque ligero y presupuesto de contexto (movido de CLAUDE.md, 20-12)

## Relevo
- **Relevo SOLO a 240k TOTALES (revisora) y 250k TOTALES (A/B)** (= 140k/150k propios con ~100k fijos; 0351a16, coordinador 16-12).
  Medir, nunca estimar: `node tests/sim/freno_ctx.js` (o `--ctx <total>`); el gancho Stop y subir.js frenan ahí. Al tope: TRASPASO al
  día, todo subido, candado suelto; la revisora abre la sucesora con prompt corto (regla «.», pruebas solo zona.js, una A/una B, relevo
  a 250k totales medido con freno_ctx.js, despertador, arranque ligero) y archiva la anterior en el MISMO turno. Revisora a 240k
  totales: abre su sucesora, le pasa los ids y se archiva. Antes del tope nadie se releva (`tests/sim/frenotope.js` lo vigila).
- **Gasto de relevos (FOCO 16, dueño 20-12 14:59 MX, permanente; todo dentro de $4/h):** (a) bloque de TRASPASO por rol corto (ítem,
  rama/sha, siguiente paso, pendientes del grupo; sin historia). (b) La sucesora lee solo su bloque y lo que va a tocar. (c) Al cerrar su
  primer turno: `node tests/sim/freno_ctx.js --arranque --ctx <used_tokens> --modelo <session_context.model>` (otro que Opus/Fable o sin --modelo: ≠0, relevo a Opus); > 60k propios (160k used_tokens) = error y la revisora
  corrige ese bloque; y en cada línea de estado/hora `node tests/sim/freno_ctx.js --hora --ctx <used_tokens> --desde <created_at>` (> 60k + 50k/h
  propios: sale 6, se avisa a la revisora). (d) Cero relevos antes del tope (240k/250k); anticipado solo por linaje. (e) Una sesión por papel: duplicadas se
  archivan al instante; la saliente, según «Relevos sin paros». (f) $/h de las sesiones al coordinador cada hora.
- **Relevos sin paros (FOCO 17 b–d, dueño 20-12 21:04 UTC):** (b) UNA sola medida de contexto: `used_tokens` de `get_session`
  (`freno_ctx.js --ctx <used_tokens>`); relevo SOLO a ≥ 240k (revisora) / ≥ 250k (resto); la cifra de la transcripción (gancho) solo
  pide confirmarla. Una sesión nueva marca ~100k fijos antes de leer nada: el arranque se mide en propios (≤ 60k = ≤ 160k used_tokens).
  (c) Bloques de TRASPASO mínimos (≤ 5 líneas útiles; lo demás, grep). (d) Relevo sin paro: la sucesora se abre ANTES de archivar la
  saliente; la saliente sigue trabajando en su ítem hasta que la sucesora manda «arranque Nk», y solo entonces la revisora la archiva
  (la revisora saliente se archiva tras pasar los ids).
- **Candado de archivo (coordinador 21-12 01:36):** antes de cada `archive_session`, `get_session` de esa sesión y
  `node tests/sim/archivar.js --unpushed <external_metadata.unpushed_work> --sesion <id>`; si niega (true o sin dato), esa sesión sube sus ramas primero.
- Toda sesión y todo relevo en Opus o Fable (Siempre; FOCO 12 b y 13 f, 20-12: una sola versión); arranque con TRASPASO «Ahora» + su lote, meta < 60k al
  arrancar (FOCO 14 c); relevo solo al tope (240k totales revisora, 250k A/B; FOCO 11 e).

## Arranque ligero
- **Arranque ligero (meta ≤ 40k al empezar; coordinador 20-12):** CLAUDE.md ya viene cargado; leer SOLO el bloque de tu rol
  (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`; APROBACIONES y docs solo por grep
  cuando un ítem lo pida. TRASPASO = un bloque por rol (≤ 8 líneas, ≤ 40 en total): cada relevo REEMPLAZA el suyo y lo viejo va a
  `docs/traspaso_historia.md`. Prompt de sucesora: `docs/prompt_sucesora.md`. Guarda: `tests/sim/arranque_ligero.js` (zona).
  La revisora comprueba que el relevo esté completo y archiva la saliente en el mismo turno; si no puede, la pasa al coordinador.

## Presupuesto de contexto de A y B: ≤ 50k propios por hora (≥ 3 h hasta el relevo a 250k totales)
Medido 14-12 (3 sesiones): crecían 80–190k/h; 35–38 % era leer código/logs a trozos grandes y releerlos, 13–22 % ediciones con heredoc,
8–22 % mensajes entre sesiones (~1,7k cada uno aunque digan una línea), 4–8 % git diff/show completos. Por eso, sin excepción:
1. **Explorar, diagnosticar y leer logs/CI con un subagente** (modelo según FOCO 4 / regla 21) de encargo acotado que devuelve ≤ 30 líneas
   (archivo:línea y conclusión); en el hilo propio solo lo que vas a editar. Lo que ya leíste no se relee: anótalo.
2. **Leer:** primero `grep -n -m20`, luego `sed -n a,b` de ≤ 40 líneas con `cut -c1-160`; nunca un archivo entero, nunca
   `git show` de un documento entero; varias lecturas en UN comando.
3. **CI rojo:** `bash tools/ci_fallos.sh <run_id>` (≤ 30 líneas), nunca el log entero ni `gh api …/logs`. zona.js/subir.js con `| tail -5`.
4. **git:** `--stat` o `-U1 | head -40` por archivo. **Editar con Edit** (old/new mínimos), no heredocs que repiten el archivo.
5. **Mensajes:** la revisora escribe a A/B solo cuando hay acción para ellos (lo demás va a APROBACIONES y se lee con
   `git log -3 --format=%s origin/NEXOCHAT -- docs/APROBACIONES.md`); A/B mandan su línea de estado de ≤ 200 caracteres.
   get_session ≤ 1 por hora; list_sessions/list_events solo la revisora, con `kinds` y ≤ 10.
Docs grandes (PROGRESO, PENDIENTES, ROBUSTEZ, NOVEDADES, historial, privado): solo grep. Antes de proponer algo, grep en `docs/`.
