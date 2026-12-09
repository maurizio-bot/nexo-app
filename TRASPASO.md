# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 04:40 México · por `session_011rdCWUhHUqd3iPLihFUVgD` («Sigue»; cerrada por tokens; **candado SUELTO**).

## Ahora
- Última APK verde: **3251** (09-12 04:26) = la APK única (puente, juegos, seguridad, diagnósticos, fondo). ESTADO.md ya solo enlaza aquí.
- **H0 + H1 hechos** (permiso explícito del dueño 09-12), rama `ccr-f41ec63f-isp52m` en `4cdf6bf`, **en revisión** en `rev/4cdf6bf`
  (CI #3252, primera revisión del camino v2). En verde → `node tests/sim/subir.js publicar`: el CI de NEXOCHAT debe decir «SELLO v2»
  y saltarse las pruebas (primera prueba real de la consulta por la API; si falla en «sello», publicar con el respaldo v1:
  `prepush.js` + `subir.js` sin argumento, y arreglar `sello_ci.js`).
- H0: en modo automático tocar los bloqueos (B5) se NIEGA; para cambiarlos, el dueño pasa la sesión a «Default».

## Cola (en orden; una sesión de trabajo los lleva uno por uno)
1. **Publicar H0/H1** (arriba): `candado.js tomar` → esperar el CI #3252 (`gh api …/runs?branch=rev/4cdf6bf`) → verde:
   `git checkout ccr-f41ec63f-isp52m` y `subir.js publicar` → `send_later` + `ci_aviso.js`. Rojo: arreglo de raíz o revertir.
   Docs al salir verde: en `docs/AREAS.md` pasar «Ya hecho, sale con la APK única» a «En prueba» (APK 3251).
2. **Tras H0:** guardar en el privado el diagnóstico S24 c283 (3248, 08-12 20:48, lan→ble correcto) y el resumen_diario nx0g6ef54e
   (los datos vienen por el canal de `docs/DIAGNOSTICO.md`). El parche B1 del privado ya entró con la 3251.
3. **H2** pruebas que esperan segundos (S1 radio LENTA, internet prestado ≤ 15 s, 3193 datos móviles, MODO CONCIERTO: falló 1 vez con
   carga en el prepush del 09-12 y no se reprodujo con 4 a la vez) · **H3** B9 reloj + B10 contexto (tocan bloqueos: modo «Default»).
   Detalle: `docs/REVISION.md` «Implementación».
4. **Orden de trabajo de `docs/AREAS.md`:** (a) botón ↓ del chat, círculo en vez de «Conectando…», quitar la «espera de calma» de
   `llegadas.js` de raíz (la cola espera el guardado), 1.ª llamada BT que no conecta en 12 s, `btcopias` C4 de raíz (acuses compactos);
   luego (b): esperas por hechos, gemelo Kotlin, huecos del estándar (a, c, e, f del 09-12), F1.
- Queda de la APK única: revisar en DOC2 #3 (privado) que el enlace ahora es solicitud.

## Esperando al dueño
- Grupos: al aceptar un grupo se agregan las tarjetas de los miembros sin que ellos acepten (existente): ¿se cambia?
- Huecos del estándar: (b) autorizar la lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas sí/no por APK.
- Plan de la semana (AREAS «Orden de trabajo» b) propuesto, no aprobado; los demás [dueño: …] están en AREAS.

## Cuidado
- El gancho niega todo comando cuyo texto diga `build:web` (usar Edit/Write). Commit y push a NEXOCHAT en comandos separados (B2).
- Mientras otra sesión tenga el candado, esta no toca código: solo docs `[skip ci]`, diagnóstico o plática.
- Sesión «Encriptación de aplicación» sigue abierta a propósito: su hija «iPhone — Etapa 1» trabaja y le avisa al terminar.
