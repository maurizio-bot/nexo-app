# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ap sigue; escrito 25-12 00:40 UTC)
- APK 3818 publicada y verde (24-12 22:35 UTC): D-1, D-2 y D-5
- PUBLICADA en la 3823: rev/e875502 = claude/junta-s14 (D-9, D-14, D-21, D-10, D-15 parte 1, F-92 C33 y los arreglos de presencia)
- D-15b (botones completos) + PAUSA en los juegos: claude/d15b-botones @ 9f68106ec, sobre NEXOCHAT con la 3824. Pruebas verdes; --cambio corriendo. Luego rev/* cuando haya turno; PUBLICAR solo con el visto de las capturas (d15b_1, 2 y 3 en claude/junta-s11-captura; lo pide coordinación). SIGUIENTE: D-13 (tope de espacio por contacto), sin empezar
- D-6 FUERA. D-11 y demás funciones nuevas: no empezar. F-108 cerrada; F-38, F-107 y F-126 esperan teléfonos o datos
- D-21 queda sin aviso del reto con la app cerrada
- NO tocar sin orden: F-159, F-10, SEG-M1, SEG-Q, SEG-A etapa 2, D-16, D-20, F-39, F-106. T-REOF: solo O6 null, espera registro
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim; en los demás worktrees, enlaces a node_modules y tests/sim/.deps

## F = B y C en TANDAS (releva a F68-24dic, 25-12 00:10 UTC). La sucesora la abre coordinación (F68 no puede: linaje 8 de 8, tampoco send_later)
- APK 3823 publicada (24-12 23:57 UTC): D-9, D-10, D-14, D-21 y deslizar. F68 termina D-18; la sucesora (F69-24dic) lleva F-167 y luego D-17
- rev/7aa820f (junta-b15: F-92 tercer paso + F-164) VERDE: la publica coordinación
- EN CI: rev/6a0208f = claude/d18-captura (D-18, con junta-b15 dentro), run 51692425917. Verde: se publica solo con el visto del dueño, que pide coordinación. Roja: raíz y commit nuevo en claude/d18-captura. Pendiente ahí: numerar en NOVEDADES los bloques de junta-s14 y junta-b15 (aviso B26). Nada probado en teléfono
- F-167 (cortes a media letra): la prueba cortes.js en claude/f167-cortes; el arreglo (src/ui/corta.js) en claude/f167-arreglo, encima. NINGUNO corrido al escribir esto: primero roja en f167-cortes, luego verde en f167-arreglo; después lectura en frío, NOVEDADES y --cambio. Sin tocar: link_preview, fenix_aviso_ui, sello_nombre, nombres de solicitudes (net_req, ble_links), Kotlin (NetBg, Programados)
- LUEGO: D-17 (coordinación 24-12 23:56 UTC). F-32 parte 2, cuando llegue el resumen diario del dueño
- «Cerrar» y no ✕ en las pantallas (dueño 03-12, nexo_theme.css; coordinación de acuerdo)
- NO tocar sin orden: D-7, F-104, F-96, F-92 B12, Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106, el vigilante de paros
- MÁQUINA: /root/.gradle/gradle.properties con kotlin.daemon.jvmargs=-Xmx2500m; git fetch --unshallow; npm ci en la raíz y tests/sim de UN worktree y enlaces en los demás (zona.js crea tests/sim/.deps); zona.js: una a la vez, en segundo plano
