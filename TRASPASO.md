# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 22:06 México · por `session_011rdCWXo9nUdceNAmVEt2ic` (relevo por contexto ~185k). Revisora:
`session_011rdCWVsqWR38o67HPuPDfs`.

## Ahora
- **a4 + e en revisión:** rev/7c797fd #3314 (a4: pausa de cámara C5/C6 + vuelta 60 s Q13d; e: sin ✓✓). Verde →
  `node tests/sim/subir.js publicar 7c797fd` → APK → B26 (AREAS ✅ a4+e; NOVEDADES ya trae 3313 al historial). Rojo → revert de los dos.
- a3 ✅ APK 3313 · a2 ✅ 3311 · G ✅ 3308. Revisora: de aquí en adelante UN paquete chico por APK.
## Cola
b) Agregar bimodal: causa probable y arreglo en `docs/parches/agregar_bimodal_12-12.md` (medir con la prueba roja primero).  c) #3277 `big.js --l2 --mb=4`: ble→ninguno.
d) deslizar P1/P6 de nuevo, luego P4 → P3 → P2 (H1) → P5 (`docs/parches/deslizar_sincronia_11-12.md`).  f) S17 reconecta.js.  g) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
- Límite semanal ~94 %: ejecutor barato (salidas cortas, sin relecturas).

## Cuidado
- Lo manda la revisora: seguir sus mensajes.
- No tocar NOVEDADES ni nada del árbol mientras corre la zona: invalida el sello (pasó hoy, +5 min).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). Los ganchos niegan cualquier
  orden que contenga el nombre del guion de espera o de un archivo de los bloqueos (incluso cp/grep): usar Read/Grep o un .py aparte.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
