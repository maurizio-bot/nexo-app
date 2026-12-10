# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 10:37 México · por `session_011rdCWTeHcXiZKwHRmRPE2F` (cierre por contexto; **candado SUELTO**).

## Ahora
- Publicadas y verdes: pausa BT 2→5→10 (APK 3281) y calma de llegadas (APK 3283). Los 3 parches de `parches_10-12/` del privado ya
  están aplicados (se pueden borrar de ahí).
- **Hora relativa en la lista (rama `hora-lista`):** en CI `rev/14129f6` (#3284). Verde → `subir.js publicar 14129f6` desde un worktree limpio.
- **(b)8 ráfaga al abrir (rama `rafaga-abrir`, zona verde, sin revisar):** causa = la app y el nativo (NetBg) llevaban cuentas de sobres
  por relé separadas; al volver, la app empezaba en 0. Ahora `netBgDrain` trae `sent`/`cupo` y la app los suma (`_mergeBgSent`,
  prueba `bgcupo.js`, roja antes). El Kotlin NO se compiló aquí: lo compila el CI. Tras publicar hora-lista: juntar NEXOCHAT (conflicto
  en NOVEDADES: dejar ambas líneas y que el bloque quepa en 500), zona, `subir.js revisar`. Esa rama además pasa al historial las
  líneas de las APK 3281 y 3283 de NOVEDADES.
## Cola (chicos, hasta dom 13-12 02:00; dueño 10-12)
1. hora-lista y (b)8 hasta APK verde (arriba).
2. Inestables: medición de caminos y S1 → esperar a que el CI diga «porque:» y arreglar la causa.
3. P6 (`docs/parches/diag3266_P6_sin_clave.md`): NO_KEY con contacto en protocolo 1 → el hecho LLEGÓ (diag. 3283): listo para hacer, con el punto 4 (toque).
4. (b)9 relé «mudo para escribir» (detalle en `docs/AREAS.md` «Orden de trabajo»).
5. (a)4 «1.ª llamada BT que no conecta en 12 s» = un DIAL Bluetooth en la prueba del puente; mirar `link_dial.js`.
6. (b)5 juegos: el dueño dijo SÍ (AREAS (b)5): récord del Tetris normal a los contactos en mensaje oculto y cifrado.
7. Orden de documentos (secciones C–F del archivo de soluciones del privado), sin APK.
## Esperando al dueño
- Sesión `session_011rdCWVi7cVD9xbP8w1J65Q` abierta con «¿Lo autorizas?» (borrar copias ya guardadas como parches): no se archivó.

## Cuidado
- **Dueño 10-12: al dueño solo se le escribe al EMPEZAR, al TERMINAR y cuando una APK sale VERDE** (nada tarea por tarea).
- **OJO zona:** una a la vez, y NADA de correr pruebas sueltas mientras corre (dio 2 rojas falsas por carga). Las de archivos comunes
  tardan > 1 h: `setsid nohup`. `NetBg.kt` está en 999 líneas (tope 1000 de `tamano.js`).
- **Dueño 10-12:** «40 min es el MÁXIMO por pendiente»; no parar; quiere APK verdes. Hasta el reinicio semanal (dom 13-12 02:00
  México) solo chicos/medianos; comercial SOLO documentos. Límite SEMANAL alto: lo chico primero.
- **Dueño 10-12, ESTANDAR §4.0:** decidir por usuario → seguridad → robustez → funcionalidad; con cada problema, su SOLUCIÓN.
- **Dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth. «Para y abre sesión» = obedecer YA.
- `subir.js publicar` desde una copia limpia (worktree), nunca en el árbol con una zona corriendo. El gancho niega el texto de build:web.
