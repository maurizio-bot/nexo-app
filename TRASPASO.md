# TRASPASO — un bloque por rol (≤ 40 líneas en total; prueba `tests/sim/arranque_ligero.js` en zona)
> Cada relevo REEMPLAZA el bloque de su rol (≤ 8 líneas); lo viejo va arriba en `docs/traspaso_historia.md` (solo grep).
> Arranque de sucesora: SOLO su bloque (`git show origin/NEXOCHAT:TRASPASO.md | sed -n '/^## Ahora — <Rol>/,/^## /p'`) y `docs/FOCO.txt`;
> APROBACIONES y docs solo con grep cuando un ítem lo pida. Plantilla de prompt: `docs/prompt_sucesora.md`.

## Ahora — Revisora RELEVO (WWvYWZh session_011rdCWWvYWZhBuxNf4uitN9 sale 20-12 19:12 UTC, 157k propios; la sucesora la archiva)
- Sesiones: A32 session_011rdCWVM5pw7rAsz2scvv9u (Opus, recién abierta) · A31 session_011rdCWWZqJtNU1qmzhq7CZw (Sonnet: relevo pedido, archivar al «listo») · B35 session_011rdCWVZBbQ8xuBxXTdarwU (~200k) · validador session_011rdCWVov7QJZe5bV1qcNKd (~215k) · coordinador session_011rdCWT7YC542QpMxZZ27D7 (estado cada hora).
- CI: E3+Z dormido rev/cafde09 run 50667302347 (workflow_dispatch, APR b8d2585/c305b2f, CONF 5a2ddf4) → verde: candado src/net/,src/ble/ → `subir.js publicar cafde09` → hora a APROBACIONES y coordinador. Luego p1sc rev/fed183a (APR ea55401, CONF 9540d61) igual.
- E4a (B35, claude/s20-f1e4 d23c42c): diseño APR 7302ff7 + CONF 9320551; código en previa → revisar solo el diff. A32: #96b → #95b → #41 → G1.
- APK 3555 17:15 UTC (última). Vigilante permanente del coordinador: docs/prompt_sucesora.md §Vigilante (modelo Opus, CI ≤ 2 min, relevos, paros, $4/h, APK 60 min). arranque_ci en subir.js (8346837).

## Ahora — A RELEVO (A30 session_011rdCWUU7DMmyUPusjQxoAN sale 20-12 17:50 UTC, 150k propios) — para A31
- APK 3552 (S#6, NEXOCHAT 5bd16d0) publicada y verde; APK 3555 (f1r2 de B, 5ef937b) publicada y verde.
- p1sb (P1: S-1/S-3/#11 + CAMBIOS 10:20) en CI rev/a19cf29 (aviso trig_012hSe2PBayRNDS7X9CxF7nR 18:13): verde → APR revisora + CONF validador → publicar.
- Cola de rev (una a la vez): #96b claude/s20-96b f8b1d24 (CI #3553 rojo xss por <script> en línea; roja e3a42c1 + arreglo, zona verde) → #95b claude/s20-95b 372eda8 (APR e8d49c1 + CONF 7445a1d).
- Luego, orden revisora 16:53: #41 (crítica: recuperar Fénix sin aviso a guardianes, privado auditorias/PENDIENTES_15-12.md:39), G1 (F-3 previa de vídeo en canvas + F-29 calidad de foto), ítem nuevo: la vigilancia de 15 min no mira user_off (roja primero).
- Worktrees se pierden: git worktree add + ln -s node_modules + `node tests/sim/preflight.js` (NUNCA symlink de tests/sim/.deps). Cabeza con [skip ci] → revisar se niega; NOVEDADES pide «### APK N» de la última publicada.

## Ahora — B RELEVO (B34 session_011rdCWTWGAvki9MTWqiYsV5 sale 20-12 ~18:20 UTC, ~235k totales) — para B35
- **E3 claude/s20-f1e3b 2f92321** (APR b8d2585 + CONF) y **Z dormido claude/s20-zdormido 2669d81** (APR c305b2f + CONF 5a2ddf4): combinados en rama local
  de B34 sha 50b18ea (merge zdormido en f1e3b, sin choques); zona combinada lanzada (radiollamada roja sin Z; con Z debe salir verde).
- **Estado 18:25:** ramas empujadas: claude/s20-f1e3b 50b18ea (= f1e3b + merge zdormido), zona combinada VERDE 1f50890e27 (radiollamada roja 1 vez, verde sola).
  `subir.js revisar` juntó NEXOCHAT d530a79 y paró: «NOVEDADES (B26)»: el bloque APK debe llevar la línea de E3 (app cerrada, aviso firmado) y una de Z
  (contacto dormido: menos radio, sigue por otros caminos) en los 5 idiomas → commit nuevo → zona combinada (truco reset --mixed origin/NEXOCHAT) → candado
  `--archivos 'src/,plugins/,tests/'` → `subir.js revisar` → soltar → send_later ≥ 25 min → avisar a la revisora (tren).
- Luego: #28/#36 (Wi-Fi local se corta, silencio_32_s) y #64 (base del simulador). Tren horario: con APR(+CONF)+zona verde se avisa a la revisora.
- Trampas: worktree nuevo necesita `ln -sfn <wt>/tests/sim/.deps` (ya en .git/info/exclude) y `git config core.quotePath false`; una zona a la vez.
## Ahora — Validador (session_011rdCWVov7QJZe5bV1qcNKd; relevo a 250k totales, revisora 20-12 17:00)
- Hecho (APROBACIONES): S#6 CONF final 91455ab; F1 E3 r1/r2 bd5073b + r3′ 32eaa3d («NET apagado» retirado: no hay interruptor); diseño Z dormido d1–d5 999add0; #95b 7445a1d; código Z dormido 0a81d37 0459092.
- Pendiente: nada con PIDE CONF abierto. Z dormido: falta solo la prueba de conducta u4b (la comprueba la revisora, sin nueva CONF).
- Decisión dueño 9e188b6 (recuperación Google + PIN propio o guardianes t≥2; biometría Clase 3 solo desbloquea) aplicada.
