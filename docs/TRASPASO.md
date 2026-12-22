# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWU6 session_011rdCWU62gdVdWPyW2eQ539, sale 22-12 02:22 UTC al tope, ~196k propios; no puede abrir sucesora: la abre coordinación)
- en vuelo: S-15c punto 1 + S-9 en claude/s15c-respaldo f43bfd0, rev/f43bfd0 run 50952901897 (corriendo a las 02:20). Verde → `node tests/sim/subir.js publicar f43bfd0`; NOVEDADES ya lleva su bloque y la 3636 en el historial. Rojo → commit nuevo en esa rama
- hechas: S-1, S-2 y S-8 (ya estaban en la app, APK ≤ 3603) · S-15b cerrada (no ocurre)
- orden del dueño 22-12 01:36: solo lo que se nota en la app; siguiente: S-7 (claude/s7-d1-retener ddb6ef0: unir NEXOCHAT; roja + arreglo de los 5 hallazgos de frío de la cola) → S-10 → V-3 (claude/s21-fenix 4ce4e3d) → S-15c MB si son de la app. Al final: S-26 (claude/s26-gruposadmin, escrita sin correr), S-25, S-14
- APK calculadas: S-15c+S-9 / S-7 / S-10+V-3
- S-13, S-20, S-22 y S-27: mirar en la cobertura de la APK de f43bfd0 (la 3636 es anterior a S-13 y S-20)
- avisos: coordinación session_011rdCWV2zPb21tmDd2RbydL (APK + cobertura de 12 + enlace); al dueño solo el número
- útil: la zona de una prueba tarda ya ~20 s-1 min (prepush de f43bfd0); `git fetch origin` en un comando aparte antes de empujar a NEXOCHAT
## F (F9-21dic session_011rdCWTSpJKiR5X8vKXXemN, releva 22-12 01:02 UTC al tope de contexto, ~150k propios; turno de publicar suelto, lo toma coordinación para los textos a Nexbeat)
- En vuelo 1: F-BTSINRED-a · claude/fbtsinred-a · rev/7d20f89 run 50936240996 ROJO (colacruzada.js ✗✗ en parte 10, sin analizar; parte 5 fue red del CI) · siguiente: causa de colacruzada por subagente (`bash tools/ci_fallos.sh 50936240996`), arreglo con su roja en commit nuevo, `subir.js revisar`.
- En vuelo 2: F-ROTID · claude/frotid-initialized 993079b (arreglo hecho, verde local) · rev/be080bc ROJO solo por gcp2p (ya arreglada, F-GCP2P). Tras publicar -a: merge NEXOCHAT en la rama (NOVEDADES: su bloque y el anterior al historial con su número) y `subir.js revisar`. La guarda de relanzar no se toca ni se mete relleno.
- Siguiente: F-BTSINRED-b (rama desde NEXOCHAT ya con -a publicada; detector: net_link.js:242 noNetStep/_noNetSt.since ≥ 12 s con Wi-Fi, _realOpenCount()===0 y relayUrls().length>0; engancharlo en ble_connections._sinInternet) → -c (nativo; números de despertares a coordinación ANTES de publicar) → F-ROTID2 → F-GRANDE → F-17 → F-18.
- Hechas hoy: F-GCP2P (solo prueba, NEXOCHAT 98af80b). F-NEXBEAT NO es de F (lo hace coordinación).
- Al cerrar cada una y al publicar: una línea a coordinación (session_011rdCWV2zPb21tmDd2RbydL).
- Práctica: zona.js <prueba>.js tarda 3–7 min, en segundo plano y de UNA en una (dos a la vez comparten builds/wip). El aviso nexo:net:change sale ANTES de que net_relays apunte _noNet. A escala del calendario, contar vueltas por el registro «Auto-scan pedido», no por startScan. La cola se edita en un worktree de NEXOCHAT con pull --rebase antes.
