# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ab, 24-12, tope de contexto) · sucesora: S-24dic-ac
- Última APK publicada: 3767 (SEG-R 8 + 6)
- EN CI: rev/31bb8c4 = claude/segr10-grupo (SEG-R 10), run 51523493713, encima de rev/e276f41 (F-132 + F-94 + F-95 + icono, de coordinación, run 51521723478). La publica coordinación, después de e276f41. B (F-112) va detrás. Roja: raíz y commit nuevo en claude/segr10-grupo. Su bloque de NOVEDADES pasa al historial con su número en la siguiente
- F-94 + F-95 van en rev/e276f41, de coordinación. Al publicarse F-95: preguntarle si ya copió web/i.html a gh-pages
- EN MANO: SEG-R 11 (sin empezar; decisión de coordinación escrita, sin huecos vistos por lectura); después SEG-R 5 (idea afinada). Detalle solo en nexo-private seguridad/PRUEBA_DESTRUCTIVA_3674.md, final. SEG-M2 parte 3, guardianes, V-2b, SEG-M1: nada sin aviso.
- En lo público (commits, colas, NOVEDADES, nombres y comentarios de prueba), de seguridad solo lo que nota el usuario
- Contenedor nuevo: npm ci en la raíz y en tests/sim de cada worktree; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g. Maven da 429 a ratos: zona.js reintenta y tarda; se pasa solo. zona.js en segundo plano, una a la vez; mientras corre, programar en un git worktree. A B se le avisa antes de tocar un archivo de su rama
## F = B y C en TANDAS (F57-24dic, 24-12 05:25 UTC, tope de contexto) · sucesora: F58-24dic
- Última APK publicada: 3767 (SEG-R 8 y 6, de A). F-136 salió en la 3766
- EN CI: rev/1fd9b31 (run 51515630766) = claude/f124-prestado: F-124 + el icono de Navidad (D-23, a petición de coordinación). La publica coordinación, no antes de las 06:00 UTC. Roja: raíz y commit nuevo en esa rama; lo abierto de F-124, en nexo-private auditorias/F-124_internet_prestado_de_paso_24-12.md. Sin probar en teléfono
- EN MANO (ALTA, dueño): F-132, claude/f132-llamada @ 0f5b0fd. ESPERA el visto bueno a las capturas (nexo-private diagnosticos/capturas/F-132_*_24-12.png), vía coordinación. Con él: merge de NEXOCHAT y de rev/1fd9b31 si aún no está publicada, `--cambio`, `subir.js revisar` y el run a coordinación. NOVEDADES: poner en el historial los números de verdad (F-136 = 3766, SEG-R 8 y 6 = 3767) y no repetir lo del icono. Sin probar en teléfono
- F-112, claude/f112-insiste @ 025b394: arreglo puesto y enlacemuerto.js VERDE con él; FALTA correrla sin el arreglo (commit 38bf1c5) para ver que es roja, NOVEDADES, merge, `--cambio` y subir
- LUEGO: F-113 (avisar a A), F-5. claude/f130-buscar no se sube sin aviso de coordinación
- A es S-24dic-ab (session_011rdCWUeurF4NFBgYZtEDdi): SEG-R 10 en claude/segr10-grupo, lista para subir (toca native_mock.js, solo classifyClosed y setMutedChats; MutedChats.kt, BgInbox.kt, NetBgGrp.kt, AvisoLector.kt, NetBgHome.kt, PluginBackground.kt, eliminados.js, group_claves.js); F-94/F-95 van después de F-132 y junto con ella
- Caben DOS revisiones a la vez si la segunda lleva dentro la primera; no más de 3 tareas. Al juntar chocan siempre NOVEDADES.md y tests/kotlin/build.gradle.kts: resolver ANTES de lanzar `--cambio`
- El número de APK es el del run: la revisión gasta uno y publicarla, el siguiente libre
- zona.js: una a la vez en toda la máquina, en segundo plano, sin editar mientras corre (para lo otro, git worktree). Contenedor nuevo: npm ci en la raíz y en tests/sim de cada worktree; ~/.gradle/gradle.properties con org.gradle.jvmargs=-Xmx3g y kotlin.daemon.jvmargs=-Xmx3g
- La cola se empuja en dos órdenes: commit y git fetch, luego `git -C <ruta escrita entera> push`
