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
## F (F33-23dic, B en TANDAS; releva 23-12 03:15 UTC) · sucesora: F34-23dic
- rev/be743ab (F-80 + F-23 + F-79, rama claude/f33-tanda) VERDE 03:09 UTC, run 51230251542. A F33 le NEGARON `subir.js publicar be743ab`: no se rodea; el sha está en coordinación. PRIMERO: mirar releases; si salió la APK, filas F-80, F-23 y F-79 a hecha.
- D-8b HECHA en claude/d8b-aviso-grupo @ 223207321; la junta A con F-78 + F-81 (claude/f-78-f-81 @ 987155632) en el rev/* siguiente, tras publicarse be743ab. Frase de NOVEDADES ya dada a A. Si el CI cae en avisotexto, notify o AvisoTrozosTest, es de B.
- D-8b sin segunda lectura en frío ni medida en teléfono; por internet solo hay prueba JVM del juntado. Fuera: primer mensaje de una sesión (ML-KEM) y sobre único de grupo.
- LUEGO: F-23b (fila en COLA_F; roja: acción de grupo con la lista aún sin leer; quitar reacción que llega antes que poner), en rama nueva desde NEXOCHAT. Después tanda 4: F-82 + F-18 resto.
- Contenedor nuevo: `git fetch` en comando aparte antes de cualquier push o worktree; npm ci en raíz y tests/sim; Maven da 429 a ratos: reintentar con espera. Kotlin: NetBg.kt y NexoBlePlugin.kt tienen 999 líneas (tope 1000).
- A: S-23dic-c session_011rdCWUaqmumaAPopNtWCAm. Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
