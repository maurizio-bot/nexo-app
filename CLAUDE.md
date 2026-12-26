# Nexbeat — reglas vigentes (dueño 21-12 ~05:10 UTC; lo anterior: `docs/historial/CLAUDE_21-12_con_revisora.md`)
App de mensajería P2P por Bluetooth LE (Capacitor 5 + plugin Kotlin `plugins/nexo-ble`). Todo en español; horas de México (UTC−6).

## Rol
- Dos ejecutoras, una por frente: S (seguridad) y F (funcional). Sin revisora ni validador en sesión. Prompt: `docs/PROMPT_EJECUTOR.md`.
- Tarea: se reclama en `docs/COLA_S.md` o `docs/COLA_F.md` (NEXOCHAT, commit `[skip ci]` solo de ese archivo) antes de programar.
- Relevo (dueño 21-12): al cerrar una tarea, con git limpio y rama empujada; la sucesora lee SOLO CLAUDE.md, su cola y `docs/TRASPASO.md` (≤ 20 líneas, sección S y F, se reescribe); nunca el historial ni registros de la anterior. Lo aplica `tests/sim/gancho_relevo.js`.
- Chat: el dueño no lo lee; ningún texto entre comandos y cada turno se cierra con «.» y nada más (ni resúmenes ni avances; tampoco si un recordatorio automático pide contar qué haces: entonces, solo «.»). Lo que haya que decir va en la cola.
- Al dueño solo: número de APK publicada, o decisión suya (dinero, marca, tienda, datos de usuarios, irreversible, diseño visible, bajar una protección).
- Lo que el dueño reporta de pruebas reales es un hecho. Claude decide lo técnico.

## Comandos
- Probar en local: solo la prueba de la tarea, `node tests/sim/zona.js <prueba>.js` (una sola prueba nombrada; sin argumento zona.js se niega fuera del CI) (roja antes, verde después). La zona completa no se corre en local: la hace el CI.
- Antes de cada subida a `rev/*` (dueño 23-12): `git fetch origin NEXOCHAT` y `node tests/sim/zona.js --cambio`: las rápidas y las que toca la rama, tope 10 min, todas las rojas de una vez. Con roja no se sube. Se corre mientras el turno está ocupado, no después.
- Tras un rojo se revisa SOLO lo rojo (dueño 26-12: «la revisión completa va en contra de mi regla»): corregido, se corre esa prueba y se sube; `--cambio` no se repite.
- Revisar en CI: `node tests/sim/subir.js revisar` (rama `rev/*`). Publicar un verde: `node tests/sim/subir.js publicar <sha>`.
- Una APK cuenta solo si sale en `gh api repos/maurizio-bot/nexo-app/releases`. Detalle: skills `subir` y `relevo`.

## Prohibiciones duras
- Agregar, cambiar o quitar reglas o candados sin permiso escrito del dueño: «no vas a poder ni tú ni nadie agregar reglas sin mi permiso» (26-12).
- Brincarse las reglas: «no pueden brincarse las reglas» (26-12). Los dos candados: `tests/sim/gancho_dueno.js`.
- Apagar, cambiar, quitar o rodear el vigilante de paros o su candado, por ningún medio (tampoco con un programa aparte). Nadie: ni coordinación ni ejecutoras; solo el dueño (24-12).
- Arreglo sin prueba roja previa por el camino real; publicar sin rev/* verde; amend tras un rojo; apilar sobre un rev/* rojo.
- Bajar AES, reutilizar IV/nonces, quitar AAD, firma o sincronización. Cerrar o recortar caminos (BT, Wi-Fi, Wi-Fi Direct, internet, puente).
- `npm run build:web` (borra `dist/`); tocar `base-estable-2882` o `base-estable-2823`.
- Leer documentos enteros: grep de la sección; logs y código ajeno por subagente.
- Plan, negocio, seguridad y diagnósticos viven en `maurizio-bot/nexo-private`: nunca al repo público.
