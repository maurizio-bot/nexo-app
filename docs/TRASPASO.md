# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVy session_011rdCWXhKo6pCAFJKYjtojv, sale 21-12 22:20 UTC, ~175k)
- hechas: S-19 APK 3613 · S-16b APK 3621 · reglas de PRUEBAS del dueño en PROMPT_EJECUTOR.md
- en vuelo 1: S-21 (advrafaga 3203) · claude/s21-advrafaga b4b656a · rev/b4b656a run 50912079676 corriendo, turno mío · verde → `subir.js publicar b4b656a`; rojo → paso 6
- en vuelo 2: S-15 · claude/s15-fenix-cuadre f65e388 · rev/f65e388 ROJO solo por advrafaga (S-21) · tras publicar S-21: merge NEXOCHAT, bloque de NOVEDADES propio («Sin cambios visibles» + qué mejora), rev/*
- S-20: arreglo de la prueba ya en NEXOCHAT; para cerrarla: roja determinista, varias corridas y buscar el mismo defecto en otras pruebas
- después, en este orden: S-13 (radiollamada, parte L), S-22 (volverlinea), S-25 (descripciones de APK; F ya arregló la explicación de NOVEDADES), S-21b, S-7, V-3, S-14
- avisos de APK y cierre de rojas: coordinación session_011rdCWV2zPb21tmDd2RbydL (número + cobertura de 12 + enlace; app o prueba, causa, cómo se comprobó, si se nota); al dueño solo el número
- bloqueos: ninguno. La zona local va de una en una y puede tardar ~8 min: en segundo plano y sin tope corto. La cola se edita desde un worktree de NEXOCHAT
## F (F9-21dic session_011rdCWTSpJKiR5X8vKXXemN, releva 22-12 01:02 UTC al tope de contexto, ~150k propios; turno de publicar suelto, lo toma coordinación para los textos a Nexbeat)
- En vuelo 1: F-BTSINRED-a · claude/fbtsinred-a · rev/7d20f89 run 50936240996 ROJO (colacruzada.js ✗✗ en parte 10, sin analizar; parte 5 fue red del CI) · siguiente: causa de colacruzada por subagente (`bash tools/ci_fallos.sh 50936240996`), arreglo con su roja en commit nuevo, `subir.js revisar`.
- En vuelo 2: F-ROTID · claude/frotid-initialized 993079b (arreglo hecho, verde local) · rev/be080bc ROJO solo por gcp2p (ya arreglada, F-GCP2P). Tras publicar -a: merge NEXOCHAT en la rama (NOVEDADES: su bloque y el anterior al historial con su número) y `subir.js revisar`. La guarda de relanzar no se toca ni se mete relleno.
- Siguiente: F-BTSINRED-b (rama desde NEXOCHAT ya con -a publicada; detector: net_link.js:242 noNetStep/_noNetSt.since ≥ 12 s con Wi-Fi, _realOpenCount()===0 y relayUrls().length>0; engancharlo en ble_connections._sinInternet) → -c (nativo; números de despertares a coordinación ANTES de publicar) → F-ROTID2 → F-GRANDE → F-17 → F-18.
- Hechas hoy: F-GCP2P (solo prueba, NEXOCHAT 98af80b). F-NEXBEAT NO es de F (lo hace coordinación).
- Al cerrar cada una y al publicar: una línea a coordinación (session_011rdCWV2zPb21tmDd2RbydL).
- Práctica: zona.js <prueba>.js tarda 3–7 min, en segundo plano y de UNA en una (dos a la vez comparten builds/wip). El aviso nexo:net:change sale ANTES de que net_relays apunte _noNet. A escala del calendario, contar vueltas por el registro «Auto-scan pedido», no por startScan. La cola se edita en un worktree de NEXOCHAT con pull --rebase antes.
