# Reglas B23–B25 (11-12): fallas del 09–10-12, causa raíz y bloqueo

**Pedido del dueño (11-12):** analizar las fallas de la revisión de sesión y de la lista de APK verdes, hallar la raíz y poner reglas
que no se repitan, sin chocar con lo que existe ni perjudicar velocidad, calidad, robustez, efectividad ni tokens.

## Fallas medidas y su causa (09-12 04:26 → 10-12 17:50 México; 13 APK verdes, 7 CI rojos)

| Falla | Causa raíz medida | ¿Ya cubierta? |
|---|---|---|
| CI rojo ×2 por la pausa Bluetooth (#3271 y #3277): pruebas que suponían las constantes viejas y Kotlin sin compilar | La zona nunca tuvo mapa: el artefacto del CI viene de `productionresultssa*.blob.core.windows.net`, que la red de las sesiones rechaza (403, comprobado hoy otra vez). Elige por nombre y deja fuera pruebas que dependen del cambio | **B16 + B21**, en `metodo-b16` sin publicar |
| Zonas de ~1 h → 1 h 38 entre APK y siguiente revisión (3283→3284) y 3 h 26 (3257→3258) | Lo mismo: sin mapa, regla D (244 de 549 pruebas) | **B16** |
| CI rojo ×3 por «Agregar» (addlento, #3261, #3262, #3269) y ×1 por MEDICIÓN de caminos (#3250) | Pruebas con esperas fijas bajo carga; ya arreglada addlento de raíz (esperar el hecho) | **B13** (inestables) |
| CI verde repetido (#3280 → #3282) | Se revisó otra cosa antes de publicar la verde | **B17** |
| Avisos del CI vistos 13–19 min tarde; turnos cerrados esperando | Bucles de `sleep`; cerrar el turno con la zona/CI en curso | **B18 + B22** |
| CI #3261 tardó 2 h 27 | La parte 1 esperó 1 h 49 una máquina de GitHub (19:39 → 21:28 UTC); las otras 3 tardaron ~30 min | Externo: no es del método |
| **Sesión parada en primer plano** (10-12 17:43: esperando la zona de (b)9 con P7 listo) | B22 solo actúa al cerrar el turno; `espera.js` en primer plano bloquea hasta 9 min por llamada y la sesión no adelanta nada | **No → B23** |
| **APK 3266, 3274 y 3278 con el MISMO texto de novedades** (el botón ↓ y «Conectando…» no salieron en sus notas) | Nada comprueba que el bloque `<!-- APK -->` cambie cuando cambia la app | **No → B24** |
| **CI #3286 rojo solo por NOVEDADES (588 > 500)**: ~35 min y la 3288 una vuelta tarde | El tope se mide solo en el CI | **No → B24** (lo mismo, en milisegundos, antes de revisar) |
| **La sesión de trabajo leyó 76 KB de la transcripción de la anterior** (10-12 17:29) | Regla de CLAUDE.md sin gancho | **No → B25** |
| 3 de 13 APK sin cambios en la app (3253, 3255, 3260) | Herramientas por el CI con APK | **B4** (desde el 10-12 salen sin APK) |

**Lo más importante no es una regla nueva:** B16–B22 (en `metodo-b16`, con commit desde el 10-12 17:40) cierran 6 de las 10 causas.
Van a revisión justo después de publicar P6 (B17); nada debe ir antes.

## Las 3 reglas nuevas (no cambian ninguna comprobación existente: 91 → 103, todas verdes)

- **B23 · Esperar en segundo plano** (`gancho_bash.js`): `espera.js` sin `run_in_background` se niega. Avisa igual al terminar (la
  herramienta despierta a la sesión) → mismo tiempo de reacción, cero tokens de más, y la sesión adelanta el paquete siguiente (B22).
- **B24 · Novedades de cada APK** (`subir.js revisar` + `novedades_nuevas.js`): con la app cambiada, el bloque igual al de NEXOCHAT
  (la APK publicada) o un idioma > 500 se niega. Comprobado con los casos reales: niega 7ea0058→f4a1bdc, f4a1bdc→3281d78 (mismo
  bloque) y b859534 (588); deja pasar la 3288 y P6. Lo que no toca la app (sale sin APK) no pide novedades.
- **B25 · Sin transcripciones** (`gancho_sesiones.js`, PreToolUse de `list_events|get_event`): solo en la sesión que empezó con
  «Sigue…». Las sesiones que abre el dueño para revisar o platicar siguen pudiendo; `get_session` sigue permitido.

## Cómo se aplica (sesión de trabajo, modo «Default»: el dueño aprueba B5 en pantalla)

Misma zona que B16–B22 (ganchos): puede ir en el MISMO paquete que `metodo-b16`, antes de su `subir.js revisar` (sin CI de más).
1. En `metodo-b16`: `git fetch origin claude/beautiful-euler-d72j4u && git checkout origin/claude/beautiful-euler-d72j4u -- docs/parches/reglas_11-12.py docs/parches/reglas_11-12.md docs/parches/b24_novedades_nuevas.js.txt docs/parches/b25_gancho_sesiones.js.txt`
2. **Roja antes:** aplicar solo los casos nuevos de `ganchos.test.js` → fallan los de B23–B25 (falta el código).
3. `python3 docs/parches/reglas_11-12.py` → `node tests/sim/ganchos.test.js`: **103/103** (verificado aquí en una copia).
4. Zona, commit, y sigue el camino de `metodo-b16` (`revisar` tras publicar P6 → `publicar`, sale sin APK).
5. CLAUDE.md, línea «Ciclo»: «`espera.js` en segundo plano (B23) · NOVEDADES nuevas por APK (B24)».
