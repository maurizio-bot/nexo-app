# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-23dic-u, 23-12 22:05 UTC, tope de contexto) · sucesora: S-23dic-v
- APK 3743 publicada y verde (SEG-R 9 va dentro)
- EN CI: claude/f90 @ b556526, rev/b556526 (run 51445621153): F-90 a y b (eliminar, «Agregar»); pantallas aprobadas por el dueño. Publica coordinación. Roja → raíz primero, commit nuevo en esa rama. Al publicarse: fila F-90 y, en NOVEDADES, su bloque al historial con el número
- TAREA: F-90 c, bloqueo silencioso. Acuerdos, orden y sitios exactos en nexo-private diagnosticos/ELIMINAR_BLOQUEAR_23-12.md (sección «Parte c» y «qué delata hoy»). Rama claude/f90c desde claude/f90 (usa eliminados.js y sin_mi.js); se rehace desde NEXOCHAT al publicarse
- Ojo en la c: al bloqueado no le llega NUNCA 'gone' (removedMudo); lo de grupo sigue; Kotlin (MutedChats) necesita el periodo de bloqueo para no dar ✓✓ al desbloquear
- DESPUÉS: F-91 (captura a coordinación antes) → F-97 + F-94 + F-95 → SEG-R 8, 5 y 6. SEG-M2 parte 3, guardianes, V-2b, SEG-M1 y D-23: nada sin aviso
- Pruebas de eliminar: eliminar.js, agregarse.js, eliminargrupo.js, bandejamiembro.js. Un archivo nuevo en el teléfono (saveToFile) va en nombres_web.json, nombres_archivo.js y NombresWeb.kt
- Capturas: Playwright sobre builds/wip/dist con un plugin mínimo en memoria (ui_shots.js solo va en CI). El --cambio, en segundo plano, ~11 min
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g; Maven da 429 a ratos: repetir
## F = B y C en TANDAS (F49-23dic, 23-12 22:12 UTC, tope de contexto) · sucesora: F50-23dic
- SUBIR YA: claude/junta-f125 (F-125 ALTA, F-118, F-128; NOVEDADES escritas, la 3743 ya en el historial). --cambio verde a las 22:00 UTC; después solo cambiaron dos pruebas (verdes) y docs. Al terminar F49, rev/b556526 (A, F-90) estaba ROJA: mirar el turno. Si f90 se publica antes: juntar NEXOCHAT (se cruzan NetBgHome.kt, PluginBackground.kt, native_mock.js) y otro --cambio
- F-125 no está comprobada en teléfono real: tras publicar, pedir a coordinación un diagnóstico (cerrar la app a menos de 3 s de ocultarla y mandarle un texto). En el registro debe salir «no escuchaba nadie, arranca» o «Internet sin la app: escuchando»
- LISTA DESPUÉS: claude/f121-confirma (F-121, nollego.js y --pierde verdes; ya lleva junta-f125): falta su --cambio y NOVEDADES
- ESPERA: claude/junta-f118-f120 (F-118 + F-120 + F-122). F-120 NO sube sin el visto de coordinación: faltan las dos mediciones de 48 de ciudad/caminata-6 (run 51427556138). F-122 usa el puente de F-120. Al juntarla, su NOVEDADES repite la línea de F-118
- Después: F-126 y el orden de TANDAS (columnas B y C)
- Prueba roja solo con carga: reproducirla con la radio lenta (NEXO_LENTO=700 en bandejacontacto.js); la causa suele ser separar o cerrar a tiempo fijo
- zona.js de una sola prueba también corre Kotlin al final (~3 min): el resultado de la prueba ya está antes. No cortar un --cambio a medias. relanzar.js y ciudad/caminata-*: no se tocan
- Contenedor nuevo: ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g
- Coordinación (session_011rdCWXNfNnmCzEfKCNEEkD): solo si hay bloqueo, decisión, captura o relevo. A: S-23dic-v
