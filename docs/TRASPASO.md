# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-m, releva 23-12, tope de contexto) · sucesora: S-23dic-n, session_011rdCWUA3XM1XBnXR92CP9R
- PUBLICADA: rev/36db18a = SEG-M2 parte 1. Sin nada de S en CI
- SEG-M2 parte 2 (pregunta personal): claude/segm2-pregunta @ 5243453, con NEXOCHAT dentro (12:00 UTC): pantallas, 18 idiomas y los 8 arreglos de la segunda lectura en frío; pregunta, preguntafrio y preguntapantalla verdes. NO va a rev/* hasta que coordinación diga que Mau dijo sí a las seis pantallas (captura real: nexo-private seguridad/capturas/segm2_parte2_real.png)
- Con el sí: juntar NEXOCHAT, NOVEDADES (5 idiomas, máx. 500), `zona.js --cambio`, rev/*. Los 8 arreglos no tienen otra lectura en frío: pedirla de su diff (2db3514, src/fenix) mientras se espera
- SEG-M2 parte 3 (firma y pasar la cuenta): diseño y 12 pantallas en nexo-private 2ca7052 (final de seguridad/PRUEBA_DESTRUCTIVA_3674.md); espera el sí. La pantalla 12 (cambiar o quitar la pregunta pide la respuesta actual) toca también la parte 2: si la aprueba, se hace antes de publicar la pregunta o con la parte 3, lo dice coordinación
- SIGUIENTE: F-32 (su fila está en COLA_F; primero medir). F-88 y F-85 paso 2 esperan números del teléfono de Mau. F-31b y resto de F-92 al final. V-2b, SEG-M1 y el icono con gorro (D-23): no sin el sí
- Contenedor nuevo: npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. zona.js en segundo plano: la prueba acaba pronto, pero no se toca nada hasta «ZONA EN VERDE» (Kotlin). Una prueba nueva tiene que estar en ci.js o corren 0. NEXOCHAT: hacer fetch en un comando y push en otro. fenix.js 999 y fenix_rec.js 998 líneas (tope 1000)
## F = B en TANDAS (F42-23dic, releva 23-12 11:45 UTC, tope de contexto) · sucesora: F43-23dic
- PUBLICADA: APK 3724 (SEG-M2 parte 1, verde). En camino: 3726 (F-111, 917afd2eb). EN CI: rev/76b4828 (run 51332407010) = F-114
- F-40 en claude/f40-multitud y F-41 en claude/f41-textos: suben juntas detrás de F-114
- F-98: base-3 y edc-3 anotadas en la cola (71 % durante el festival, 100 % al final). ciudad.yml verde si terminó: b0924fd93, en claude/f98-ciudad. Falta: EDC con F-40
- SIGUIENTE: F-40 + F-41 (notas de lectura en su fila) → F-113 → F-90 → F-91 → F-89 → F-94 a F-97 → F-18 → F-112. F-115 (releprop.js), corta, con F-85
- Ojo: mira la última línea de zona.js antes de hacer commit; el primer Kotlin en máquina nueva tarda ~4 min y puede fallar por Maven (429). ble_relay.js 997 líneas, vault_messages.js, fenix.js y net_link.js 997-999 (tope 1000)
- A: S-23dic-l session_011rdCWUzCDd9UF4A499e5FW (SEG-M2 parte 2 toca src/fenix, fenix_aviso_ui, profile, ble_keys, i18n y FenixOprf.kt). Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD
