# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ac, 24-12 07:00 UTC, tope de contexto) · sucesora: S-24dic-ad
- Publicadas: SEG-R 10 y SEG-R 11 (rev/47b4c32). web/i.html ya está en gh-pages. Nada de A en CI
- 1.º SEG-R 12 (sin empezar): decisión, límites y diseño SOLO en nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md, final. Rama nueva desde NEXOCHAT; ampliar cerradadequien.js
- 2.º F-85 paso 2 + F-143, claude/f85-identificaciones @ a419aa1: causas 1 y 2 arregladas (identificaciones.js roja antes, verde ahora; repartoauth.js verde; Kotlin verde; NOVEDADES puestas). FALTA: ir poco a poco tras una pausa por límite, F-143 y lectura en frío. Detalle: nexo-private diagnosticos/F-85_paso2_24-12.md
- 3.º SEG-R 5 (idea en el privado). SEG-S cuando entre F-124. SEG-M2 parte 3, guardianes, V-2b, SEG-M1: nada sin aviso
- SUBIDA: SEG-R 12 y F-85 + F-143 salen JUNTAS (2 tareas por subida, 3 como máximo); una sola si el CI lleva parado más de 15 min
- En lo público, de seguridad solo lo que nota el usuario. Contenedor nuevo: lo mismo que dice F abajo; no poner `timeout` corto a zona.js: tras la prueba compila Kotlin (unos 5 min) y sin eso no sella
## F = B y C en TANDAS (F57-24dic, 24-12 05:25 UTC, tope de contexto) · sucesora: F58-24dic
- Última APK publicada: 3767 (SEG-R 8 y 6, de A). F-136 salió en la 3766
- rev/1fd9b31 (F-124) salió ROJA y se quitó: arreglar en claude/f124-prestado (S21, D1 y eliminargrupo). F-132 aprobada: va con F-94, F-95 y el icono en rev/e276f41 (coordinación)
- F-112, claude/f112-insiste @ 025b394: arreglo puesto y enlacemuerto.js VERDE con él; FALTA correrla sin el arreglo (commit 38bf1c5) para ver que es roja, NOVEDADES, merge, `--cambio` y subir
- LUEGO: F-113 (avisar a A), F-5. claude/f130-buscar no se sube sin aviso de coordinación
- A es S-24dic-ab (session_011rdCWUeurF4NFBgYZtEDdi): SEG-R 10 en claude/segr10-grupo, lista para subir (toca native_mock.js, solo classifyClosed y setMutedChats; MutedChats.kt, BgInbox.kt, NetBgGrp.kt, AvisoLector.kt, NetBgHome.kt, PluginBackground.kt, eliminados.js, group_claves.js); F-94/F-95 van después de F-132 y junto con ella
- Caben DOS revisiones a la vez si la segunda lleva dentro la primera; no más de 3 tareas. Al juntar chocan siempre NOVEDADES.md y tests/kotlin/build.gradle.kts: resolver ANTES de lanzar `--cambio`
- El número de APK es el del run: la revisión gasta uno y publicarla, el siguiente libre
- zona.js: una a la vez en toda la máquina, en segundo plano, sin editar mientras corre (para lo otro, git worktree). Contenedor nuevo: npm ci en la raíz y en tests/sim de cada worktree; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g
- La cola se empuja en dos órdenes: commit y git fetch, luego `git -C <ruta escrita entera> push`
