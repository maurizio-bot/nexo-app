# Huecos por los que las reglas no se cumplen (11-12 16:00, sesión «Revisión de cumplimiento de reglas»)

**Encargo del dueño (11-12 16:00):** revisar los documentos, hablar con la revisora y el ejecutor, hallar los huecos por los que las
reglas no se cumplen y cerrarlos para que **se cumplan y se ejecuten siempre**; plan acordado con la revisora → implementado → el
ejecutor lo aplica. Complementa (no repite) A–I de `apk_9h_raiz_11-12.md` y K1–K10 de `huecos_flujo_11-12.md`.

## Lo medido a las 16:00 (GitHub + get_session)
- **Nada de A–I (aprobados 14:15), K1–K10 ni C1–C7 de REVISORA está aplicado:** `candado.js` sigue con `CADUCA_H = 2` (K7),
  `gancho_sesiones.js` busca «Sigue» (K8), REVISION.md:158 sigue diciendo «se para» (K2), no existe `tests/sim/es_app.js` (B),
  `gancho_revisora.js` no está registrado y la rama `claude/candado-revisora-11-12` no existe en el remoto (solo el `.patch`).
- Las **tres sesiones corren en modo «auto»**: B5 (bloqueos) se niega ahí por H0 → nadie puede aplicar los arreglos de bloqueos.
- El ejecutor está a **268 000 tokens** (regla: cerrar a ~200 000) y encadenó G tras #3305.
- Candado refrescado por última vez 15:19; el ejecutor siguió trabajando hasta 16:00 sin refrescarlo.

## Huecos nuevos (L) — la causa de que los anteriores sigan en papel
| # | Hueco | Cierre forzado |
|---|---|---|
| L1 | **Lo aprobado no se aplica.** Cada arreglo de bloqueos queda en un `.md`, entra a la Cola detrás de la app y exige modo Default, que nadie agenda: A–I lleva 1 h 45 min aprobado y sin aplicar; C1–C7 desde la mañana. | (1) **Un solo parche consolidado «reglas v3»** (A–I + K1–K10 + C1–C7 + L) con sus pruebas, que entra con `git apply` + `ganchos.test.js` verde. (2) **Registro `docs/parches/APROBADOS.json`** (parche, fecha de aprobación, estado). (3) `gancho_silencio.js UserPromptSubmit`: si hay un parche de bloqueos aprobado sin aplicar, en cuanto el dueño escribe le inyecta al ejecutor «pídele YA al dueño pasar a Default para aplicar X» (el único momento en que se puede). (4) La revisora reporta su edad en cada vuelta. |
| L2 | **Las reglas viven en 6 sitios y se contradicen** (REVISION «se para» vs K2; `apk_9h` «revisora cada 30 min» vs REVISORA ≤ 10; los `docs/parches/*.md` funcionan como reglas sin estar en REVISION). | Al aplicar «reglas v3», cada regla pasa a REVISION.md (tabla B) y el `.md` del parche queda «APLICADO → Bxx». Prueba `reglas_coherencia.test.js`: falla si REVISION/REVISORA/CLAUDE.md contienen frases prohibidas («se para», «cada 30 min») o si un parche de APROBADOS.json «aplicado» no tiene su Bxx. |
| L3 | **B10 (cerrar a 200 000) tiene salida infinita:** «al terminar el paquete en curso», y el paquete se encadena (268 000 hoy). | Pasados 200 000: `gancho_bash.js` niega empezar trabajo nuevo (`candado.js tomar`, `git worktree add`, `git checkout -b`, `subir.js revisar` de otra rama) y `gancho_stop.js` frena **siempre** (no una vez) pasados 230 000 hasta que esta sesión haya escrito el TRASPASO. |
| L4 | **Todo freno de Stop se salta cerrando dos veces** (`stop_hook_active`); K1 solo lo cubre para B22. | El 2.º cierre deja pasar (no atrapar la sesión) pero apunta el salto en `builds/saltos.log`, y el siguiente `SessionStart`/`UserPromptSubmit` lo muestra; la revisora lo ve como parada (K3) y despierta. |
| L5 | **Límite de linaje (8 `create_session` encadenados)** deja sin `send_later` ni `create_session` a la última sesión (14:20). | Si `send_later` se niega: `send_message` a la revisora en ese mismo turno para que programe el aviso del CI (H3). Relevo: lo crea la sesión de menor linaje (la revisora o el dueño), nunca una cadena más. |
| L6 | **Sesiones abiertas por el dueño sin rol claro** («Información del ejecutor actual» se volvió ejecutor sin «Sigue»; esta misma). | Rol = candado (ejecutor) · `.claude/rol_revisora` (revisora) · ninguno = plática/diagnóstico: `gancho_edit.js` niega editar código sin candado (verificar que ya lo hace) y K8 identifica al ejecutor por el candado. |
| L7 | **Candado no se refresca con el trabajo normal** (15:19 → 16:00). | = K7: refrescar en cada commit y cierre de turno; caduca a 45 min. |
| L8 | **La revisora no tiene ganchos propios activos** (C1–C7 en papel): sus reglas dependen de que se acuerde, igual que antes. | Entra en «reglas v3» (registro de `gancho_revisora.js` en Stop + `.claude/rol_revisora` en `.gitignore`). |

## Plan (acordar con la revisora)
1. Esta sesión escribe «reglas v3» como parche en `claude/busy-newton-yk8v02` (`docs/parches/reglas_v3_11-12.patch`), con roja antes /
   verde de cada bloqueo en `ganchos.test.js`, `git apply --check` limpio sobre NEXOCHAT.
2. La revisora lo revisa contra A–I/K/C (lo que falte o choque) sin dejar de dar sus vueltas.
3. El ejecutor (el del relevo si el actual cierra por contexto) lo aplica **en una sola sentada en modo Default con el dueño**:
   `git apply`, `ganchos.test.js` verde, commit `[skip ci]` a NEXOCHAT; vuelve a «auto» y sigue con la Cola.
