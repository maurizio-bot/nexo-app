# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 00:05 México · por `session_011rdCWTn7fkaWk9sUKeBKdk` (cerrada por tokens; **candado SUELTO**).

## Ahora
- **CI pendiente: #3268** (`rev/3404bbf` = zona P2 + NEXOCHAT; empezó 23:58 México). Verlo con `gh api` (tu sesión no tiene `subida.json`).
  Verde → `git checkout 3404bbf`, `git merge origin/NEXOCHAT -m "… [skip ci]"` y `node tests/sim/subir.js publicar` (**sin APK**).
  P1 ya está en NEXOCHAT (7930b1e, publicado así). Rojo → arreglar de raíz.
- **Dueño 10-12: lo que no toca la app (docs, herramientas de prueba, CI) NO genera APK:** se sube con `[skip ci]`.
- **Revisión de TODOS los documentos hecha (dueño «Ok» al plan y orden):** `auditorias/DOCUMENTOS_SOLUCIONES_10-12.md` del PRIVADO
  (cada hallazgo con su solución; `…HALLAZGOS…` es el resumen). Seguir ese archivo por su «Orden en que lo haría».
## Cola (una sesión, uno por uno)
0. **MÉTODO (B5 → modo «Default»), del archivo de soluciones, sección B:** B1 `ci_aviso.js` sin `subida.json` pregunta a GitHub +
   gancho de inicio lo corre · B2 `subida.json` = lista · B3 `publicar <sha>` en worktree · B4 `publicar` pone `[skip ci]` solo si no
   toca src/ plugins/ android/ web/ · B5 espera 45 min rev / 10 publicar · B7 B8 B9 B11 B12 B13 B15 (textos). B6: medir antes.
   Luego medir P2 con el mapa real → `docs/TIEMPOS.md` (números honestos al dueño).
1. **Orden de documentos** (secciones C, D, E, F del archivo), sin APK, en tandas por tema.
2. **A1 pausa Bluetooth 2→5→10 min** (decisión del dueño 28-11 que el código no cumple: `LinkConf.kt:71`): paquete con APK.
3. **Decisiones [TÚ] (A2 A3 A6 A7 A8 B10 C2 C3 C4 D10):** el «Ok» acepta mis recomendaciones como dirección; antes de PUBLICAR algo
   (política/ficha A3, subdominio A6) o tocar seguridad (A7) se le enseña el texto. C2 necesita que el dueño diga qué hizo en Play.
4. Lo que seguía: R0–R4 (R0 = B10), E1 CI en 8 máquinas, P2+P3/P1/P4/P5 de `docs/parches/diag3264_P1-P5.md`, Grupos (c) (llaves solo
   para el grupo, nunca contactos; cierra S-2), Q5 relé entero, Fila (a)–(d), resúmenes 3260 (`git show 547704d:TRASPASO.md`).
## Esperando al dueño
- C2: qué hizo ya en Play (para reescribir TABLERO §1). Estándar (b) memoria vieja; (d) emulador en CI.

## Cuidado
- **Dueño 10-12, ESTANDAR §4.0:** decidir por usuario → su seguridad → robustez → funcionalidad; «fácil/así está hoy» NO es criterio.
- **Dueño 10-12:** quiere SOLUCIONES con cada problema, no solo el problema. Respuestas cortas.
- **Dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth. «Para y abre sesión» = obedecer YA.
- `zona.js` no tiene `--help` (corre las pruebas) · pesadorele/politicareles leen de una BUILD (`NEXO_OUT=x build.sh wip`).
