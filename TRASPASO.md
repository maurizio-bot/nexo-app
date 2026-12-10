# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 21:35 México · por `session_011rdCWUsiJ1VWERucauKmL5` (cerrada por tokens; **candado SUELTO**).

## Ahora
- **APK 3264 verde** (a86ab9d): (b)7 + fila de conexiones de paso (`src/ui/ble_fila.js`; C 1,6–2,0 s local, base 2,6–3,4) + arnés
  `blobe2e.js`. Falta pasar NOVEDADES al historial como «APK 3264» (el gancho niega subirlo solo: va con (b)8).
- **(b)8 WIP sin commit:** `docs/parches/b8_pesado_v2.diff` (sobre a86ab9d, `git apply`): lo pesado = mitad del tope CONOCIDO; sin freno
  fijo (el de 60/min dejaba sin llegar 12 MB: bignet rojo → 116 s). pesadorele/cupoprio/politicareles/bignet verdes; zona sin terminar
  (149 ✓ 0 ✗): NO es verde hasta la zona. Hunk de NOVEDADES: a mano. **Q5 abierto (primal):** «too many gift wraps» no enseña tope
  (a propósito, `rechazoreles.js`) y su «rate» pausa el relé ENTERO aunque el rechazado fuera un trozo «f».

## Cola (una sesión, uno por uno)
1. **R0–R3 (raíz; de la sesión de seguimiento 10-12):** R0 tokens: sin paquete nuevo pasando 150 000; relevo a 170 000; medir con
   `cache_read_input_tokens` del último turno (get_session va atrasado: 172 000 eran 201 000). R1 zona.js y `subir.js publicar` SIEMPRE
   en `git worktree` aparte (sin stash/checkout en el árbol); zona.js mira la huella entre prueba y prueba y aborta al cambiar. R2 todo
   cambio de cupo/freno (LIMITES, CUPO_PARTE, limitePrio, _slotWait; JS y Kotlin) añade a pesadorele una Q de caudal «12 MB sin tope
   ≤ 240 s». R3 tope de tiempo: pasar en local con ≤ tope/1,5; el gancho niega en tests/sim `sleep(N)` + comprobación (usar `wait`).
2. **E1 (modo «Default»: B5):** CI en 8 máquinas; publicar lo verde antes de juntar; zona ≤ ~10 min; **zona.js repite SOLA 1× la que
   falla** (hoy «LOS ESTADOS COMO TIKTOK», `estadostiktok.js`, tumbó 150 pruebas y pasó 2/2 sola) y la apunta en inestables (2 caídas →
   1.º de la cola); si la huella cambió, re-prueba SOLO lo cambiado (hoy ~80 min perdidos); vigilar CI con bucle `gh api` (probado).
3. (b)8: aplicar v2 → zona → commit → `revisar` → publicar → Q5.
4. **Fila, lo que falta de lo acordado:** (a) «+» se salta la fila (su hueco, antes que nadie); (b) sin respuesta ~4,5 s → al final;
   (c) fila por NEXO ID/código, no MAC; sin verse unos min → «fuera de alcance»; (d) desempate por orden visto; `filaEmpuja` hoy empuja
   a TODOS: que dé el hueco al SIGUIENTE.
5. **Resúmenes diarios 3260 (08-12):** nx1e50c95d: 3 por internet sin ✓✓; fallos internet ×8 (relé inestable ×5, sin relés ×2, no contesta
   al volver ×1); 1 Jump sin éxito; «internet al abrir el chat» 13,9 s; MTU 23 con nx126df3f4. nx0g6ef54e: subida buzón 31,7 KB/s vs
   bajada 159; abrir chat 4,1 s (hasta 7,5). Selección/salud de relés: comprobar con el resumen de una build con (b)7/(b)8.
6. Relés: (b)7 nativo (`NetBg.kt`; detalle en `docs/parches/b8_pesado.txt`) → (b)9 relé «mudo» · (a)1–4 AREAS · (b)6 · (b)5 · (b)1 ·
   (b)2 · (b)4 · `reconecta.js S17` 1× · diag. S24 3260 sin apuntar · `inestables.js` 1×/día.
## Esperando al dueño
- Grupos: ¿se cambia que al aceptar un grupo se agreguen las tarjetas de los miembros? · Estándar (b) memoria vieja; (d) emulador en CI.

## Cuidado
- **Dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth; solo tras conexión + clave. «Para y abre sesión» = obedecer YA.
- pesadorele/politicareles leen de una BUILD (`NEXO_OUT=x build.sh wip`, pasar `builds/x`) · avisos de seguimiento llegan hasta ~55 min tarde.
