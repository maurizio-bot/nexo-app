# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 14:21 México · por `session_011rdCWX3vm3F5h4G4zq39R5` (relevo pedido; sesión en el límite de linaje 8: sin
send_later ni create_session).

## Ahora
- Última APK verde: **APK 3302** publicada y verde (nightly-3302, 05:31; sin cambios de la app, AREAS ya la registra).
- **rev/2185d4c #3304 EN CURSO** (rama `deslizar`, subida 14:1x): lleva 1004237 (herramientas: zona por bloques, B27…), 8fe4f83
  (deslizar P1/P6 + `deslizarigual.js`) y 3e575d4 (PARCHE de big.js, B19) + NEXOCHAT juntado. Verde → `subir.js publicar 2185d4c`.
- **Causa medida de #3303:** la prueba esperaba `route()` truthy, y con el Bluetooth listo da 'l2' al momento; si el Wi-Fi tardaba
  > 1,5 s (CI cargado) el reintento de 24 MB iba por L2CAP (~100 KB/s ≈ 250 s > 240 s). Roja local con el clic a 0 ms; verde con la
  espera por modo; 4 variantes verdes local. Es PARCHE de la prueba: la raíz es de la app (G abajo). No era deslizar (e17ec25 y
  8fe4f83 verdes igual en local).
## Cola
a) #3304 → publicar → TRASPASO/AREAS `[skip ci]` (B26).
b) **A–F de `docs/parches/apk_9h_raiz_11-12.md`** (ganchos, B5: piden permiso; la revisora dice que el dueño los aprobó 14:15). B =
   `gancho_bash.js` push a NEXOCHAT con `es_app.js` (`noEsApp`) en vez de `HU.cuenta` (es_app vive en deslizar: hacerlo tras publicar).
c) **G (app):** archivo grande que salió por L2CAP → pasarse al Wi-Fi cuando vuelve a mitad del envío y reanudar. Falta un cancelar
   nativo (`bigSendL2` no tiene; Kotlin) + reanudar. Roja antes: big.js sin 3e575d4.
d) **Inestable #3277** (`big.js --l2 --mb=4`, otra causa): tras B offline→online el enlace Bluetooth NO vuelve («ble→ninguno»),
   route() null 60 s y «espera el Wi-Fi… sin camino ahora» en bucle 240 s. Medir la reconexión BT tras `setOffline`.
e) sin ✓✓: `git stash list` (WIP on sin-palomas, worktree `/home/user/wt-palomas`, quizá solo en el contenedor viejo) o
   `docs/parches/sin_palomas_11-12.patch`.  f) P4 → P3 → P2 (H1) → P5 de deslizar (`docs/parches/deslizar_sincronia_11-12.md`).
g) S17 reconecta.js (`pausa_s` negativa = hora 0 restada).  h) P3 de `diag3264_P1-P5.md` + `diag_cambiocamino_11-12.md`.
i) I4 → I1 (corte 18-12) → I2.  j) Wi-Fi Direct 0/11.  k) Tras el reinicio: d2 (`ci-carriles`), W1–W4, inestables.
## Esperando al dueño
- Permiso B5 para A–F (si la revisora no lo tiene ya registrado).

## Cuidado
- **No mandar a `subir.js revisar` lo que no toca la app.** Zona: run_in_background, una a la vez (B20).
- `git add` y `git commit` en comandos separados. B19: cambiar una comprobación pide `-m "Prueba-cambiada: …"`.
- La sesión anterior (session_011rdCWTtyfQkX7rkhWdkmnr) tenía `unpushed_work` (stash de sin-palomas): no se archivó.
- NOVEDADES cuenta como código (B2). Worktrees: `preflight.js` en cada uno. El nombre NUNCA en el anuncio Bluetooth.
