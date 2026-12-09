# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 00:45 México · por «Coordinadora memoria traspaso» (cerrada al pasar 200 000 tokens).

## Ahora
- Última APK verde: **3248** (08-12 07:26). 3249 y 3250 rojas.
- **En curso:** «APK única: puente + juegos + seguridad + diagnósticos + fondo» (sesión `session_011rdCWUyMcuy52JZSiRAhFU`, rama
  `apk-unica-0912`, aún en `b963946` en GitHub). Tiene el **candado**. Corría su zona (365 pruebas); al acabar: push, `candado.js soltar`,
  APK de prueba a mano y escribe aquí su resultado. *(Si sigue igual: `git ls-remote` y `candado.js`.)*
- Estándar **v2** (`docs/REVISION.md`) = **dirección fija** (dueño 09-12). La «APK única» termina con la v1 (empezó antes); la v2
  rige desde la APK siguiente. Fijo definitivo: H0–H3 en NEXOCHAT + una semana con 0 rojos y mediana ≤ 2 h.

## Cola (en orden; una sesión de trabajo los lleva uno por uno)
1. **Publicar la APK única:** sesión nueva sobre `apk-unica-0912` → `candado.js tomar` → NOVEDADES → `prepush.js` completo → `subir.js`
   → CI vigilado. Al juntar: pasar su TRASPASO de ESTADO.md a este archivo y dejar en ESTADO.md solo un enlace aquí.
2. **Documentos (dueño 09-12: ANTES de H0–H3; ~1 h, [skip ci]):** INDICE/AREAS al día con «Orden de trabajo» (3 grupos + costo);
   cada pendiente [sin dueño]/[dueño: …]; traspaso único en ESTANDAR/INDICE; ESTADO.md → enlace aquí; juntar `docs/ESPERAS_CAMINOS.md`
   (rama `ccr-400ad4c0-bnxadq`, f917854); viejos a historia; diagnóstico S24 c283 (3248) y resumen_diario nx0g6ef54e al privado.
3. **H0 (~20 min):** B5 no funciona en modo automático (el «ask» se aprueba solo). `gancho_edit.js`/`gancho_bash.js`: en modo auto →
   **negar** archivos guardados; el dueño cambia la sesión al modo que pregunta para aprobar. Pedirle ese cambio de modo para aplicarlo.
   Con H0: `git apply docs/parches/gancho_b1_privado.patch` (B1 fuera del privado; **autorizado 09-12**, 38/38) y borrar el parche.
4. **H1** CI de revisión en `rev/*` · **H2** pruebas que esperan segundos (S1 radio LENTA, internet prestado ≤ 15 s, 3193…) ·
   **H3** B9 reloj + B10 contexto. Detalle: `docs/REVISION.md` «Implementación».
5. **Huecos del estándar (dueño 09-12, tras H0–H3):** (a) una sola fuente de reglas: REVISION = cómo, ESTANDAR = porqués, sin
   duplicar en CLAUDE/memoria; (b) limpiar memoria vieja (coordinadora, traspasos): lista al dueño para que autorice; (c) vuelta atrás:
   marcar estable cada APK que el dueño confirme + regla de revertir NEXOCHAT; (d) prueba en teléfono: emulador en el CI o 3 pruebas
   fijas sí/no por APK; (e) **H4** `tests/sim/traspaso.js`: lo vivo (APK verde, CI, candado, ramas) + indicadores; (f) candado caduca
   a ~30 min sin refrescar (hoy 2 h).
6. Botón ↓ del chat: `_setupJumpButton` busca `#nexo-stream` (no existe); enlazarlo a `#messages-container` con la marca `_nxAway`.
7. Parche a quitar: «espera de calma» de `src/ui/llegadas.js` (adivina con tiempo); raíz: `_handlePayload` guarda fuera de `_payloadChain`.

## Esperando al dueño
- Para H0: cambiar la sesión al modo que pregunta cuando se le pida.

## Cuidado
- El gancho niega todo comando cuyo texto diga `build:web` (usar Edit/Write). Commit y push a NEXOCHAT en comandos separados (B2).
