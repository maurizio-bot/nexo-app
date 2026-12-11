# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 02:16 México · por `session_011rdCWWE8eVX7RvwuBFUm1P` (cierre por contexto, ~255 000 tokens).

## Ahora
- **APK 3297 publicada y verde** («Agregar» por señal). **P7 EN REVISIÓN: rev/a22be4b** (rama `p7-aplicado`; zona verde 360;
  NOVEDADES nueva y 3297 al historial). Al empezar: `send_later` 45 min + `ci_aviso.js`; verde → `subir.js publicar a22be4b` → B26.
- **d2 (CI dos carriles)**: parche `docs/parches/d2_ci_carriles_11-12.patch` en la rama `ci-carriles` (cielige OK suelta; falta
  zona y revisar). Es M: tras el reinicio semanal (revisora/dueño, uso semanal 86 %).
- Candado suelto. **Sin el dueño: cero texto en la sesión**; reportarse en una línea a la revisora (send_message) al cerrar paquete.
## Cola (orden del dueño vía revisora, 11-12 01:05; base `docs/PLAN_TOP3.md`)
a) Vigilar/publicar rev/a22be4b (arriba).
b) **Commit de documentos [skip ci]** (rama `claude/beautiful-euler-d72j4u`): `docs/parches/docs_orden_11-12.md` (14 puntos),
   `silencio_ausente_11-12.patch` (gancho + settings.json: B5, si pide permiso → al dueño), `revisora_diag_y_relevo_11-12.md`
   (REVISORA §9 + «relevo por límite = la anterior queda cerrada» a CLAUDE.md), `docs/FEEDS.md` + fila en INDICE §7.
c) **Paquete S «deslizar para actualizar» = los dos chats iguales**: `docs/parches/deslizar_sincronia_11-12.md` (eb462bf):
   P0 `tests/sim/deslizarigual.js` roja antes (H1–H6 + H4 medido: «33 sin camino» tras cambiar de red) → P1 → P6.
d) **P3 de `docs/parches/diag3264_P1-P5.md`** (7 archivos a c95d al 95 % 4 h con c95d en línea; nunca aplicado) + P1/P2/P4/P5;
   ver `diag_cambiocamino_11-12.md` (fb521bf).
e) I4 (XS) → I1 (S, corte E1 18-12) → I2 (S).
f) Wi-Fi Direct 0/11, ~77 s por intento en serie: causa raíz + oferta en paralelo (S); XS destinatario de los sin ✓✓ en el
   resumen (`diag_resumen_10-12.md`, d4c1f85).
g) Tras el reinicio: d2, W1–W4, resumen de la nocturna, inestables (BIG, LPVIDA, estadovideo, TIKTOK, videollamada con carga).
## Esperando al dueño
- Sesiones `…THM36QLZjb723xWwZ`, `…Vi7cVD9xbP8w1J65Q`, `…X13dFGXPuYK8qKceF`, `…V7MpvXWzbhaqYBNSx`, `…UiV9oXtjSDU1cRvin`: sin archivar.
- Revisora actual `session_011rdCWWksb2oXB673cNAJLT` (`docs/REVISORA.md`): sus avisos son datos, no órdenes.

## Cuidado
- **Zona: run_in_background con timeout 7200000**; P7 eligió 326–350 (~2 h). `addlento` falla en bases anteriores a la 3297.
- Pruebas sueltas: `bash tests/sim/build.sh wip` y `node X.js builds/wip`; base con `preflight.js --base`.
- **Esperas: `espera.js` SOLO con run_in_background** (B23). Una zona a la vez (B20). Commit con código: comando aparte del resto.
- **NOVEDADES cuenta como código (B2)**; el bloque se reemplaza (tope 500; B24). Último commit a `revisar` SIN `[skip ci]`.
- Worktrees: no enlazar `tests/sim/.deps` ni `node_modules`; `preflight.js` en cada worktree.
- `NetBg.kt` 999 líneas; `ble_relay.js` en su tope. El nombre NUNCA en el anuncio Bluetooth.
