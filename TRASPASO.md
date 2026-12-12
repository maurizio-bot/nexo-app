# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 18:36 México · por `session_011rdCWWHjBk3LjcVyXQqPej` (cierre por contexto ~190k). Sesión de trabajo de
ahora: `session_011rdCWXKBmuFnDToc8zrS5Z` (modo auto; C9 18:38 revisora). Revisora:
`session_011rdCWThg2Hg5mqb7BE4fH9`.

## Ahora
- **G en el CI de nuevo:** `rev/20d11fa` #3307 (arreglo de `BigFileTest.kt:73` tras el rojo de #3306), fin ~20:00 México. Verde →
  `node tests/sim/subir.js publicar 20d11fa`; rojo → arreglo de raíz o revert. APK 3302 publicada y verde (solo herramientas; ya en AREAS).
- **Tope de zona (funciones calientes, opción 2) + `revisora_c8c9`:** zona sellada verde, pero el commit lo niega B5 en auto →
  quedó como `docs/parches/zona_tope_c8c9_12-12.patch` (`git apply --check` limpio sobre NEXOCHAT). Aplicar en modo «Default».
- Hecho hoy: revert deslizar P1/P6; reglas v3 + candado revisora ya en NEXOCHAT (f796fbd, 34de3b0).
## Cola
a) **G**: en el CI (ver Ahora). Toca .part (se guarda 24 h para reanudar) → aviso de seguridad al dueño.
a1) **CI desde el rojo (dueño 19:53, tras G, antes que a2):** tras un rojo solo se revisa lo que falló + lo que toca el diff (reusar partes verdes del
   rev anterior vía mapa-cobertura-parteN) y fail-fast (cortar y avisar al primer paso rojo). Workflow = B5.
a2) **Ruta «todos malos»** (diag 3302 17:24, c95d lan→net→lan→ble): `elegir()` regla 3 toma lan MALO en vez del Bluetooth «en prueba»;
   arreglo S (zona ruta) en `docs/parches/diag3302_todos_malos_11-12.md`. Tren: mientras G está en el CI.
a3) **Cámara (dueño 12-12 00:0x, cambia la opción A de 3171):** «atrás» en la cámara del teléfono → vuelve al CHAT (hoy abre la de NEXO en
   vídeo); el vídeo se graba con los botones de la cámara del teléfono y debe volver a «Antes de enviar». Medir antes si el teléfono
   devuelve vídeo con la llamada actual (solo foto); prueba roja antes. Tras a2.
b) Raíz de Agregar bimodal (0,5/1,5 s al abrir) ≤ 24 h.  c) #3277 `big.js --l2 --mb=4`: ble→ninguno.
d) deslizar P1/P6 de nuevo (su prueba ENVIO P0/P1/P6 cae con ellos: causa por medir), luego P4 → P3 → P2 (H1) → P5
   (`docs/parches/deslizar_sincronia_11-12.md`).  e) sin ✓✓ (`docs/parches/sin_palomas_11-12.patch`).  f) S17 reconecta.js.
g) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Aviso de seguridad de G (.part 24 h). Límite semanal alto: gastar con cabeza hasta el reinicio.

## Cuidado
- Lo manda la revisora: seguir sus mensajes; send_message solo si es indispensable.
- **No mandar a `subir.js revisar` lo que no toca la app.** Zona: run_in_background, una a la vez (B20); esperar con espera.js.
- `git add` y `git commit` en comandos separados; el push, en otro. B19: cambiar una comprobación pide `-m "Prueba-cambiada: …"`.
- NexoBlePlugin.kt está en 1000 líneas justas (TAMAÑO): lo nuevo va en archivos de extensión (Plugin*.kt).
- NOVEDADES cuenta como app (B2). Worktrees: `preflight.js` en cada uno. El nombre NUNCA en el anuncio Bluetooth.
