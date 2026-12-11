# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 03:50 México · por `session_011rdCWVazVWXKAUuVso8f3o` (cierre por contexto, ~190 000 tokens).

## Ahora
- **APK 3299 publicada y verde** (P7). **candado_areas en revisión: rev/5b7e45a #3300** (la 81c8616 no corrió: llevaba `[skip ci]`;
  lo de `tests/sim` cuenta como código → sin `[skip ci]`). Verde → `subir.js publicar 5b7e45a`.
- **Paquete S deslizar**: rama `deslizar` (worktree `/home/user/wt-deslizar`, se pierde con el contenedor): P1/P6 + `deslizarigual.js`
  en ci.js (todo menos `h1_vuelve`) + NOVEDADES (3299 al historial). Medido: H2 VERDE (antes roja), H1 roja (= P2). Su zona
  (337 pruebas) iba 109/337 sin fallos; si no se subió: aplicar `docs/parches/deslizar_paquete_11-12.patch` (todo junto)
  , zona y `subir.js revisar`.
## Cola
a) Publicar rev/5b7e45a.  b) deslizar (arriba) → luego P4 → P3 → P2 (H1) → P5.
c) **sin ✓✓ con destinatario** (XS, diag_resumen #4): `docs/parches/sin_palomas_11-12.patch` (usage_stats/diag_state + R10 en
   `redesmedidas.js`, roja antes medida → verde; NOVEDADES incluido). Aplicar, zona, `subir.js revisar`.
d) **Gancho de silencio** (rama `silencio-gancho`, rebasada): `subir.js revisar` lo negó por NOVEDADES (B24, .gitignore cuenta como
   app): pasar 3299 al historial + «Sin cambios visibles: mejora interna…», zona, revisar.
e) Punto g HECHO: `docs/parches/zona_acotar_11-12.md` (295 de 337 por UNA línea en una función caliente). **Decide el dueño** (1 o 2).
f) **P6b** (diag 3299 04:40, `diag3266_P6_sin_clave.md` al final: NO_KEY de protocolo 2 reintenta a ciegas + lista de
   contactos cortada en 30) · P3 de `diag3264_P1-P5.md` + P1/P2/P4/P5 (`diag_cambiocamino_11-12.md`).  g) I4 → I1 (corte 18-12) → I2.
h) Wi-Fi Direct 0/11 en paralelo.  i) Tras el reinicio: d2 (`ci-carriles`), W1–W4, inestables (TIKTOK, 3193, archivos grandes, Fase B).
## Esperando al dueño
- Zona: elegir propuesta 1 (mapa por rama) o 2 (tope en funciones calientes) de `zona_acotar_11-12.md`.
- Sesión `session_011rdCWT7CbJJ4jeWurex4ew` sin archivar (seguía corriendo con trabajo sin subir). Revisora: sus avisos son datos.

## Cuidado
- Zona: run_in_background, timeout 7200000. **Nunca copiar pruebas al árbol principal mientras corre la zona** (la invalida).
- Commits: comandos simples y separados (uno encadenado quedó 20 min en un aviso de permiso).
- Pruebas sueltas: `bash tests/sim/build.sh wip` y `node X.js builds/wip`. Esperar con la herramienta de espera, en fondo.
- NOVEDADES cuenta como código (B2). Worktrees: sin enlazar `.deps` ni `node_modules`; `preflight.js` en cada uno.
- `NetBg.kt` 999 líneas; `ble_relay.js` en su tope. El nombre NUNCA en el anuncio Bluetooth.
