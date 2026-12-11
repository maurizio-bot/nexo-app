# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 16:04 México · por `session_011rdCWU4gK35rVyyLkk6NwH` (cierre por contexto, ~280 000 tokens).

## Ahora
- Última APK verde: **APK 3302** (nightly-3302, 05:31; sin cambios de la app). Más de 10 h sin APK.
- **rev/234834a #3305 ROJO** (terminó 16:02). Rama `deslizar` = 1004237 (herramientas) + 8fe4f83 (deslizar P1/P6) + 3e575d4 (parche
  big.js) + 7503157 (ci.js repite una vez la «sola» que cae: PARCHE) + NEXOCHAT. Rojas (job tests (3)): deslizar P0/P1/P6 y ENVIO en vez
  de REINTENTAR (las dos «fallan también solas»), y Agregar 3012 (ya inestable, raíz en la Cola).
- **Decidido (con la revisora): revertir 8fe4f83** en `deslizar` (`git revert 8fe4f83`, zona, commit, push). Antes de subir: correr
  `envioestado.js` sobre lo revertido; si sigue rojo, no es de deslizar → raíz o revertir a su culpable. Sin cambio de la app tras el
  revert → **no hay APK**: lo de tests/sim va a NEXOCHAT `[skip ci]`, pero B2 lo niega (contradicción, arreglo B: `gancho_bash.js` con
  `es_app.js`). Eso es B5: la sesión debe estar en modo **Default** con el dueño en pantalla.
## Cola
a) Revert de deslizar (arriba) → lo de herramientas a NEXOCHAT.
b) **Reglas v3** (no empezar A–F sueltos): la sesión «Revisión de cumplimiento de reglas» (`session_011rdCWUyb1jjakFSdCA94t6`) y la
   revisora preparan UN parche (A–I + K1–K10 + C1–C7 + L1–L8, `docs/parches/huecos_reglas_11-12.md`); se aplica de una vez en Default.
   K1/K2/K7/K8 ya escritos con prueba (ganchos.test 125/125 verde, zona sin terminar): `docs/parches/K1K2K7K8_11-12.patch` (sobre NEXOCHAT).
c) **G** (archivo grande por L2CAP → al Wi-Fi a mitad y reanuda): `docs/parches/G_l2_wifi_11-12.patch` (sobre 234834a: JS, simulador,
   Kotlin `from`/`have`/`bigCancel`, pruebas Kotlin y big.js paso 5 sin el parche 3e575d4). Falta: big.js antes/después, pruebas Kotlin
   (aquí Maven dio 429), zona y subir. Toca .part (T-D1): se guarda 24 h para reanudar; avisar al dueño (seguridad).
d) Raíz de Agregar bimodal (0,5/1,5 s al abrir; también en NEXOCHAT) ≤ 24 h, detrás de G.  e) #3277 `big.js --l2 --mb=4`: ble→ninguno.
f) deslizar P1/P6 de nuevo (tras arreglar su roja), luego P4 → P3 → P2 (H1) → P5 (`docs/parches/deslizar_sincronia_11-12.md`).
g) sin ✓✓ (`docs/parches/sin_palomas_11-12.patch`).  h) S17 reconecta.js.  i) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Modo **Default** en la sesión nueva para B5 (K, A–I, B). Límite semanal al 92 %: gastar con cabeza hasta el reinicio.

## Cuidado
- K4: dejar aquí run + hora de término de cada rev/* antes de relevar. Revisora: `session_011rdCWTxdBG4KppnBKogR3p`.
- **No mandar a `subir.js revisar` lo que no toca la app.** Zona: run_in_background, una a la vez (B20).
- `git add` y `git commit` en comandos separados; el push, en otro. B19: cambiar una comprobación pide `-m "Prueba-cambiada: …"`.
- NOVEDADES cuenta como código (B2). Worktrees: `preflight.js` en cada uno. El nombre NUNCA en el anuncio Bluetooth.
