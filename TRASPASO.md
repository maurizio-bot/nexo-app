# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 00:42 México · por `session_011rdCWXSsdUodMpuT57EBqF` (relevo pedido por el dueño; **candado SUELTO**).

## Ahora
- **CI pendiente: #3269** (`rev/4d20fd1` = sección B del método B1–B15 + P2; empezó 00:20 México, termina ~01:00). El gancho de inicio
  ya lo dice (B1). Vigilar: `send_later` + `node tests/sim/ci_aviso.js <trigger_id>`. Verde → `candado.js tomar` y
  `node tests/sim/subir.js publicar 4d20fd1` (sale sin APK solo: no toca la app). Rojo → arreglar de raíz en la rama `metodo-b`.
- P2 ya publicada sin APK (89f9cc3, CI #3268 verde), con el `publicar <sha>` nuevo: probado en real.
- **B6 medido:** dos revisiones a la vez NO se alentan (32–47 min todas); los 89–147 min eran re-ejecuciones. Sin fila.
- Soluciones: `auditorias/DOCUMENTOS_SOLUCIONES_10-12.md` del PRIVADO (B hecho; seguir su «Orden en que lo haría»).
## Cola (una sesión, uno por uno)
0. Publicar #3269. Luego medir P2 con el mapa real → `docs/TIEMPOS.md` (números honestos al dueño).
1. **Inestables que reinciden (B13, gancho de inicio):** MEDICIÓN de caminos ×4; Fase B archivo a teléfono apagado ×2; «Agregar» al
   instante ×2; S1 sincronía radio LENTA ×2 → esperar hechos, no segundos (regla 4), un paquete cada una.
2. **Orden de documentos** (secciones C, D, E, F del archivo de soluciones), sin APK, en tandas por tema.
3. **A1 pausa Bluetooth 2→5→10 min** (decisión del dueño 28-11 que el código no cumple: `LinkConf.kt:71`): paquete con APK.
4. **Decisiones [TÚ] (A2 A3 A6 A7 A8 B10 C2 C3 C4 D10):** el «Ok» acepta mis recomendaciones como dirección; antes de PUBLICAR algo
   (política/ficha A3, subdominio A6) o tocar seguridad (A7) se le enseña el texto. C2 necesita que el dueño diga qué hizo en Play.
5. Lo que seguía: R0–R4 (R0 = B10), E1 CI en 8 máquinas, P3/P1/P4/P5 de `docs/parches/diag3264_P1-P5.md`, Grupos (c) (llaves solo
   para el grupo, nunca contactos; cierra S-2), Q5 relé entero, Fila (a)–(d), resúmenes 3260 (`git show 547704d:TRASPASO.md`).
## Esperando al dueño
- C2: qué hizo ya en Play (para reescribir TABLERO §1). Estándar (b) memoria vieja; (d) emulador en CI.

## Cuidado
- **Dueño 10-12, plan hasta el reinicio semanal (dom 13-12 02:00 México):** terminar método + orden de documentos (Cola 0–2) y luego
  SOLO pendientes chicos/medianos; probar la forma nueva de trabajar. Lo pesado, tras el reinicio. Comercial: solo documentos.
- **Límite SEMANAL en aviso** (`rate_limit_info` seven_day «allowed_warning» a las 00:20): lo chico primero.
- **Dueño 10-12, ESTANDAR §4.0:** decidir por usuario → su seguridad → robustez → funcionalidad; «fácil/así está hoy» NO es criterio.
- **Dueño 10-12:** quiere SOLUCIONES con cada problema, no solo el problema. Respuestas cortas.
- **Dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth. «Para y abre sesión» = obedecer YA.
- `zona.js` no tiene `--help` (corre las pruebas) · el gancho Bash niega comandos que CONTENGAN el texto de build:web (usar script).
