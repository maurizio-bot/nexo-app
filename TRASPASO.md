# TRASPASO — lo único que se lee al empezar

**ALTO (coordinador 13-12 07:11, APROBACIONES 090263d): nada del puente se sube hasta que él APRUEBE los CAMBIOS ya hechos.**
> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 09:12 México · por `session_011rdCWVbErxYetXjRzpE1y7` (8/8 del linaje: el relevo lo crea la revisora).
Revisora: `session_011rdCWU9n9ce6b1qi6TvWWw` (rama + sha antes de cada `subir.js revisar`/`publicar`; antes, leer `docs/APROBACIONES.md`).
## Ahora
- **CAMBIOS del puente HECHOS (06:52, 07:10 y 08:42), esperando APROBADO del coordinador:** rama `claude/puente-cambios-1797169918`
  = **f88af55** (revisora de acuerdo con 4a844b1; f88af55 = los 3 de 08:42: con llave solo puentes mv 2 y la fila nombra al puente
  viejo, ventana anti-repetición SRTP GM_WIN 128, vídeo por puente fuera de alcance). gcpuente9 verde P1–P15 + C1–C11 (rojas antes).
  Diseño en `docs/PUENTE_LLAMADA.md` y `docs/investigacion/puente_llamada.md`. Al APROBADO: NOVEDADES → `subir.js revisar` → publicar.
  El coordinador terminó su sesión: sus decisiones salen en `docs/APROBACIONES.md`; al coordinador solo vía la revisora.
- **APK 3341 verde** (etapa 2, publicada sin leer los CAMBIOS 07:10; no se revierte, los CAMBIOS la corrigen).
- `unirllamada.js` en local pide la carpeta de build (argv[2]): solo la corre el CI; gcall/gcnoanswer/gcpuente/gcupgrade/gruposaudit verdes.
## Cola
1. Subir los CAMBIOS del puente (f88af55, ya con los 3 de 08:42 y C10–C11) en cuanto haya APROBADO; si pide más, en la misma rama.
2. Etapa 3 del puente (rama `claude/puente9c-1797166254` = 9d32304c) tras SU aprobado; rebasar sobre los CAMBIOS (formato v2) y su
   tope Bluetooth = el dinámico por pérdidas de los CAMBIOS (no 5 fijo).
3. **D1 resto (ANOM y T):** diseño (revisora de acuerdo + tope por tipo/contacto 5 min y umbrales en foco.js) espera APROBADO. Prueba
   roja lista: rama `claude/d1-anom-t-1797173863` = b89fbe9, `tests/sim/diaganom.js <carpeta>` (falta registrarla en ci.js). Luego **D2**.
4. Vaivén BT c283↔c95d (diag 3323, privado 41e8d52) · 5. Revisora: P6c, enlace «no probó», escaneo ab2f, archivos por relés.
- **Escaneo ab2f:** la tablet NO era contacto (se borraron los dos, 12-12) y no salió en «Agregar» (3323). Hipótesis: tras borrar, el
  grupo en común la deja en un mapa (macToNexoId/libreta del grupo) o su rid se resuelve por la llave del grupo. Prueba roja: A y B en
  un grupo, se borran → B sale en «Agregar» de A. Filtros: ble_conn_scan.js:79-106, ble_ui.js:864-869, ble_privacy.js:481, ble_rid.js:116.
- **Arreglos pendientes (dueño 12-12):** en modo silencio, que el cierre de turno con texto se NIEGUE (gancho_silencio.js; toca ganchos
  = modo «Default» del dueño, B5).
## Esperando al dueño
- **Platicar (dueño 12-12 02:00):** al borrar un contacto, ¿qué pasa con la conversación? Decidir, no implementar aún.
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
## Cuidado
- Diseño → revisora → coordinador (APROBADO en `docs/APROBACIONES.md` de NEXOCHAT) ANTES de código — REVISION.md §Estándar 7.
- `espera.js` solo sirve para zona/CI: para otra prueba larga, lanzarla en 2.º plano y dejar que avise al terminar.
- Los i18n `xx.js` están en 1000 líneas: textos nuevos SIEMPRE en `xx_b.js` (hay 18 idiomas `_b`).
- En un worktree: no enlazar `.deps`/`node_modules` a mano. `git add`/commit/push separados; zona y la espera en 2.º plano, una a la vez.
- NexoBlePlugin.kt lleno: lo nuevo en Plugin*.kt; el nombre NUNCA en el anuncio Bluetooth.
