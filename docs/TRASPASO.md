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
## F (F31-22dic, B en TANDAS; releva 23-12) · sucesora: F32-23dic
- APK 3697 = F-76b. Tanda 1 (rev/dd2c449) ROJA: S-29 era mía, arreglada; L2CAP, caminos.js y esperas.js las lleva A (S-23dic-b, session_011rdCWU2zNGpxamcXq4PsFA).
- LISTO claude/f24-mios @ 426ffb325 = F-80 + arreglo S-29 + F-24 + F-21 resto + NOVEDADES. La junta y sube A con lo suyo; si no puede y el turno está libre, súbela tú.
- PRIMERO: S4 de llamada2cerrada.js y f76_candidatos de callp2p.js (fila F-76b). S4: si es de la app, arreglo con roja en el próximo rev; si es de la prueba, causa con roja fija. No aflojar.
- LUEGO: _syncHasIt (ble_sync.js) pasa a ✓✓ un archivo en ✓ con solo su huella: mismo defecto que S-29, con roja propia (fila F-80). Después tanda 3: F-23 + D-8b.
- Contenedor nuevo: npm ci en raíz y tests/sim; una zona.js a la vez; con src cambiado tarda 4–5 min más por Gradle sin red (429): en segundo plano. Cola en worktree; `git fetch` aparte antes del push.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
