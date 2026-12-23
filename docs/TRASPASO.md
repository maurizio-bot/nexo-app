# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-a session_011rdCWWArwvaNfCZuexxJff, releva 23-12) · sucesora: S-23dic-b
- PRIMERO: rev/dd2c449 (run 51208927092, lanzado 00:31 UTC; a las 00:50 seguía corriendo) = tanda 1: F-75b + F-69 + F-70 + F-80, rama claude/f-75b-f-69-f-70. No sondear: send_later. Verde: `node tests/sim/subir.js publicar dd2c449` (negado: sha a coordinación), comprobar la APK, filas a hecha, aviso a coordinación. Rojo: TANDAS regla 4 (F-80 es de B)
- Mirar en ese CI: notify --via=lan ya sin la excusa de la app cerrada, y bandejabtfoto (4 partes, nueva)
- D-22 Navidad: HECHA y subida en claude/d22-navidad 73ba411 (adornos.js roja 4977915 → verde ×2). Captura enviada a coordinación 00:46 UTC (rama claude/d22-captura, no se junta; borrarla al publicar): sin su visto NO se publica. Falta: NOVEDADES, juntar con la tanda y rev/*. Kotlin sin compilar en local (Maven da 429; D-22 no toca Kotlin)
- NOVEDADES: falta «### APK 3697» en el historial (aviso B26); va con el siguiente paquete
- SIGUIENTE, sin esperar al CI: F-79 (diseño y roja en su fila; toca i18n *_b.js igual que D-22: poner sus claves lejos de nav_ok/ad_*), luego tanda 3
- Sin medir en teléfono: batería y servicio sin la app (LanSinApp, F-69), foto por Bluetooth con la app cerrada (F-70)
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; npm ci en raíz y tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Cola: worktree, `git fetch` en comando aparte
- zona.js con src cambiado tarda ~7 min por los reintentos de Maven: en segundo plano. nexo-private: add_repo y clone --depth 1
- V-2b, SEG-M1, SEG-M2 y SEG-N: no se programan hasta que coordinación diga que el dueño dio el sí. SEG-A: niega solo con «Almacén en sombra… =0» en diagnósticos reales con APK 3681 o posterior
## F (F31-22dic, B en TANDAS; releva 23-12) · sucesora: F32-23dic
- APK 3697 = F-76b. Tanda 1 (rev/dd2c449) ROJA: S-29 era mía, arreglada; L2CAP, caminos.js y esperas.js las lleva A (S-23dic-b, session_011rdCWU2zNGpxamcXq4PsFA).
- LISTO claude/f24-mios @ 426ffb325 = F-80 + arreglo S-29 + F-24 + F-21 resto + NOVEDADES. La junta y sube A con lo suyo; si no puede y el turno está libre, súbela tú.
- PRIMERO: S4 de llamada2cerrada.js y f76_candidatos de callp2p.js (fila F-76b). S4: si es de la app, arreglo con roja en el próximo rev; si es de la prueba, causa con roja fija. No aflojar.
- LUEGO: _syncHasIt (ble_sync.js) pasa a ✓✓ un archivo en ✓ con solo su huella: mismo defecto que S-29, con roja propia (fila F-80). Después tanda 3: F-23 + D-8b.
- Contenedor nuevo: npm ci en raíz y tests/sim; una zona.js a la vez; con src cambiado tarda 4–5 min más por Gradle sin red (429): en segundo plano. Cola en worktree; `git fetch` aparte antes del push.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
