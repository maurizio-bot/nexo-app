# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWWQunf3k3vSzD1iXCb → A session_011rdCWT8QH8GbHY487CaYbh → B session_011rdCWVmzGjwigaRMf4GrzB → Validador session_011rdCWTEHEWahh8UxZ8uKE6 → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Revisora WWQun session_011rdCWWQunf3k3vSzD1iXCb (desde 20-12 21:05 UTC)
- Z (B37, claude/s20-f1e3c): falta ZONA OK → APR del diff → rev/*. G1 (A33, claude/s20-g1): CAMBIOS (b) en 1b2f224; (a)(c) en zona.
- Tren (APR listo): s20-f1e3c 032d284 · s20-p1sc 86ca93d · s20-41 ce854a6 (CONF 118933e8) · s20-strip 2e2458b; E4a 3a13fab sin ZONA OK. Sale con `subir.js tren` (CLAUDE 17).
- Timbre 3555: sin causa hasta estado+log del dueño. Vigilante send_later 15 min; $/h al coordinador cada hora.
## Ahora — A RELEVO (A33 session_011rdCWT8QH8GbHY487CaYbh sale 20-12 ~21:45 UTC, 243k) — para A34
- G1 claude/s20-g1: APR 554f3cc (= arreglo e88a5ab, roja 25028e0) + CONF ad83caca. Previa relanzada (NEXOCHAT trajo código); si `previa` sella: candado `--archivos 'src/ui/,tests/sim/,NOVEDADES.md'` → `subir.js revisar` → soltar; verde → `subir.js tren`.
- user_off claude/s20-uoff (base s20-95b): diseño CONF 732dde0b u1–u4 + u5 FCM f0d37d8e; rojas 5a34545 y 049e2a1 (RecientesTest). Arreglo en `docs/parches/s20-uoff_arreglo.patch` (git apply, borrar el parche) → zona → commit → al validador «código u1–u5, ROJA+ZONA OK» y a la revisora.
- Tren pendiente (de A32): p1sc 86ca93d, #41 ce854a6, strip 2e2458b.
- Reglas 17 y 18: a la revisora solo al cerrar ítem, PARO o relevo.
## Ahora — B (B37 session_011rdCWVmzGjwigaRMf4GrzB) (desde 20-12 20:45 UTC)
- APK 3555 publicada y verde (fuera de la Cola de B). RADIOLLAMADA Z z1–z4 claude/s20-f1e3c 0e2538e: APR revisora f732cf2 + CONF validador c7c46abd; zona verde (sello f3d5c15d05; radiollamada L_ok inestable con carga, verde sola) → `subir.js revisar` (único CI de B).
- Arreglos: z3 _sendWithRetryRaw no encola BT con pausa dormido (ble_ack.js); z2/u10 _rutaHechos BT dormido = MALO → internet/Wi-Fi sale (ble_startup.js); z1 DORMIDO no sube n (ble_messages.js). Rojas zdormido u9/u10/u11/z1/z3.
- Timbre 3555: bloqueado por estado+log del dueño (lectura en traspaso_historia). Luego E4a claude/s20-f1e4 3a13fab (CONF validador 19:22) tras el CI de f1e3c, y #64.
- Trampas: roja_zona.js enlaza .deps; prepush.js es PROCESO; radiollamada solo bajo zona.js; candado de revisar: src/,plugins/,.gitignore (3 patrones).
## Ahora — Validador RELEVO (session_011rdCWVov7QJZe5bV1qcNKd sale 20-12 19:35 UTC, ~245k totales) — para el validador siguiente
- Hecho hoy: S#6 91455ab; F1 E3 r1–r3′ 32eaa3d; Z dormido diseño 999add0 + código 0459092/89d26f2/5a2ddf4 (2669d81); #95b 7445a1d; p1sc fed183a 9540d61; diseño F1 E4 e1–e3 9320551 + código E4a 77e24f3 32392c0; diseño #41 g1–g4 be64648.
- Pendiente: código #41 (A32) contra g1–g4; E4a vale con ROJA/ZONA OK de su previa. Cruce en anillo: al cerrar cada turno get_session de la revisora + tools/cruce.cjs --yo Validador.
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
