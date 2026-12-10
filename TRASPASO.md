# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 ~00:00 México · por `session_011rdCWWxxN5PxQKEAHLoAQZ` (cerrada por tokens; **candado SUELTO**).

## Ahora
- **Dueño 10-12: PRIMERO terminar y dejar bien el MÉTODO DE TRABAJO (protocolo de zona); después la cola, por partes.** Cada paquete
  de trabajo apunta sus tiempos REALES (zona, CI, total a la APK) en `docs/TIEMPOS.md` (aún no existe: crearlo con la 1.ª medición).
- **Zona P1 + P2 hechos en la rama `claude/zona-p1`** (4afdd97 = P1, b9b66ec = P2; detalle en `docs/parches/protocolo_zona.md`).
  P1 en revisión: `rev/4afdd97`, CI **#3267** (empezó 23:17). PRIMERO: verlo (¿verde? ¿salió el artefacto `mapa-cobertura`?).
  Verde → `git checkout 4afdd97` y `node tests/sim/subir.js publicar` (hay que estar EN el commit revisado) → luego P2 (b9b66ec)
  con `subir.js revisar`. El trigger `trig_01FqbkYT7tLtmJZetVnJBVhQ` de la sesión anterior ya no sirve (bórralo).
## Cola (una sesión, uno por uno)
0. **MÉTODO DE TRABAJO (protocolo de zona; toca B5 → modo «Default»):**
   a. Publicar P1 y P2 (arriba). b. **Medir P2 con el mapa REAL del CI** (zona acotada y corazón del envío, 1.ª vez y repetida;
   metas 5–10 min y 15–20 min) → al dueño HONESTO: números tal cual, cuántas corridas y en qué condiciones, aunque no lleguen.
   c. FUGAS: roja del CI en una prueba que la zona no eligió → apuntarla sola (falta). d. 3 vs 4 a la vez: medir antes de cambiar.
   e. P3: las 40 lentas (¿esperan reloj en vez de hechos?) · .kt → compileKotlin + JVM que nombran la clase + JS de sus @PluginMethod.
   Ojo P2: si un archivo de src difiere del commit del mapa, la caché usa el archivo entero (conservador; mide si eso mata la caché).
1. **R0–R3 (B5):** R0 sin paquete nuevo pasando 150 000 tokens; relevo a 170 000. R1 zona.js y `subir.js publicar` en worktree
   aparte. R2 cupo/freno → Q de caudal en pesadorele. R3 local ≤ tope/1,5. R4 esperas en segundo plano.
2. **E1 (B5):** CI en 8 máquinas; publicar lo verde antes de juntar.
3. **P2+P3, P1, P4, P5 (diag. 3264; `docs/parches/diag3264_P1-P5.md`):** APKs separadas y seguidas (tren).
3b. **Grupos (c) (dueño 10-12, decidido):** llaves de los miembros SOLO para el grupo, ocultas, NUNCA como contactos; en contactos
   solo quien el usuario agregue («Agregar a contactos» desde los miembros); salir o rechazar = se borran. Cierra S-2. Hoy
   `groups.js` los mete como contactos (ronda 2758): eso se quita.
4. **Q5:** «too many gift wraps»/«rate» pausa el relé ENTERO aunque el rechazado fuera un trozo «f».
5. **Fila:** (a) «+» se salta la fila; (b) sin respuesta ~4,5 s → al final; (c) por NEXO ID; (d) `filaEmpuja` da el hueco al SIGUIENTE.
6. Resúmenes 3260 (`git show 547704d:TRASPASO.md`, p. 5) · (b)7 → (b)9 · (a)1–4 AREAS · (b)6 (b)5 (b)1 (b)2 (b)4 · `reconecta.js
   S17` 1× · `inestables.js` 1×/día · despertador por BT · «→ ?» archivos a medias (`_msgContactMap`/`_msgDest` solo en memoria).
## Esperando al dueño
- Estándar (b) memoria vieja; (d) emulador en CI.

## Cuidado
- **Dueño 10-12, ESTANDAR §4.0:** decidir por usuario → su seguridad → robustez → funcionalidad; «fácil/así está hoy» NO es criterio.
- **Dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth. «Para y abre sesión» = obedecer YA. Respuestas cortas y por partes.
- pesadorele/politicareles leen de una BUILD (`NEXO_OUT=x build.sh wip`) · `zona.js` no tiene `--help` (corre las pruebas).
