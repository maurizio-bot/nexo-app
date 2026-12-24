# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-x, 24-12 ~01:15 UTC, tope de contexto) · sucesora: S-24dic-y (abierta 01:16 UTC; S-24dic-x archivada, todo subido)
- ESPERA: claude/f90c (F-90 c) lista. No subir hasta que coordinación avise de que B publicó el arreglo de Navidad; entonces merge de NEXOCHAT (NOVEDADES: queda solo su bloque), --cambio y `subir.js revisar`
- F-91: claude/f91-evidencia @ 02b63c8d3, pantallas APROBADAS por el dueño (24-12). evidenciapant.js y Kotlin verdes; evidencia.js da OK pero la zona la marca roja solo por #nx-navidad: repetirla con ese arreglo, NOVEDADES, --cambio. Orden de coordinación: Navidad → F-90 c → F-91; si las dos están listas a la vez, juntas
- AHORA: F-135 (reclamada, nada programado), rama desde claude/f90c; plan en nexo-private diagnosticos/ELIMINAR_BLOQUEAR_23-12.md, final. Primero la parte 1
- DESPUÉS: F-97 + F-94 + F-95 (capturas) → SEG-R 8, 5 y 6. SEG-M2 parte 3, guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- B (F54) toca native_mock.js, main.js y ci.js en claude/f132-llamada: sin choque de fondo; junta quien suba después
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Una prueba nueva corre solo si está en la lista de ci.js. CI_RETRY_MAX=-1 al depurar
## F = B y C en TANDAS (F54-24dic, 24-12 ~02:30 UTC, tope de contexto) · sucesora: F55-24dic
- Última APK publicada: 3754 (F-100, saludo de Navidad y arreglo de F-78)
- EN MANO (ALTA, dueño): F-132, claude/f132-llamada @ 0696599, terminada: sus pruebas, llamadas y Kotlin verdes. ESPERA el visto bueno de coordinación a las capturas (nexo-private diagnosticos/capturas/F-132_*_24-12.png). Con él: merge de origin/NEXOCHAT y del rev/* de A que esté en marcha, `zona.js --cambio` (no corrido aún, en segundo plano) y `subir.js revisar`; publica coordinación. Sin probar en teléfono: bloqueado y desde otra app
- Caben DOS revisiones a la vez si la segunda lleva dentro la primera (turno_publicar.js). No juntar más de 3 tareas
- LUEGO: F-133 (primero la causa; detalle en nexo-private diagnosticos/DIAG_3748_tercer_telefono_23-12.md). Pista de F54: el nativo llama de una en una, 12 s cada dirección, y la petición de paso caduca a los 10 s; ya arreglado para direcciones que no se ven (ble_link_view.js, gw_link.js, direccionvieja.js), mirar si queda parte
- F-124, claude/f124-prestado @ 2b15838: 7 puntos con su roja antes de subir (nexo-private auditorias/F-124_internet_prestado_de_paso_24-12.md). F-136. F-112, claude/f112-insiste @ 38bf1c5: roja escrita. F-113 (avisar a A), F-5. claude/f130-buscar no se sube
- A toca native_mock.js, main.js, ci.js y NOVEDADES: junta quien suba después
- zona.js: una a la vez en toda la máquina, y no editar mientras corre. Contenedor nuevo: npm ci en la raíz y en tests/sim; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Una prueba nueva solo corre si está en ci.js
- La cola se empuja en dos órdenes: commit y git fetch, luego push
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): solo si hay bloqueo, decisión, captura, subida o relevo
