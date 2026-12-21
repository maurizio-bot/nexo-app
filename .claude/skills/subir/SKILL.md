---
name: subir
description: Usar al probar con zona.js, hacer commit, subir una rama rev/* con subir.js, tomar el candado, esperar el CI, arreglar un CI rojo, juntar el tren de APK o publicar un verde aprobado.
---

> **Vigente desde 21-12 05:25 UTC (dueño): la zona completa NO se corre en local.** En local solo la prueba de la tarea (`node tests/sim/<prueba>.js`: roja antes, verde después); `subir.js revisar` manda directo al CI, que es la única revisión completa. Sin candado, sin APROBADO de revisora, sin trenes: una tarea = un rev/*. Donde el texto de abajo diga otra cosa, manda esta nota y `docs/PROMPT_EJECUTOR.md`.

# Probar y subir (movido de CLAUDE.md, 20-12)
- **Pruebas locales SOLO `cd /home/user/nexo-app && node tests/sim/zona.js`** (prepush.js, ci.js, fenix.js y pruebas sueltas salen con
  error fuera del CI: `tests/sim/solo_ci.js`). El CI de `rev/*` (`node tests/sim/subir.js revisar`) corre todo; NEXOCHAT solo publica.
  Zona tarda > 10 min: va en SEGUNDO PLANO (el primer plano corta a 10) y el aviso de fin de esa tarea ES el despertar: para zona NO se
  programa send_later; ni bucles ni sleep ni sondeo. `send_later` (≥ 15 min) es solo para el CI.
- **zona.js corre SIEMPRE las pruebas estáticas baratas** (tamano.js, guardas, lint) además de las elegidas por área (coordinador 15-12
  19:19, rojo #3507 NetBg.kt 1001 líneas que zona no vio). Hasta que entre (A14, chico con roja primero): correr `node tests/sim/tamano.js` a mano antes de subir.
- **Ciclo:** roja antes → zona verde (segundo plano; su aviso de fin despierta) → commit (y push aparte) → NOVEDADES → candado →
  `subir.js revisar` → soltar candado → `send_later` (≥ 15 min) para el aviso del CI (quien no pueda, se lo pide a la revisora) → al
  instante el siguiente pendiente. Verde + APROBADO (+ CONFIRMADO si toca) → candado → `subir.js publicar <sha>` → soltar → hora en
  APROBACIONES; APK verde → TRASPASO y AREAS en ≤ 15 min.
- **Línea de APR de código (revisora, desde 20-12 23:45 UTC; candado `tests/sim/aprobaciones.js`, el gancho de push la niega sin ellas):**
  `- DD-MM HH:MM UTC · Revisora <id> · **<ítem> <sha7> (<rama>) · APROBADO.** roja <sha7> · zona <sha7> verde · conducta: <conectividad|seguridad> — <qué cambia>`
  (roja = commit de la prueba roja ANTES del arreglo; zona = sha cuya zona combinada salió verde). Diseño, CAMBIOS y CONF no la llevan.
- **Candado B7 (`candado.js`, máx. 3 patrones por paquete, dueño 20-12): se toma SOLO para `subir.js revisar`/`publicar` y se suelta al instante;**
  zona y código en worktree propio sin candado (paro de CI del 14-12 07:19–07:46).
- **Sin trenes grandes:** cada verde + APROBADO se publica en ese momento (todo lo listo, ver FOCO 13); cada ~60–90 min entre APK (si pasa, la revisora anota causa y arreglo).
- **Hora fija (FOCO 22):** rev/* propio por ítem al tener APR(+CONF); a los :40 `subir.js tren <sha…>` con lo verde + APR → zona combinada (rojo: bisección por ítem, fuera solo ese) → CI → publicar a la hora en punto; nada nuevo verde a los :40 → aviso al coordinador y reasignar.
- **Tren de cada hora (FOCO 17 a, dueño 20-12 21:04 UTC; medido: 3 APK en 9 h, ~$14/h, paros de 43 y 45 min):** sale con TODO lo verde +
  APR y deja fuera lo rojo: `node tests/sim/subir.js tren <sha…>` junta por ítem (CI verde de su rev/* + APR; rojo, sin APR o choque →
  fuera con motivo) y un rojo no frena a los demás.
- **CI rojo:** causa raíz en ese mismo turno y prueba roja primero, sin parches; se relanza solo tras su causa raíz.
- **Tras un rojo, solo del rojo en adelante (dueño 14-12 16:22):** la revisora re-revisa solo el diff desde su CAMBIOS y que cada punto
  quedó hecho; el validador igual. El arreglo va en commit NUEVO encima de la rev roja (sin amend ni rebase; NEXOCHAT con merge) para que
  `reuso_ci.js` reuse las partes verdes (CI sin fail-fast): solo corren la parte roja y las que toca el arreglo.
- **Nada espera en bucle** (ni espera.js, ni sleep, ni sondeo).
- Solo docs/herramientas que no tocan la app: `[skip ci]` y push directo a NEXOCHAT (también en el mensaje de un MERGE).
- No usar `npm run build:web` en el repo (borra `dist/`). Tocar los bloqueos (B5) en modo auto se niega: pedir modo «Default».
- Base estable: build 2882 (`base-estable-2882`); app cerrada + pantalla apagada: 2823 (`base-estable-2823`, no tocar).
- Gasto (FOCO 19 c–d): zona y CI en segundo plano y UNA consulta al terminar; freno de gasto cada sesión al cerrar ítem o cada hora:
  `node tests/sim/freno_ctx.js --gasto --cost <cost_usd> --desde <created_at>` (de su get_session); > $1/h sale ≠0 y avisa a la revisora.
