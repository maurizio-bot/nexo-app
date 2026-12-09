# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 01:45 México · por `session_011rdCWW9KfjpmzE7qAQUi1n` (documentos; sin candado; cerrada por tokens).
## Ahora
- Última APK verde: **3248** (08-12 07:26). 3249 y 3250 rojas. Sesiones abiertas: solo «APK única» (las demás archivadas 09-12).
- **APK única LISTA PARA REVISIÓN** (09-12 ~02:15 México, `session_011rdCWUyMcuy52JZSiRAhFU`, candado SUELTO): rama `apk-unica-0912` en
  `32027f3` (= `93bb713`, zona verde 365, + fusión de NEXOCHAT solo docs). Lleva: puente CI 3250 + juegos, seguridad 3248 + paquete 4,
  puntajes, C2, diag. nx1e50c95d y nx126df3f4 (Kotlin), puerta de llegadas, fondo confirmado, B1 fuera del privado, NOVEDADES (495 car.).
  Falta: `prepush.js` completo → `subir.js` → CI vigilado. Detalle y rojas: TRASPASO de ESTADO.md de esa rama. Parches: «calma» de
  `llegadas.js` (de raíz: la cola espera el guardado) y `btcopias` C4 a 12 s (protocolo 2 por MTU 23; de raíz: acuses compactos).
- Documentos HECHOS (b897154): «Orden de trabajo» en `docs/AREAS.md` con [sin dueño]/[dueño]; traspaso único en ESTANDAR e INDICE.

## Cola (en orden; una sesión de trabajo los lleva uno por uno)
1. **Publicar la APK única** (si su sesión no lo hace): sesión nueva sobre `apk-unica-0912` → `candado.js tomar` → NOVEDADES →
   `prepush.js` completo → `subir.js` → CI vigilado. Al juntar: pasar su TRASPASO de ESTADO.md a este archivo, ESTADO.md queda solo con
   un enlace aquí y su bloque viejo a `docs/historial/ESTADO_traspaso_hasta_2026-12-09.md` (no se hizo antes para no chocar con esa rama).
2. **iPhone Fase 0 — YA (dueño 09-12), sin Mac:** `docs/AREAS.md` «Orden de trabajo» (0); privado `negocio/IOS_PROPUESTA.md` §5.
3. **H0 (~20 min):** B5 no funciona en modo automático (el «ask» se aprueba solo). `gancho_edit.js`/`gancho_bash.js`: en modo auto →
   **negar** archivos guardados; el dueño cambia la sesión al modo que pregunta para aprobar. Pedirle ese cambio de modo para aplicarlo.
   Con H0: `git apply docs/parches/gancho_b1_privado.patch` (B1 fuera del privado; **autorizado 09-12**, 38/38) y borrar el parche.
   **Tras H0:** guardar en el privado el diagnóstico S24 c283 (3248, 08-12 20:48, lan→ble correcto) y el resumen_diario nx0g6ef54e
   (B1 los bloqueaba; los datos vienen por el canal de `docs/DIAGNOSTICO.md`).
4. **H1** CI de revisión en `rev/*` · **H2** pruebas que esperan segundos (S1 radio LENTA, internet prestado ≤ 15 s, 3193…) ·
   **H3** B9 reloj + B10 contexto. Detalle: `docs/REVISION.md` «Implementación».
5. **Orden de trabajo de `docs/AREAS.md`:** (a) botón ↓ del chat, círculo en vez de «Conectando…», quitar la «espera de calma» de
   `llegadas.js` de raíz, 1.ª llamada BT que no conecta en 12 s; luego (b): esperas por hechos, gemelo Kotlin, huecos del estándar
   (a, c, e, f de la lista del 09-12: una fuente de reglas, marcar estables + revertir, H4 `traspaso.js`, candado a 30 min), F1.

## Esperando al dueño
- Para H0: cambiar la sesión al modo que pregunta. iPhone: cuenta Apple Developer (99 USD/año) para TestFlight (Fase 0 no la pide).
- Huecos del estándar: (b) autorizar la lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas sí/no por APK.
- Plan de la semana (AREAS «Orden de trabajo» b) propuesto, no aprobado; los demás [dueño: …] están en AREAS.

## Cuidado
- El gancho niega todo comando cuyo texto diga `build:web` (usar Edit/Write). Commit y push a NEXOCHAT en comandos separados (B2).
- Mientras otra sesión tenga el candado, esta no toca código: solo docs `[skip ci]`, diagnóstico o plática.
