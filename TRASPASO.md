# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 01:45 México · por `session_011rdCWW9KfjpmzE7qAQUi1n` (documentos; sin candado; cerrada por tokens).

## Ahora
- Última APK verde: **3248** (08-12 07:26). 3249 y 3250 rojas. Sesiones abiertas: solo «APK única» (las demás archivadas 09-12).
- **En curso:** «APK única» (`session_011rdCWUyMcuy52JZSiRAhFU`, rama `apk-unica-0912` en `b963946`) con el **candado** (último refresco
  01:30). **La sesión que lea esto es la que vigila la APK única:** esperar el HECHO (candado soltado o rama/NEXOCHAT movidos; espera en
  segundo plano con `until … candado.js …; sleep 60`). Si esa sesión subió y su CI corre → vigilarlo (`send_later` + `ci_aviso.js`); si
  soltó sin subir, o el candado caducó (2 h sin refresco) y la sesión está cerrada → Cola 1 (tomar el candado y publicarla).
- Documentos HECHOS (b897154): «Orden de trabajo» en `docs/AREAS.md` con [sin dueño]/[dueño]; traspaso único en ESTANDAR e INDICE.

## Cola (en orden; una sesión de trabajo los lleva uno por uno)
1. **Publicar la APK única** (si su sesión no lo hace): sesión nueva sobre `apk-unica-0912` → `candado.js tomar` → NOVEDADES →
   `prepush.js` completo → `subir.js` → CI vigilado. Al juntar: pasar su TRASPASO de ESTADO.md a este archivo, ESTADO.md queda solo con
   un enlace aquí y su bloque viejo a `docs/historial/ESTADO_traspaso_hasta_2026-12-09.md` (no se hizo antes para no chocar con esa rama).
2. **H0 (~20 min):** B5 no funciona en modo automático (el «ask» se aprueba solo). `gancho_edit.js`/`gancho_bash.js`: en modo auto →
   **negar** archivos guardados; el dueño cambia la sesión al modo que pregunta para aprobar. Pedirle ese cambio de modo para aplicarlo.
   Con H0: `git apply docs/parches/gancho_b1_privado.patch` (B1 fuera del privado; **autorizado 09-12**, 38/38) y borrar el parche.
   **Tras H0:** guardar en el privado el diagnóstico S24 c283 (3248, 08-12 20:48, lan→ble correcto) y el resumen_diario nx0g6ef54e
   (B1 los bloqueaba; los datos vienen por el canal de `docs/DIAGNOSTICO.md`).
3. **H1** CI de revisión en `rev/*` · **H2** pruebas que esperan segundos (S1 radio LENTA, internet prestado ≤ 15 s, 3193…) ·
   **H3** B9 reloj + B10 contexto. Detalle: `docs/REVISION.md` «Implementación».
4. **Orden de trabajo de `docs/AREAS.md`:** (a) botón ↓ del chat, círculo en vez de «Conectando…», quitar la «espera de calma» de
   `llegadas.js` de raíz, 1.ª llamada BT que no conecta en 12 s; luego (b): esperas por hechos, gemelo Kotlin, huecos del estándar
   (a, c, e, f de la lista del 09-12: una fuente de reglas, marcar estables + revertir, H4 `traspaso.js`, candado a 30 min), F1.

## Esperando al dueño
- Para H0: cambiar la sesión al modo que pregunta cuando se le pida.
- Huecos del estándar: (b) autorizar la lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas sí/no por APK.
- Plan de la semana (AREAS «Orden de trabajo» b) propuesto, no aprobado; los demás [dueño: …] están en AREAS.

## Cuidado
- El gancho niega todo comando cuyo texto diga `build:web` (usar Edit/Write). Commit y push a NEXOCHAT en comandos separados (B2).
- Mientras otra sesión tenga el candado, esta no toca código: solo docs `[skip ci]`, diagnóstico o plática.
