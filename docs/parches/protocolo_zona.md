# Protocolo de revisión local (zona) — APROBADO por el dueño 09-12 ~22:50 México («hazlo primero»)

Medido con la zona de (b)8 (09-12): 232 de 549 pruebas, 9 857 s de pruebas = ~57 min con 3 a la vez. 214 entraron SOLO por una palabra
del nombre («internet»/«Bluetooth», regla D de `prepush.js`) y 12 por usar el código cambiado; `src/core` cuenta como Bluetooth E internet.
No recuerda lo ya probado; 3 a la vez en 4 núcleos; orden cualquiera; no para a la primera roja. 40 pruebas = 57 % del tiempo (máx. 372 s).

## Protocolo
**Efectivo (encuentra todo):** MAPA MEDIDO. En cada batería completa del CI se mide qué funciones de la app ejecutó cada prueba (cobertura
V8: Node con `NODE_V8_COVERAGE`, Chromium con `page.coverage`; el bundle es webpack development sin devtool → los módulos van por ruta
`./src/...`, se ubican sus límites en el bundle). Se guarda `mapa_cobertura` (prueba → archivos/funciones) como artefacto del CI.
Se elige: toda prueba que ejecutó una función cambiada (diff → función que la contiene; línea de nivel superior → las que usan ese
archivo) · función nueva sin mapa → las de su archivo y las de los archivos que lo importan · prueba cambiada → corre · Kotlin → tipos +
gradle + vectores comunes · siempre las baratas (undef, tamaño, NOVEDADES, textos).
**Eficaz:** CACHÉ: prueba verde con el mismo código que ejecuta (huella de sus archivos) → no se repite · ORDEN: primero las que pasan directo
por lo cambiado y las que fallaron hace poco, rápidas antes · 4 a la vez · PARA a la primera roja.
**Robusto:** el CI sigue corriendo la batería completa antes de cada APK · FUGA = roja en el CI que la zona no eligió → se apunta sola,
se rehace el mapa; meta 0; 2 fugas → se revisa la regla · mapa > 1 día o archivo renombrado → todo el archivo · contraprueba diaria: 10
no elegidas al azar; roja = fuga.
**Lentas:** las 40 más pesadas, una por una (¿esperan reloj en vez de hechos?): paquete aparte, después.

## Paquetes (toca bloqueos B5 → sesión en modo «Default», aprobar en pantalla)
1. Mapa: cobertura en el CI (`ci.js`, `build-apk.yml`) → artefacto; `prepush.js` lo baja con `gh api`. **HECHO 10-12** (dueño «Aprobado,
   impleméntenlo»): `tests/sim/cobertura_hook.js` (CI_COBERTURA=1) → `cobertura_mapa.js` por parte → trabajo `mapa` del CI (junta,
   artefacto `mapa-cobertura`, 14 días) → `cobertura_baja.js` (lo llama prepush.js; aún no cambia la elección).
2. Selección con el mapa + caché + orden + 4 a la vez + parar a la 1.ª roja (`prepush.js`, `zona.js`); registro de fugas; REVISION.md.
   **HECHO 10-12** (`tests/sim/zona_mapa.js` + `prepush.js` + `ci.js` CI_ORDEN/CI_PARA; caché en `tests/sim/builds/zona_cache.json`):
   sigue en 3 a la vez (4: medir antes). Falta: registro automático de FUGAS (roja del CI que la zona no eligió) y medir los tiempos.
Meta: cambio acotado ~5–10 min; corazón del envío ~15–20 min.
