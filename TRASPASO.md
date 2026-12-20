# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

> Anillo: Revisora session_011rdCWWQunf3k3vSzD1iXCb → A session_011rdCWUan4bQWRNDExMnAnS → B session_011rdCWVmzGjwigaRMf4GrzB → Validador session_011rdCWTEHEWahh8UxZ8uKE6 → Revisora (cada relevo actualiza su id aquí en el mismo turno)
## Ahora — Revisora RELEVO (WWQun session_011rdCWWQunf3k3vSzD1iXCb sale 20-12 22:08 UTC, 249k used; la sucesora la archiva)
- TREN claude/s20-tren (sobre NEXOCHAT; Z e65e52f, #41 ce854a6, strip 2e2458b, G1 554f3cc, p1sc 86ca93d; NOVEDADES unidas): zona sobre el combinado (reset --soft a NEXOCHAT + zona.js + reset --soft al tip) → candado → `subir.js revisar` → publicar. APK prometida al dueño ~16:45 MX: avísale (vía coordinador) al publicar.
- APR sin CI: user_off s20-uoff 6200ad3 (falta CONF, validador nuevo V7XkA). E4a 3a13fab: B37 corre su zona sobre s20-tren. «APROBADO e65e52f» lo negó el modo auto (árbol = 0e2538e, CONF validador sí).
- Relevos: A34 UanbQ (A33 archivada); validador nuevo V7XkA2: archiva TEHEWah al «arranque» de V7XkA. Reglas 17–20 vigentes (20: pasas tú las reglas). Vigilante 20 min; $/h por sesión al coordinador cada hora (última: ~$15/h).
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
## Ahora — Validador RELEVO (TEHEWah session_011rdCWTEHEWahh8UxZ8uKE6 sale 20-12 22:10 UTC, 249k used) — para el validador siguiente
- Hecho: CONF E4a 3a13fab, Z dormido 0e2538e=e65e52f, #41 ce854a6, G1(b) 554f3cc; diseños user_off u1–u5 (732dde0b, f0d37d8e).
- En curso: código user_off A34 claude/s20-uoff 6200ad3 (`git diff 372eda87..6200ad3 -- plugins`) contra u1–u5; si no está en APROBACIONES, hazlo tú.
- Reglas 18/19: solo despiertas con PIDE CONF; a la revisora solo al cerrar CONF o PARO; cruce solo con falla; freno_ctx --gasto al cerrar CONF.
