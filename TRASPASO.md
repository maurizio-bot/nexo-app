# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 22:55 México · por `session_011rdCWU3aLghvPgihNaBasF` (cerrada por tokens; **candado SUELTO**).

## Ahora
- **APK 3264 verde** (a86ab9d). **(b)8 en revisión:** `rev/0a3a460` (#3265, desde 22:27) → la sesión nueva, PRIMERO: en verde
  `subir.js publicar` + `send_later`/`ci_aviso.js`; rojo → arreglo de raíz o revertir. NOVEDADES de la 3264 ya en el historial.
  Zona local verde (258); S8V (`lpvida.js`) falló 1× y pasó al repetir: apuntar si vuelve.

## Cola (una sesión, uno por uno)
0. **PROTOCOLO DE ZONA (APROBADO por el dueño 22:50: «hazlo primero»; toca B5 → modo «Default»): `docs/parches/protocolo_zona.md`.**
   2 paquetes: mapa de cobertura en el CI → selección por mapa + caché + 4 a la vez + parar a la 1.ª roja + fugas. Absorbe E1 (3).
1. **R0–R3 (raíz; seguimiento 10-12; B5):** R0 sin paquete nuevo pasando 150 000 tokens; relevo a 170 000 (`cache_read_input_tokens`
   del último turno). R1 zona.js y `subir.js publicar` en `git worktree` aparte; zona.js aborta si la huella cambia. R2 cambio de cupo/
   freno (LIMITES, CUPO_PARTE, limitePrio, _slotWait; JS y Kotlin) → Q de caudal en pesadorele «12 MB sin tope ≤ 240 s». R3 local ≤
   tope/1,5; gancho niega en tests/sim `sleep(N)` + comprobación. R4 nada de esperas largas en el turno: segundo plano y terminar turno.
2. **E1 (B5):** CI en 8 máquinas; publicar lo verde antes de juntar; vigilar CI con bucle `gh api` en segundo plano (probado hoy).
3. **P2+P3, P1, P4, P5 (diag. 3264, orden del dueño 09-12 ~22:40; arreglos completos en `docs/parches/diag3264_P1-P5.md`):** APKs
   separadas y seguidas (tren; dueño: ~3 h con la zona nueva). P2 reintentos sin camino + P3 archivo en 95 % (misma zona: reenvío) · P1
   sincronía cierra lo mío atorado (225 sin ✓✓) · P4 Wi-Fi Direct solo si `canReach` · P5 acuse BT nativo al guardar (APK en 2 teléfonos).
4. **Q5 (primal):** «too many gift wraps» no enseña tope (a propósito, `rechazoreles.js`) y su «rate» pausa el relé ENTERO aunque el
   rechazado fuera un trozo «f»; con (b)8 lo pesado solo se frena con tope CONOCIDO → decidir si ese «no» a un trozo enseña tope.
5. **Fila, lo que falta:** (a) «+» se salta la fila; (b) sin respuesta ~4,5 s → al final; (c) por NEXO ID, no MAC; sin verse unos min
   → «fuera de alcance»; (d) desempate por orden visto; `filaEmpuja` empuja a TODOS: que dé el hueco al SIGUIENTE.
6. Resúmenes 3260 (`git show 547704d:TRASPASO.md`, punto 5) · (b)7 nativo (`NetBg.kt`; `docs/parches/b8_pesado.txt`) → (b)9 relé
   «mudo» · (a)1–4 AREAS · (b)6 · (b)5 · (b)1 · (b)2 · (b)4 · `reconecta.js S17` 1× · `inestables.js` 1×/día · despertador por BT.
## Esperando al dueño
- Grupos: ¿se cambia que al aceptar un grupo se agreguen las tarjetas de los miembros? · Estándar (b) memoria vieja; (d) emulador en CI.

## Cuidado
- **Dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth; solo tras conexión + clave. «Para y abre sesión» = obedecer YA.
- pesadorele/politicareles leen de una BUILD (`NEXO_OUT=x build.sh wip`) · `zona.js` no tiene `--help` (corre las pruebas).
- Sesión de diagnóstico `session_011rdCWUJpN3vtGLjbeZsxfr` (sin código) sigue abierta: lo suyo va directo al TRASPASO.
