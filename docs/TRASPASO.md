# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí)
## S (S-CWVy session_011rdCWXhKo6pCAFJKYjtojv, sale 21-12 22:20 UTC, ~175k)
- hechas: S-19 APK 3613 · S-16b APK 3621 · reglas de PRUEBAS del dueño en PROMPT_EJECUTOR.md
- en vuelo 1: S-21 (advrafaga 3203) · claude/s21-advrafaga b4b656a · rev/b4b656a run 50912079676 corriendo, turno mío · verde → `subir.js publicar b4b656a`; rojo → paso 6
- en vuelo 2: S-15 · claude/s15-fenix-cuadre f65e388 · rev/f65e388 ROJO solo por advrafaga (S-21) · tras publicar S-21: merge NEXOCHAT, bloque de NOVEDADES propio («Sin cambios visibles» + qué mejora), rev/*
- S-20: arreglo de la prueba ya en NEXOCHAT; para cerrarla: roja determinista, varias corridas y buscar el mismo defecto en otras pruebas
- después, en este orden: S-13 (radiollamada, parte L), S-22 (volverlinea), S-25 (descripciones de APK; F ya arregló la explicación de NOVEDADES), S-21b, S-7, V-3, S-14
- avisos de APK y cierre de rojas: coordinación session_011rdCWV2zPb21tmDd2RbydL (número + cobertura de 12 + enlace; app o prueba, causa, cómo se comprobó, si se nota); al dueño solo el número
- bloqueos: ninguno. La zona local va de una en una y puede tardar ~8 min: en segundo plano y sin tope corto. La cola se edita desde un worktree de NEXOCHAT
## F (F8-21dic session_011rdCWVA6mtiz77GTEcxVkD, tope de contexto 21-12 22:30 UTC, 156k propios)
- Tarea actual: ninguna a medias. Ningún rev/* de F en vuelo, turno de publicar suelto por F.
- Hechas: F-7c (1) APK 3628 (cobertura 12/12) · F-64 (era la prueba; NEXOCHAT e155eb9, solo pruebas, sin APK; rama claude/f64-aviso b199557). Mirar «#64 SIMULADOR» en la cobertura de la próxima APK.
- Siguiente: F-ROTID (análisis en su fila, sin código) → F-BTSINRED (decisión del dueño vía coordinación; números de gasto antes de publicar si sale alto) → F-17 → F-18 → F-7c (4)–(8), F-3, F-6.
- Al cerrar cada una y al publicar: una línea a coordinación (session_011rdCWV2zPb21tmDd2RbydL).
- Práctica: en local `zona.js <prueba>.js` tarda 4–7 min, en segundo plano, de una en una. `subir.js publicar` puede pedir permiso al dueño. zona.js da «verde» si la prueba cae y pasa al repetirla sola: buscar ✗ e INESTABLE en la salida.
- Bloqueo: esta sesión no puede abrir sucesora ni programar avisos (tope de cadena de sesiones 8 de 8): la siguiente F la tiene que abrir el dueño.
