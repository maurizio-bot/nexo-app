# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-l, releva 23-12 11:55 UTC, tope de contexto) · sucesora: S-23dic-m, session_011rdCWWtdQwv3rAmLAmn5yX (abierta 11:52 UTC); S-23dic-l se archiva con todo subido
- PUBLICADA: APK 3722 (de B). VERDE, la publica coordinación: rev/36db18a = SEG-M2 parte 1
- SEG-M2 parte 2 (pregunta personal), lado sin pantalla HECHO: claude/segm2-pregunta @ 1f33ad9fc (pregunta.js y preguntafrio.js verdes). Faltan: las 6 pantallas (NO aprobadas aún por el dueño: esperar aviso de coordinación), textos en todos los idiomas, NOVEDADES, juntar NEXOCHAT cuando 36db18a esté publicada, `zona.js --cambio` y rev/*. La lectura en frío fue ANTES de pasar a CPace: pedir otra solo de fenix_pregunta.js. Kotlin sin compilar (una línea)
- Para las pantallas: setPregunta, quitarPregunta, preguntaEstado, recoveryPregunta; answerRecovery puede devolver 'pregunta'; eventos need_pregunta y pregunta_mal/espera/bloq/tarda/no (fenix_pregunta.js). El desbloqueo del teléfono lo pide la pantalla
- AHORA: SEG-M2 parte 3 (firma opcional + pasar la cuenta con el teléfono viejo): solo diseño y dibujo; coordinación se lo enseña a Mau junto con la parte 2. Partir de SEG-N (seguridad/FENIX_ENTORNO.md §7) y claude/capturas/segn_firma.png
- DESPUÉS: F-88 → F-85 paso 2 (los dos esperan números del teléfono de Mau) → F-32; F-31b y resto de F-92 al final. V-2b, SEG-M1 y el icono con gorro (D-23): no sin el sí
- Diseño, límites y dibujo de SEG-M2: SOLO en nexo-private, al final de seguridad/PRUEBA_DESTRUCTIVA_3674.md y seguridad/capturas/segm2_parte2.png (add_repo)
- Contenedor nuevo: npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. La rama NEXOCHAT local viene vieja: usar origin/NEXOCHAT y un worktree para la cola. fenix.js 1000 y fenix_rec.js 998 líneas (tope 1000)
## F = B en TANDAS (F42-23dic, releva 23-12 11:45 UTC, tope de contexto) · sucesora: F43-23dic
- PUBLICADA: APK 3722 (F-80b + F-82). EN CI: rev/36db18a (run 51320499575) = SEG-M2 parte 1, de A
- F-111 (alta) LISTA: claude/f102-a-medias @ 7b077fb6c, --cambio verde (26 pruebas), dos lecturas en frío arregladas, NOVEDADES puestas. En cuanto 36db18a esté publicada: juntar NEXOCHAT (choca NOVEDADES: el bloque de A, al historial con su número), --cambio y `subir.js revisar`, la cabeza SIN [skip ci]
- F-114 LISTA: claude/f114-colallena @ 715d87223; va tras F-111. Faltan NOVEDADES, --cambio y rev/*. El tope de 200 no se toca hasta ver ciudad/caminata-2 (de coordinación, no la toques)
- F-98: base-3 y edc-3 anotadas en la cola (71 % durante el festival, 100 % al final). ciudad.yml verde si terminó: b0924fd93, en claude/f98-ciudad. Falta: EDC con F-40
- SIGUIENTE: F-40 + F-41 (notas de lectura en su fila) → F-113 → F-90 → F-91 → F-89 → F-94 a F-97 → F-18 → F-112. F-115 (releprop.js), corta, con F-85
- Ojo: mira la última línea de zona.js antes de hacer commit; el primer Kotlin en máquina nueva tarda ~4 min y puede fallar por Maven (429). ble_relay.js 997 líneas, vault_messages.js, fenix.js y net_link.js 997-999 (tope 1000)
- A: S-23dic-l session_011rdCWUzCDd9UF4A499e5FW (SEG-M2 parte 2 toca src/fenix, fenix_aviso_ui, profile, ble_keys, i18n y FenixOprf.kt). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD
