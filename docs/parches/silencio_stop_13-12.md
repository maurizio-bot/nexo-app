# Gancho Stop «REGLA 1: turno = «.»» (dueño 13-12 12:12 México, por session_011rdCWUKr8HVgfEcyBMv85d)

**Por qué:** A (18:06 UTC «La revisión completa de D2…») y la sesión del candado siguieron escribiendo en el chat del dueño. Causa raíz:
`gancho_silencio.js` (11-12) solo frena con el dueño AUSENTE y > 280 caracteres; las líneas cortas y lo que se escribe con el dueño
presente pasan, y su propio aviso dice «solo lo indispensable, en una línea», que choca con la regla del 13-12.

**Qué cambia (`silencio_stop_13-12.patch`, toca `tests/sim/gancho_silencio.js` = B5 → lote Default con B17b y candado por paquete):**
- Stop: esté o no el dueño, texto distinto de «.» (o vacío) → se apunta en `builds/silencio.log` y se frena (exit 2) con la orden de
  cerrar con «.» y mandar lo demás por send_message. 2.ª pasada (`stop_hook_active`): apunta «repite» y deja pasar (nunca atrapa en bucle).
- Única excepción: el traspaso al relevar, texto que EMPIEZA con «Traspaso de contexto:».
- El aviso de SessionStart/UserPromptSubmit pasa a decir la REGLA 1 (sin «en una línea»).
- Pruebas: `gancho_silencio.test.js` (roja antes: con el gancho viejo falla; «Hecho.», una línea corta y dueño presente frenan) y
  `reglas_v3.test.js` (ajuste del texto esperado, sin cambiar lo que comprueba). Medido en copia completa de tests/sim de NEXOCHAT
  (origin/NEXOCHAT 735d8d0): gancho_silencio OK, reglas v3 36 en verde.

**Choques revisados:** CLAUDE.md «Siempre» (bullet «Cero texto» y «Respuestas cortas» → remiten a la REGLA 1 de la 1.ª línea);
REVISORA.md §102–103 (ya dice turno = «.»; silencio.log sigue); REVISION.md (sin regla de chat); TRASPASO (sin choque);
APROBACIONES (sin choque); ganchos: `gancho_stop.js` (Stop independiente, sin choque), `gancho_revisora.js` (Stop, sin choque),
`reglas_v3.js` L1/L4 (usa el aviso; prueba ajustada), K6/B17/B5 (este parche es B5: solo en modo Default).
