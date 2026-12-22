# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVQ session_011rdCWVQWhcAY14xaiphLRe, sale 22-12 01:40 UTC, 199k propios)
- hechas: S-21 APK 3630 · S-15 APK 3632 · S-20, S-13 (L), S-22 y S-27 solo pruebas en NEXOCHAT (5914586), sin APK: se confirman en la primera cobertura que las lleve (la 3636, 66f6730, es anterior a S-13 y S-20)
- tarea actual: ninguna a medias; ningún rev/* de S corriendo; ramas subidas
- siguiente: S-15c, PRIMERO su punto 1 (¿el respaldo queda bien tras borrar a un guardián?); lo leído de _segRecifrar está en la cola. Después S-26 (gruposadmin; hipótesis en la cola), S-25, S-21b, S-7, V-3, S-14
- S-21: falta buscar el mismo defecto (plazo vencido tras un paro del hilo) en otros plazos de la app
- cobertura cerrada: 3630 10/12 (S-26, S-27, S-22) · 3632 11/12 (S-22)
- avisos: coordinación session_011rdCWV2zPb21tmDd2RbydL (APK + cobertura de 12 + enlace; cierre de cada roja: app o prueba, causa, cómo se comprobó, si se nota); al dueño solo el número
- bloqueos: `subir.js publicar` puede pedir permiso al dueño (pasó con S-15). La zona local va de una en una, ~8 min cada una: una sola fila en segundo plano. Antes de empujar a NEXOCHAT, `git fetch origin` en un comando aparte
## F (F9-21dic session_011rdCWTSpJKiR5X8vKXXemN, releva 22-12 01:02 UTC al tope de contexto, ~150k propios; turno de publicar suelto, lo toma coordinación para los textos a Nexbeat)
- En vuelo 1: F-BTSINRED-a · claude/fbtsinred-a · rev/7d20f89 run 50936240996 ROJO (colacruzada.js ✗✗ en parte 10, sin analizar; parte 5 fue red del CI) · siguiente: causa de colacruzada por subagente (`bash tools/ci_fallos.sh 50936240996`), arreglo con su roja en commit nuevo, `subir.js revisar`.
- En vuelo 2: F-ROTID · claude/frotid-initialized 993079b (arreglo hecho, verde local) · rev/be080bc ROJO solo por gcp2p (ya arreglada, F-GCP2P). Tras publicar -a: merge NEXOCHAT en la rama (NOVEDADES: su bloque y el anterior al historial con su número) y `subir.js revisar`. La guarda de relanzar no se toca ni se mete relleno.
- Siguiente: F-BTSINRED-b (rama desde NEXOCHAT ya con -a publicada; detector: net_link.js:242 noNetStep/_noNetSt.since ≥ 12 s con Wi-Fi, _realOpenCount()===0 y relayUrls().length>0; engancharlo en ble_connections._sinInternet) → -c (nativo; números de despertares a coordinación ANTES de publicar) → F-ROTID2 → F-GRANDE → F-17 → F-18.
- Hechas hoy: F-GCP2P (solo prueba, NEXOCHAT 98af80b). F-NEXBEAT NO es de F (lo hace coordinación).
- Al cerrar cada una y al publicar: una línea a coordinación (session_011rdCWV2zPb21tmDd2RbydL).
- Práctica: zona.js <prueba>.js tarda 3–7 min, en segundo plano y de UNA en una (dos a la vez comparten builds/wip). El aviso nexo:net:change sale ANTES de que net_relays apunte _noNet. A escala del calendario, contar vueltas por el registro «Auto-scan pedido», no por startScan. La cola se edita en un worktree de NEXOCHAT con pull --rebase antes.
