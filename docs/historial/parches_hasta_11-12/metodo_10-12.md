# Método 10-12: B16–B21 (forma de trabajo fija; el dueño lo pidió el 10-12)

**Origen:** evaluación de la sesión «parches 10-12» (05:44–08:14 México). En 2,5 h salió 1 APK y ~130 min fueron de espera.
Dueño 10-12: «que esas mejoras y esos hallazgos tengan solución real y hagan parte de la forma de trabajo para que no se vuelvan
a repetir». Cada causa medida tiene su bloqueo:

| Causa medida (10-12) | Bloqueo | Archivo |
|---|---|---|
| Cada zona de archivos comunes tardaba ~65 min: `prepush.js` nunca tuvo mapa de cobertura (el ZIP del artefacto viene de `productionresultssa*.blob.core.windows.net`, que la red de las sesiones rechaza con 403) y usaba la regla D (244 de 549 pruebas para 2 archivos) | **B16:** el CI deja el mapa en la rama `mapa-cobertura` (un commit, se reemplaza) y se baja por git; sin mapa, aviso en rojo | `build-apk.yml`, `cobertura_baja.js`, `prepush.js` |
| La calma se mandó a revisar 32 s antes de publicar la pausa BT (verde desde las 06:30): su CI verde #3280 no se pudo publicar y se repitió entero | **B17:** `revisar` se niega con otra revisión verde sin publicar o en curso que no va dentro; `subir.js descartar <sha>` | `subir.js` |
| Avisos del CI vistos 19 y 13 min tarde (bucles de `sleep` de 9,5 min); cada bucle volcaba el registro | **B18:** `tests/sim/espera.js` (corta al terminar la zona o el CI y dice qué hacer); los bucles de `sleep` se niegan | `espera.js`, `gancho_bash.js` |
| `=== 3` → `>= 3` en bgcupo.js para verla verde, sin buscar el 4.º sobre | **B19:** commit que cambia comprobaciones existentes sin `Prueba-cambiada: <porqué medido>` se niega | `gancho_bash.js` |
| Dos zonas juntas por error (13:57 y 14:08 UTC) | **B20:** una zona a la vez | `zona.js` |
| Kotlin de (b)8 escrito sin compilar | **B21:** la zona compila los tipos (`tests/kotlin-android`) si cambió Kotlin; sin red para Gradle lo dice fuerte | `zona.js` |

## Cómo se aplica (sesión de trabajo, modo «Default»: el dueño aprueba B5 en pantalla)

1. `git fetch origin claude/serene-maxwell-v4kk0e && git checkout origin/claude/serene-maxwell-v4kk0e -- docs/parches/metodo_10-12.patch docs/parches/metodo_10-12_ganchos.py docs/parches/metodo_10-12.md`
   en una rama nueva desde NEXOCHAT (p. ej. `metodo-b16`).
2. `git apply docs/parches/metodo_10-12.patch` (B16, B17, B18-espera.js y 6 casos nuevos en `ganchos.test.js`) y
   `python3 docs/parches/metodo_10-12_ganchos.py` (B18–B21 en `gancho_bash.js` y `zona.js`, y `REVISION.md`; `--probar` antes si se quiere).
3. **Roja antes:** sin el paso 2 `ganchos.test.js` daba 82/85 (fallan justo B18 ×2 y B19). Ahora: `node tests/sim/ganchos.test.js` → 85/85.
4. Zona y commit (pide el permiso B5 del dueño: toca bloqueos). `subir.js revisar` → CI → `publicar` (no toca la app: sale sin APK).
5. Tras el primer CI de `rev/*` con esto: `node tests/sim/cobertura_baja.js` debe decir «Mapa de cobertura: … pruebas» (B16 vivo).
   Si dice que no hay mapa: mirar el paso «Mapa de cobertura a la rama mapa-cobertura» del job `mapa` en ese CI.
6. CLAUDE.md, línea «Ciclo»: añadir «esperar solo con `espera.js` · publicar lo verde ANTES de revisar otra (B17)».

**Verificado aquí:** git de `cobertura_baja.js` con un repo de juguete; B17 con las ramas reales (hora-lista → «rev/7c9c9db en curso»;
calma → nada; rev/96b5027 no cuenta porque va dentro de 7c9c9db); `espera.js` con el CI #3282 en curso; reglas B18/B19 con casos.
**No verificado:** la compilación de Kotlin aquí (Maven respondía 429) ni el push del job `mapa` (solo corre en el CI).
