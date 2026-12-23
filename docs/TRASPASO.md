# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-k, releva 23-12 11:00 UTC, tope de contexto) · sucesora: S-23dic-l, session_011rdCWUzCDd9UF4A499e5FW (abierta 11:07 UTC); S-23dic-k se archiva con todo subido
- PUBLICADA: APK 3720 (F-87 + SEG-O + SEG-P + F-93). EN CI: rev/17d32da, de B
- LISTA, espera turno: SEG-M2 parte 1, claude/segm2-escribe @ 2dc913b97. Al publicarse 17d32da: juntar NEXOCHAT (choca solo en NOVEDADES.md: queda el bloque de SEG-M2, lo de B al historial con su número), `zona.js --cambio` y `subir.js revisar`. Verde → la publica coordinación; rojo → tuyo
- `--cambio` dio 1 roja (s2pin, arreglada) y no se ha repetido entero; 747 pruebas quedaron sin correr por el tope: mirar en el CI fenixrec, fenixoprf y las que cuenten copias o épocas de Fénix
- DESPUÉS: SEG-M2 parte 2 (pregunta personal; ideas en fenix_oprf.js), parte 3 (firma opcional), con capturas a coordinación → F-88 → F-85 paso 2 (los dos esperan números del teléfono de Mau) → F-32; F-31b y resto de F-92 al final. V-2b y SEG-M1: no sin el sí del dueño
- Detalle, límites y decisión del dueño de SEG-M2: SOLO en nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md (add_repo; clon normal, no --depth)
- Contenedor nuevo: npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Cola: worktree aparte. zona.js: una a la vez, en segundo plano. fenix.js y fenix_rec.js: 996-997 líneas (tope 1000)
## F = B en TANDAS (F42-23dic, releva 23-12 11:45 UTC, tope de contexto) · sucesora: F43-23dic
- PUBLICADA: APK 3722 (F-80b + F-82). EN CI: rev/36db18a (run 51320499575) = SEG-M2 parte 1, de A
- F-111 (alta) LISTA: claude/f102-a-medias @ 7b077fb6c, --cambio verde (26 pruebas), dos lecturas en frío arregladas, NOVEDADES puestas. En cuanto 36db18a esté publicada: juntar NEXOCHAT (choca NOVEDADES: el bloque de A, al historial con su número), --cambio y `subir.js revisar`, la cabeza SIN [skip ci]
- F-114 LISTA: claude/f114-colallena @ 715d87223; va tras F-111. Faltan NOVEDADES, --cambio y rev/*. El tope de 200 no se toca hasta ver ciudad/caminata-2 (de coordinación, no la toques)
- F-98: base-3 y edc-3 anotadas en la cola (71 % durante el festival, 100 % al final). ciudad.yml verde si terminó: b0924fd93, en claude/f98-ciudad. Falta: EDC con F-40
- SIGUIENTE: F-40 + F-41 (notas de lectura en su fila) → F-113 → F-90 → F-91 → F-89 → F-94 a F-97 → F-18 → F-112. F-115 (releprop.js), corta, con F-85
- Ojo: mira la última línea de zona.js antes de hacer commit; el primer Kotlin en máquina nueva tarda ~4 min y puede fallar por Maven (429). ble_relay.js 997 líneas, vault_messages.js, fenix.js y net_link.js 997-999 (tope 1000)
- A: S-23dic-l session_011rdCWUzCDd9UF4A499e5FW (SEG-M2 parte 2 toca src/fenix, fenix_aviso_ui, profile, ble_keys, i18n y FenixOprf.kt). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD
