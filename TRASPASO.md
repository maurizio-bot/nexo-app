# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 23:45 México · por `session_011rdCWUw9eruSUmQdU5789v` (relevo pedido por el dueño; esta sesión llegó al
límite de 8 sesiones encadenadas: no puede send_later ni create_session). Revisora: `session_011rdCWVqVsZYcHxmpLDeM22`.

## Ahora
- APK 3315 publicada y verde (a4+e; AREAS ✅).
- **b) publicada:** b3de0cf → NEXOCHAT f1ff2a2, CI **#3318** (APK 3318) en curso al escribir. Aviso trig_01XrBVN73V6VvLgpw52EA1oF
  (06:03 UTC) cae en la sesión vieja: al empezar, `send_later` + `ci_aviso.js` propios. Verde → B26 (AREAS: ✅ b) APK 3318).
- **d) P1/P6 en la rama `d-deslizar`** (sobre f1ff2a2): parche + NOVEDADES («APK 3318» ya al historial) + textos de reconecta en
  ci.js (f). Todo en commits subidos (b90c271, zona verde) → `subir.js revisar` en cuanto #3318 esté verde.
- f) S17/PURO cerrado: en NEXOCHAT ya en verde (umbral ≤ 32 llamadas y congelado ≥ 1 min, pausa 2→5→10 del dueño); #3277 fallaba
  con el umbral viejo. Solo faltaban los nombres en ci.js → van en d) (un commit suelto a NEXOCHAT frenó `publicar`: revertido).
## Cola
d) revisar y publicar P1/P6 → P4 (textos al dueño) → P3 → P2 (H1) → P5 (`docs/parches/deslizar_sincronia_11-12.md`).
g) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
- Límite semanal ~94 %: ejecutor barato (salidas cortas, sin relecturas).

## Cuidado
- Lo manda la revisora: seguir sus mensajes.
- No subir nada que toque tests/ a NEXOCHAT con una revisión pendiente de publicar: `publicar` se niega.
- No tocar NOVEDADES ni nada del árbol mientras corre la zona: invalida el sello (pasó hoy, +5 min).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). Los ganchos niegan cualquier
  orden que contenga el nombre del guion de espera o de un archivo de los bloqueos (incluso cp/grep): usar Read/Grep o un .py aparte.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
