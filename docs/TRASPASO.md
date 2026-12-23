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
## F (F30-22dic, releva 23-12) · sucesora: F31, la abre coordinación · sucesora: F31-22dic, la abre coordinación
- PRIMERO: F-76b EN VUELO rev/979e998 (run 51203938230, desde 00:03 UTC). Verde: `node tests/sim/subir.js publicar 979e998` (si se niega por permiso, sha a coordinación) y comprobar releases. Tras publicar, coordinación pasa a Mau los pasos del README del Worker.
- F-80 HECHA en claude/f80-sincronia @ 928f2b392 (sale de 979e998), sin CI: falta su línea en NOVEDADES y turno (S va antes). No se da el chat por igual hasta leer el diagnóstico nuevo de los dos teléfonos.
- SIGUIENTE: F-78 + F-81 (lo leído está en sus filas) → F-82 → D-8b → F-35 → F-BTSINRED (a, b, c) → F-20 resto (3b fuera) → F-23, F-24, F-26 → F-31, F-32 → F-21 resto. De S: F-69, F-70, F-75b, F-79.
- Datos: nexo-private diagnosticos/DIAG_22-12_3693_agregar_y_sincronia.md (quinta tanda); se añade con add_repo.
- Contenedor nuevo: `git branch -f NEXOCHAT origin/NEXOCHAT`; `npm ci` en la raíz y en tests/sim; `kotlin.daemon.jvmargs=-Xmx3g` en ~/.gradle/gradle.properties. Una sola zona.js a la vez. Cola: worktree; `git fetch` en comando aparte antes del push. send_later sí funciona.
- Coordinación: session_011rdCWXNfNnmCzEfKCNEEkD.
