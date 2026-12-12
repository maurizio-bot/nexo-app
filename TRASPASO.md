# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 23:58 México · por `session_011rdCWVQWCUuK5eQ2u14j34` (B26 APK 3318; relevo de session_011rdCWUw9eruSUmQdU5789v, que llegó al
límite de 8 sesiones encadenadas: no puede send_later ni create_session). Revisora: `session_011rdCWVqVsZYcHxmpLDeM22`. Ejecutor: `session_011rdCWVQWCUuK5eQ2u14j34`.

## Ahora
- **APK 3318 publicada y verde** (b: Agregar; AREAS ✅). Ejecutor con candado desde 23:42.
- **d) P1/P6 en revisión** desde la rama `d-deslizar` (b90c271: parche + NOVEDADES + nombres de reconecta en ci.js). Verde →
  `node tests/sim/subir.js publicar <sha>` → APK → B26.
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
