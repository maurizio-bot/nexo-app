# TRASPASO — lo único que se lee al empezar

**ALTO (coordinador 13-12 07:11, APROBACIONES 090263d): nada del puente se sube hasta que él APRUEBE los CAMBIOS ya hechos.**
> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 13-12-2026 08:33 México · por `session_011rdCWVbErxYetXjRzpE1y7` (8/8 del linaje: el relevo lo crea la revisora).
Revisora: `session_011rdCWU9n9ce6b1qi6TvWWw` (rama + sha antes de cada `subir.js revisar`/`publicar`; antes, leer `docs/APROBACIONES.md`).
## Ahora
- **CAMBIOS del puente HECHOS, esperando APROBADO del coordinador:** rama `claude/puente-cambios-1797169918` = **4a844b1**
  (revisora de acuerdo; ella se lo pasó). gcpuente9 verde P1–P15 + C1–C9 (C1–C4, C6–C9 rojas antes). Diseño y desvíos medidos en
  `docs/PUENTE_LLAMADA.md` «CAMBIOS del coordinador» y `docs/investigacion/puente_llamada.md` (SFrame/OLSR/GCC). Formato marcas mv 2,
  incompatible con la 3341 (mv 1 = versión vieja). Al llegar el APROBADO: NOVEDADES → `subir.js revisar` con esa rama → publicar.
- **APK 3341 verde** (etapa 2, publicada sin leer los CAMBIOS 07:10; no se revierte, los CAMBIOS la corrigen).
- `unirllamada.js` en local pide la carpeta de build (argv[2]): solo la corre el CI; gcall/gcnoanswer/gcpuente/gcupgrade/gruposaudit verdes.
## Cola
1. **CAMBIOS del coordinador a 4a844b1 (APROBACIONES f4fca16), antes de cualquier función nueva:** (a) con llave del origen, solo
   puentes mv 2 (`gcall_bridge.js:87`) y la fila nombra al puente viejo, no al origen; (b) ventana de repetición por nº más alto
   (`gcall_mark.js:116`, SRTP); (c) vídeo por puente: hacerlo o anotarlo fuera de alcance. Cada una con prueba roja, misma rama, y vuelve a él.
   Luego subir en cuanto haya APROBADO.
2. Etapa 3 del puente (rama `claude/puente9c-1797166254` = 9d32304c) tras SU aprobado; rebasar sobre los CAMBIOS (formato v2) y su
   tope Bluetooth = el dinámico por pérdidas de los CAMBIOS (no 5 fijo).
3. **D1 resto (ANOM y T):** diseño mandado a la revisora 08:32 (T por flujo al cerrar: conexión y envío; ANOM lento/noack/dup/bucle/
   hueco con ±20 líneas de crudo); esperar APROBADO. Luego **D2** batería.
4. Vaivén BT c283↔c95d (diag 3323, privado 41e8d52) · 5. Revisora: P6c, enlace «no probó», escaneo ab2f, archivos por relés.
- **Escaneo ab2f (relleno, sin código):** la barra «Agregar» excluye contactos a propósito (ble_conn_scan.js:79-106, ble_ui.js:864-869);
  solo es fallo si la tablet tampoco sale «en línea» (código rotativo sin resolver, ble_rid.js:116). Falta el diagnóstico. Avisado a la revisora.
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
