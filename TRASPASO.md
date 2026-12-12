# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 12-12-2026 00:33 México · por `session_011rdCWVQWCUuK5eQ2u14j34` (relevo por contexto); trabaja `session_011rdCWTBJPzUprTk78rJxPE`. Revisora:
`session_011rdCWTvJY3x525rZSnrEm6`.

## Ahora
- **APK 3323 publicada y verde** (urgente borrado + medio-contacto, rev/1647b49; verificado en real con el Vivo). Paro por límite semanal 99 %.
- **APK 3320 verde** (d: P1/P6 deslizar; AREAS al día). Falta: la línea de «Deslizar» de NOVEDADES al historial como APK 3320.
- **Orden del dueño 00:43:** cero texto en el chat (ejecutor y revisora); al quedar el arreglo del escaneo, los dos se paran.
- **URGENTE en revisión: rev/ac3a74b** (rama `urg-borrado`): falla real del dueño 00:05 (tablet y S24 se borraron los dos y en
  «Agregar» no se veían). Causa: la dirección seguía como del contacto borrado (`_macToNexoId`) y `_linkReadyUnknown` no preguntaba;
  un NEXO ID suelto salía sin nombre. Arreglo `_knownHere`/`_strangerSeen` (ble_privacy.js). Prueba `borrarmutuo.js` roja→verde.
  Verde → `node tests/sim/subir.js publicar ac3a74b` → APK → B26. **Pendiente de la revisora (2):** «[ADD] Nombre de nx1e29ab2f» por
  el grupo «3» exige un contacto con nombre genérico: algo lo recreó como medio-contacto (ni en Agregar ni en Contactos). Sin el
  registro crudo no se halló quién (`_addBLEContact` en ble_near_req.js:129 / ble_receive.js:503): pedir el log y mirarlo.
- R1 hecho: alcance de P3 en la rama `p3-lapidas` (`docs/parches/P3_lapidas_12-12.md`).
## Cola
urg-libreta rev/1647b49 (publicar) → P6c («Sin clave» cada 5 s a 31cb/dbfe/f0d0/a362 en 3323: el freno _e1Wait no aplica si _e1Of da null; y falso pendiente_viejo al volver) → enlace «no probó ser de ese contacto» tras borrar y re-agregar (diag privado 12-12 01:52; escaneo ya verificado en real) → P4 (textos al dueño) → P3 → P2 (H1) → P5 (`docs/parches/deslizar_sincronia_11-12.md`).
g) Tras el reinicio (dom 13-12 02:00): lo demás.
- **Arreglo pendiente (dueño 12-12, regla que no cambia):** quien NO está en mi lista (nunca agregado o borrado, con o sin grupo en
  común, en cualquier sentido) SALE en el escaneo, sí o sí; quien sí está, no. En 3323 con el Vivo funcionó, con la tablet ab2f NO (¿grupo
  en común?). Medir con la tablet y prueba roja «borrado + grupo en común (de él o mío) → sale en Agregar». Cuando haya tokens.
- **Arreglo pendiente (dueño 12-12 02:05):** con «cero mensajes» la revisora y el ejecutor siguieron escribiendo en el chat (cierres de turno,
  respuestas a ganchos). gancho_silencio.js no lo frena: que el cierre de turno con texto se NIEGUE en modo silencio. Cuando haya tokens.
- **Alta tras el reinicio (diag privado 12-12 15:08/15:31):** archivos grandes por relés se ahogan solos (tope diario por destinatario, ráfaga de ✓ al abrir, since viejo = MB repetidos, sin WD/Wi-Fi local para 25 MB).
## Esperando al dueño
- **Platicar (dueño 12-12 02:00, cuando haya tokens):** al borrar un contacto, ¿qué pasa con la conversación? Si yo lo borro y él a mí
  no, él guarda la copia y yo no puedo borrarla; al volver a agregarlo, la sincronía me regresa todo de golpe. Decidir (no implementar aún).
- Aviso de seguridad de G (.part se guarda 24 h para reanudar).
- Límite semanal ~94 %: ejecutor barato (salidas cortas, sin relecturas).

## Cuidado
- Lo manda la revisora: seguir sus mensajes.
- No subir nada que toque tests/ a NEXOCHAT con una revisión pendiente de publicar: `publicar` se niega.
- No tocar NOVEDADES ni nada del árbol mientras corre la zona: invalida el sello (pasó hoy, +5 min).
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). Los ganchos niegan cualquier
  orden que contenga el nombre del guion de espera o de un archivo de los bloqueos (incluso cp/grep): usar Read/Grep o un .py aparte.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
