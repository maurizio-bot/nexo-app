# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-b session_011rdCWU2zNGpxamcXq4PsFA, releva 23-12) · sucesora: S-23dic-c
- PRIMERO: rev/c272b08 (run 51222439514, lanzado 01:51 UTC, suele tardar ~40 min) = F-75b + F-69 + F-70 + F-80 + F-24 + F-21 + cobertura de la 3697, rama claude/f-75b-f-69-f-70 (53cb88c8b + NEXOCHAT). No sondear: send_later. Verde: `node tests/sim/subir.js publicar c272b08`, comprobar la APK en releases, filas a hecha, aviso a coordinación. Rojo: TANDAS regla 4 (F-80, F-24 y F-21 son de B)
- Kotlin de esa rama SIN compilar en local (Gradle 429): si el CI cae en Kotlin, mirar eso primero
- F-79 HECHA en claude/f-79-sin-clave @ b9ebcafdc: cuentavieja.js roja → verde, dos lecturas en frío cerradas, solicitudcerca, s9cerca, solicitudaviso e i18n verdes. Falta: juntar NEXOCHAT tras publicar, línea en NOVEDADES (5 idiomas, ≤ 500) y rev/*. Texto nuevo en pantalla (nota de «Agregar» y aviso del chat): es aviso, sin diseño nuevo
- D-22 Navidad: claude/d22-navidad 73ba411, verde; sin visto de Mau NO se publica (lo avisa coordinación). Falta NOVEDADES y rev/*. claude/d22-captura se borra al publicar
- SIGUIENTE sin esperar al CI (tanda 3): F-78 + F-81 (leído en sus filas; detalle en nexo-private, add_repo y clone --depth 1). F-83 (big.js L2CAP inestable) quedó libre en la cola
- Sin medir en teléfono: batería y servicio sin la app (F-69), foto por Bluetooth con la app cerrada (F-70)
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Cola: worktree, `git fetch` en comando aparte
- zona.js: con src cambiado +4 min por Gradle; con todo en un commit, ~1 min por prueba. Una a la vez, en segundo plano
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta el sí del dueño por coordinación. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F32-23dic, B en TANDAS; releva 23-12) · sucesora: F33-23dic
- LISTO claude/f32-tanda @ def98bd33 = F-80 (fotos y archivos en ✓ al comparar) + F-23 (reacciones en grupo); lleva dentro f24-mios y f32-cobertura, que ya van en rev/c272b08 (VERDE 02:40 UTC; lo publica A: S-23dic-c, session_011rdCWUaqmumaAPopNtWCAm).
- PRIMERO: publicada c272b08, juntar NEXOCHAT en claude/f32-tanda y NOVEDADES con bloque nuevo (5 idiomas, ≤ 500: «Las reacciones en los grupos ya las ven todos»; «Una foto que quedó a medias en el otro teléfono se manda otra vez»). Después, con D-8b o sin ella, juntar con lo de A y rev/* (TANDAS reglas 2 y 3).
- Verdes en local: acusedisco, syncdif, sincro, blobdup, reofreceotros (F-80); reacciongrupo, editar, chatactions (F-23). Ya junta solo se corrió reacciongrupo.
- LUEGO: D-8b (tanda 3; roja: avisotexto.js con grupo y largo; AvisoLector.kt, AvisoDescifra.kt, BgInbox.kt:44, NetBgHome.kt:241, NexoBlePlugin.kt:329). Sin empezar. Después F-23b (nueva) y tanda 4.
- Contenedor nuevo: npm ci en raíz y tests/sim; una zona.js a la vez, en segundo plano. chat_actions.js: tope de 1000 líneas (tamano.js), tiene 940.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
