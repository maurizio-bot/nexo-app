# Freno de contexto que no se puede saltar (encargo coordinador 15-12 12:03, revisora session_011rdCWVLUNQRX3QQquQiQr9)

**Por qué:** la revisora …XfC3 llegó a ~236k (≈136k propios, y siguió) y nada la frenó a 140k. Causa raíz medida (subagente, 12:10 UTC):
1. `subir.js` y `ci_aviso.js` **no medían contexto**: la regla «relevo a 140k/150k propios» solo estaba escrita en CLAUDE.md.
2. El único freno en código (`reglas_v3.js` CTX_DURO 380k, `gancho_stop.js` B10 330k/350k) **no está registrado** en
   `.claude/settings.json` (solo `gancho_silencio.js`) y sus topes son de contexto TOTAL, muy por encima de 140k/150k propios
   (y `docs/REVISION.md:218` dice ~130k/150k: doc y código no coinciden).
3. Si no podía leer la transcripción devolvía `null` y **no frenaba ni avisaba** (catch vacío).

**Qué cambia:**
- `tests/sim/freno_ctx.js` (nuevo, ya en NEXOCHAT): propios = total − 100k (el total sale de la transcripción de la sesión,
  `~/.claude/projects/*/<CLAUDE_CODE_SESSION_ID>.jsonl`, o de `--ctx`/`NEXO_CTX` con el total de get_session). Tope revisora 140k
  (rol por `NEXO_ROL=revisora` o `.claude/rol_revisora`), A/B 150k; aviso 10k antes. **Sin medida = freno**, nunca pasa callado.
  `node tests/sim/freno_ctx.js [--rol revisora] [--ctx N]` sale con 3 si frena.
- `freno_ctx_15-12.patch` (B5: `gancho_silencio.js`, `subir.js`, `guardas.js`, `ci.js`):
  - Stop: pasado el tope (o sin medida) el turno NO cierra (exit 2 con la orden de relevar); 2.ª pasada seguida pasa para no atrapar
    en bucle pero queda en `builds/saltos.log` (B28) y el turno siguiente vuelve a frenar.
  - `subir.js revisar|publicar` se niega pasado el tope o sin medida → quien está pasado no puede seguir subiendo: releva.
  - `freno_ctx.js` entra en los guardados (B5) y su prueba en el CI (tag FRENOCTX).
- Prueba `tests/sim/freno_ctx.test.js`: **ROJA hoy** (Stop a 145k propios de revisora deja cerrar; subir.js no mide) y verde con el
  parche aplicado (comprobado en worktree: FRENOCTX OK, SILENCIO OK, REGLASV3 OK).

**Falta:** aplicar el parche con el visto del dueño en pantalla (modo Default, B5) y apuntarlo en `docs/parches/APROBADOS.json`.
Tras aplicarlo, cada revisora crea `.claude/rol_revisora` (o exporta `NEXO_ROL=revisora`) al arrancar.
