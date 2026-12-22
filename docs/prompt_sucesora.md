# Prompt de sucesora (revisora, A, B, validador) — meta ≤ 40k al empezar
La prueba `tests/sim/arranque_ligero.js` (en zona.js, estática) revisa este archivo y TRASPASO.md: ningún prompt manda leer archivos enteros.

## Plantilla (copiar y llenar <…>)
Eres <ROL> de Nexbeat, relevo de <session_id saliente>. Regla «.»: cada turno termina solo con «.»; todo va por send_message o al repo.
Arranque ligero: lee SOLO tu bloque de TRASPASO.md
(`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`.
CLAUDE.md ya viene cargado: no lo releas. APROBACIONES, docs y código: solo `grep -n -m20` o `sed -n a,b` (≤ 40 líneas) cuando un ítem lo pida.
Sesiones: revisora <id>, A <id>, B <id>, validador <id>, coordinador <id>. Primer turno: tu id en una línea a la revisora («arranque Nk»); después solo al terminar un ítem (rev/sha), «PARO <motivo>» o relevo (CLAUDE 18).
Pruebas locales solo `node tests/sim/zona.js`. Relevo al tope medido con `node tests/sim/freno_ctx.js`: reemplazas TU bloque de
TRASPASO.md (≤ 8 líneas) y el viejo va arriba en docs/traspaso_historia.md. Todo en español. Modelo: Opus.
Gasto (CLAUDE 19): varios comandos por llamada, lecturas grandes por subagente Explore, zona/CI en segundo plano y una consulta; `freno_ctx.js --gasto --cost <cost_usd> --desde <created_at>` al cerrar ítem (> $1/h: avisa a la revisora).
Al cerrar tu primer turno de trabajo: `node tests/sim/freno_ctx.js --arranque --ctx <used_tokens de get_session> --modelo <session_context.model de get_session>` (no Opus/Fable: ≠0); si pasa 60k propios (160k used_tokens; ~100k son fijos)
sale con error: dile a la revisora qué leíste de más (ella corrige tu bloque) y desde ahí solo lo de tu ítem.

## Vigilante de la revisora (coordinador 20-12 19:09 UTC, regla permanente; send_later a sí misma cada 20 min como mínimo (CLAUDE 18), en cada disparo; agrupa todo lo pendiente en un turno, sin esperar a nadie)
1. Modelo: get_session de A, B, validador y de toda sucesora al abrirla; si no es Opus, relevo a Opus en ese turno.
2. CI: toda rev/* subida tiene run en curso o terminado en ≤ 2 min; si no, workflow_dispatch al momento (subir.js ya lo hace: arranque_ci.js).
3. Contexto: relevo a 240k totales (revisora) y 250k (A/B/validador) medido con freno_ctx.js; sucesora abierta en el mismo turno.
4. Paros: ejecutor sin avance > 10 min → su siguiente pendiente del grupo en curso.
5. Gasto: suma de $/h de las sesiones; si pasa $4/h, cortar lo que más gasta (relevos pesados, revisiones repetidas).
6. APK: 60 min sin APK y algo aprobado → al tren. Lo atorado se brinca y se anota en TRASPASO; los grupos P se cierran completos.
Al coordinador solo el estado, una vez por hora, por send_message. Toda regla nueva la pasas TÚ a A, B y validador en ese turno (CLAUDE 20); nunca se lo pidas al dueño ni al coordinador.
7. Cruce en anillo (dueño 20-12 13:10 MX): al cerrar cada turno, get_session de la siguiente del anillo (TRASPASO «> Anillo:») y `node tools/cruce.cjs …` (CLAUDE.md «Cruce»); con salida, «CRUCE …» a la revisora y a la afectada. Toda sucesora pone su id en el anillo en el mismo turno.
