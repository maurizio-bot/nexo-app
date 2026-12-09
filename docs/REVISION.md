# Revisión estándar — paso por paso, para cualquier momento

> **Estado (08-12-2026):** VIGENTE y OBLIGATORIO · manda sobre cualquier otra regla de pruebas o subida (ESTANDAR §5–§6 y CLAUDE.md
> remiten aquí) · cambiarlo pide permiso del dueño (bloqueo B5).
>
> **Por qué existe (dueño 08-12):** «llevas más de una semana… en lugar de una prueba, una APK, son 5 o 6 pruebas que fallan, 5 o 6 APK
> que fallan». La noche del 07 al 08-12 no salió ninguna APK: la sesión de arreglos 3247 cambió ~100 archivos y los probó solo al final
> (revisión de 2 h); los fallos salieron de uno en uno (1 → 5 → 2 → …), cada uno con otra vuelta de 2 h. Las reglas estaban escritas;
> no había nada que **impidiera** saltarlas. Ahora cada paso que importa lo hace cumplir un bloqueo (gancho de Claude Code o script
> que se niega), no la memoria de la sesión.

## Los bloqueos (qué impide cada uno)

| # | Bloqueo | Qué impide | Dónde |
|---|---------|------------|-------|
| B1 | Commit con zona | `git commit` con código si la carpeta no pasó **sus** pruebas al momento (`zona.js`) o cambió después | `tests/sim/gancho_bash.js` |
| B2 | Push a NEXOCHAT | Todo push a `NEXOCHAT` que traiga código; solo docs con `[skip ci]` | `tests/sim/gancho_bash.js` |
| B3 | Subida sellada | Subir un árbol distinto del que pasó la revisión completa en verde, o con NEXOCHAT movido con código | `tests/sim/subir.js` |
| B4 | Cierre de turno | Cerrar el turno con código sin commit, commits sin empujar, o el CI de lo subido en rojo / en curso sin revisión programada | `tests/sim/gancho_stop.js` |
| B5 | Bloqueos intocables | Cambiar los archivos de los bloqueos (lista en `tests/sim/guardas.js`) sin que el **dueño lo apruebe en pantalla**; escribir un sello a mano | `gancho_edit.js` + `gancho_bash.js` |
| B6 | Nada escondido | `git commit/push` dentro de `bash -c`, `sh -c`, `eval` o `xargs` (el gancho no vería qué hace) | `tests/sim/gancho_bash.js` |
| B7 | Candado de sesión única | Commit con código o subida de una sesión que no tiene el candado de código (rama `candado-codigo` en GitHub, caduca a las 2 h sin refrescar; quitárselo a otra antes pide permiso al dueño) | `tests/sim/candado.js` + `gancho_bash.js` + `subir.js` |
| B8 | Sello en el CI | Que el CI compile un árbol que no pasó la revisión completa: `subir.js` deja `Sello-revision: <huella>` en un commit y el CI la recalcula al empezar; si no está, para en ~1 min («subido sin revisión») | `tests/sim/sello_ci.js` + `build-apk.yml` (trabajo `sello`) |

Prueba de los bloqueos: `node tests/sim/ganchos.test.js` (también en el CI, `GANCHOS`).

## Cadencia: una APK verde cada 2–3 h, nunca más de 3 h (dueño 09-12)

> **PORQUÉ (medido el 09-12 en las últimas 20 APK verdes, publicadas como nightly-N):** hasta el 05-12 salía una cada 1–5 h (mediana
> 4 h 35 min). Desde el 06-12, cada 8–22 h (3236: 21 h 46 min; 3247: 16 h 43 min; de la 3248 a la siguiente, más de 17 h). Causas:
> (1) **paquetes enormes** («acumular todo en una APK», «APK única» con 5 temas): la revisión completa corre casi todo (~3 h) y cada
> roja cuesta otra vuelta; (2) **CI rojo tras CI rojo** sin volver atrás (3240–3246: 7 seguidos; 3249–3250); (3) **organizar o juntar
> ramas antes** de sacar lo listo. Dueño: «es inaceptable… a lo mucho entre 2 y 3 horas, no más».

1. **Reloj:** con código listo, la siguiente APK verde sale **≤ 3 h** después de la anterior (objetivo 2–3 h), contadas desde la
   publicación de la última verde (`nightly-N` en las releases).
2. **Paquete del tamaño del reloj:** una APK = **una zona y ≤ ~1 h de trabajo**, para que revisión (≤ 40 min) + CI (~35 min) quepan en
   3 h. Si `prepush.js --list` elige más de lo que corre en ~40 min, el paquete es grande: se parte y sale primero lo que ya está en verde.
   Nada de APK «única» con varios temas.
3. **Tren:** al subir, la siguiente zona empieza al momento en otro worktree, sin esperar el CI. Lo listo sale primero; organizar
   documentos, juntar ramas o herramientas internas van después (dueño 08-12: «que no se repita»).
4. **CI rojo:** si el arreglo de raíz no está en ~30 min, se **revierte** (`git revert`) el commit que lo rompió y sale la APK sin él;
   el arreglo va en la siguiente con su «roja antes». Revertir no es parche: devuelve el código a lo que ya pasó el CI. Nunca dos CI
   rojos seguidos por el mismo fallo.
5. **A las 2 h** sin APK verde y con código listo: se para lo nuevo, se cierra el paquete con lo que esté en verde y se sube. **A las
   3 h:** se le avisa al dueño con la causa.
6. **Nada atrapado:** la sesión con código hace commit + push a su rama al menos cada hora (nada solo en el disco o en un worktree);
   la coordinadora no organiza ni junta ramas mientras haya una APK lista sin subir.
7. **Bloqueo pendiente (B9, en cuanto haya candado libre, toca `tests/sim`):** el gancho de inicio y el de cierre de turno muestran las
   horas desde la última APK verde y piden cerrar el paquete a las 2 h con código sin subir.

## Los pasos

### Paso 0 — Al empezar la sesión
1. Leer el TRASPASO de `ESTADO.md` de **origin/NEXOCHAT** (no el local) y `list_sessions`: si otra sesión está tocando código, **esta no
   toca código** (solo una a la vez; la coordinadora decide cuál). PORQUÉ: el 08-12 tres sesiones a la vez se rompían pruebas entre sí.
2. Ramas de otras sesiones con trabajo sin subir: se juntan antes de empezar nada nuevo.
3. `node tests/sim/preflight.js [--kotlin]` antes de la primera prueba.
4. **Si la sesión va a tocar código: `node tests/sim/candado.js tomar <tema>`** (B7). Si lo tiene otra sesión viva, esta no toca código;
   si esa sesión ya cerró sin soltarlo, `tomar --forzar` (el dueño lo aprueba) o esperar a que caduque (2 h). `zona.js` y `subir.js`
   lo refrescan. `node tests/sim/candado.js` dice quién lo tiene.

### Paso 1 — Antes de cambiar código
1. **Arreglo de un fallo:** primero la prueba que lo reproduce y sale **roja** (ESTANDAR §5.1). Sin roja antes, no hay arreglo.
2. **Cambio de texto o clave:** grep de las pruebas que dependen de él (ESTANDAR §5.7).
3. **Kotlin:** compilar sus tipos antes de pasar a otra zona.
4. Cambios **chicos y por zona**: un paquete = una zona. Nada de 100 archivos de golpe.

### Paso 2 — Después de CADA cambio (o paquete de una zona), antes del commit — **B1**
1. `node tests/sim/zona.js` → corre, con la misma regla fija de `prepush.js`, las pruebas de lo que cambió desde el último commit.
2. **Verde** → `✓ ZONA EN VERDE` y queda sellada; el commit se hace **sin tocar nada más** (cualquier cambio rompe el sello).
3. **Rojo** → se arregla ahí mismo y se repite. El commit con código **se niega** mientras no esté en verde.
4. Una prueba que falla también en NEXOCHAT (inestable o rota de antes) **se arregla** (esperas fijas → esperar el hecho), no se
   «repite hasta que pase». PORQUÉ: el 08-12 dos rojas eran de esas y cada una costó una vuelta de 2 h.

### Paso 3 — Commit y push a la rama de la sesión, al momento — **B4**
Cada commit se empuja a la rama de la sesión en ese momento. El turno no se cierra con código sin commit ni commits sin empujar.

### Paso 4 — Juntar ramas (de otra sesión o NEXOCHAT)
1. `git merge`; si choca, se resuelve y vale el paso 2 (zona sobre todo lo que entra) antes del commit.
2. Lo juntado entra entero en la revisión completa del paso 5.

### Paso 5 — Antes de una APK: revisión completa — **B3**
1. `NOVEDADES.md` (bloque `<!-- APK -->`, ≤ 500 caracteres, solo español) **antes** de la revisión: cuenta en el sello.
2. `node tests/sim/prepush.js` **completo** (sin `--base`). Verde = sella el árbol. Rojo = paso 2 con la falla y se repite el 5.
3. Mientras corre, **nada** cambia en esa carpeta (si cambia, no sella). El trabajo siguiente va en otro worktree.
4. Con los pasos 2–3 cumplidos, la revisión completa debe salir **verde a la primera**; si sale roja, se anota la causa en el TRASPASO
   (qué paso no la vio) para cerrar ese hueco.

### Paso 6 — Subir y vigilar el CI — **B2, B3, B4**
1. Subir **solo** con `node tests/sim/subir.js` (niega si el árbol no es el sellado o NEXOCHAT trae código nuevo).
2. Al momento: `send_later` a ~35 min y `node tests/sim/ci_aviso.js <trigger_id>`. El turno no se cierra sin esto.
3. CI **rojo** → se arregla ya (paso 2 → 5 → 6), sin esperar al dueño. CI **verde** → NOVEDADES al historial con su número y TRASPASO.

### Paso 7 — Solo documentos
Commit con `[skip ci]` en el último commit; push directo a NEXOCHAT permitido solo así (B2).

### Paso 8 — Cerrar turno o sesión — **B4**
Nada de código sin commit, nada sin empujar, CI de lo subido verde o con revisión programada, TRASPASO al día. Al cerrar la sesión:
`node tests/sim/candado.js soltar` (B7).

### Paso 9 — Cambiar estas reglas o los bloqueos — **B5**
Solo con aprobación del dueño en pantalla (el gancho la pide). Al cerrar una revisión que encontró un paso saltado: se añade su
bloqueo aquí (dueño 08-12: «forzada, no confiada a que la sesión se acuerde»).

## Aprobados por el dueño (08-12)
- **B7 y B8:** «si realmente limitan los errores, las aplicas». Limitan: B7 cierra la causa de los choques del 07-12 y 08-12 (dos o tres
  sesiones tocando código a la vez); B8 hace que el sello valga también fuera de los ganchos (cualquier push a NEXOCHAT) y, de paso,
  `subir.js` niega archivos sin seguimiento que entran en las pruebas (pasaban aquí y no llegaban al CI).
