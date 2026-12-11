# Regla B26 (11-12): documentos al día en cuanto sale una APK verde

**Pedido del dueño (10-12 ~18:25 México):** «que quede como regla que en cuanto sale una APK verde se actualicen los documentos».

**Medido:** ya estaba escrito (REVISION Paso 4.3) pero sin gancho, y no se cumplía: la 3285 tardó ~30 min en llegar al TRASPASO
(eff83aa aún decía 3283), la 3290 (P6) salió verde sin estar en ningún documento y el historial de `docs/PROGRESO.md` sigue en la base 2882.

**Regla:** en cuanto la APK N sale verde, antes de cualquier otra cosa (≤ 15 min): commit `[skip ci]` directo a NEXOCHAT con TRASPASO
(Ahora: «APK N publicada y verde») y AREAS (paquete ✅ con N). NOVEDADES («### APK N» al historial) va con el paquete siguiente (B2).

**Gancho** (`tests/sim/docs_al_dia.js`, puro; misma fuente que el reloj B9, con su caché de 10 min → sin llamadas de más):
- `gancho_stop.js`: última APK verde > 15 min y `origin/NEXOCHAT:TRASPASO.md` sin «APK N»/«nightly-N» → frena el cierre (una vez, como B4).
- `subir.js revisar`: lo mismo se niega; y con la app cambiada, se niega si el NOVEDADES de HEAD no tiene «### APK N» (encaja con B24).
- Sin red, sin dato de APK o sin TRASPASO legible: no frena (nunca atrapa a la sesión).

**Pruebas:** 13 casos nuevos en `ganchos.test.js` con los textos reales (3285 con el TRASPASO de la 3283 → frena; 3288 → pasa; 3290 con
el de la 3288 → frena; P6 98f1d25 con «### APK 3288» → pasa). Roja antes: sin el código 33/35 (falla al cargar); verde: **116/116**
(103 de B23–B25 + 13), sin cambiar ninguna comprobación existente.

**Cómo se aplica** (sesión de trabajo, modo «Default», B5), en `metodo-b16` junto con B23–B25 y antes de su `revisar` (misma zona):
1. `python3 docs/parches/reglas_11-12.py` (B23–B25) → `python3 docs/parches/reglas_b26.py` → `node tests/sim/ganchos.test.js` (116/116).
2. Zona, commit, y sigue el camino de `metodo-b16` (sale sin APK).
3. **Ya mismo, sin esperar el gancho:** TRASPASO y AREAS con la 3290 a NEXOCHAT `[skip ci]`.
