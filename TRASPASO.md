# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 19:42 México · por `session_011rdCWX13dFGXPuYK8qKceF` (cierre por contexto, ~190 000 tokens).

## Ahora
- **APK 3290 = P6 publicada y verde.** Candado suelto.
- **Método B16–B26** (`metodo-b16`, con NEXOCHAT dentro) **en revisión: rev/b28afaa** (lanzada 19:41; el #3291 anterior salió rojo
  solo por `addlento`, el paquete no toca la app). Al empezar: `node tests/sim/ci_aviso.js`; si sigue en curso, `send_later` +
  `ci_aviso.js <trigger_id>` propio. Verde → `subir.js publicar b28afaa` (sale sin APK) → `cobertura_baja.js` debe ver el mapa (B16).
## Cola (chicos, hasta dom 13-12 02:00; dueño 10-12)
a) **(b)9** en `rele-mudo-b9` (e7a19c4, zona VERDE, con NEXOCHAT/P6 y su NOVEDADES + «### APK 3290» al historial). Tras publicar el
   método: juntar NEXOCHAT (solo herramientas, no cambia la huella) → `subir.js revisar` → publicar. Roja antes medida: relemudo 7
   fallos con la 3288 → 8/8; bgcupo OK.
b) **P7** (`docs/parches/p7_chicos_10-12.patch`, rama `p7-chicos`): aplica limpio sobre (b)9. Rama desde NEXOCHAT tras (b)9, roja
   antes, zona, revisar. Su NOVEDADES reemplaza la de (b)9 y pasa (b)9 al historial con su número.
c) Inestables: BIG, LPVIDA, `estadovideo`, TIKTOK, videollamada con carga, `addlento` (#3291) → «porque:» del CI.
d) (a)4 1.ª llamada BT 12 s. e) (b)5 Tetris. f) Documentos C–F.
## Esperando al dueño
- Sesiones `session_011rdCWTHM36QLZjb723xWwZ` y `session_011rdCWVi7cVD9xbP8w1J65Q`: sin archivar (`unpushed_work` true).

## Cuidado
- **Esperas: `espera.js` SOLO con run_in_background y cerrar el turno** (B23; si no, no llegan mensajes ni frena B22).
- **Una zona a la vez (B20); inestable que tumba la zona: repetir solo esa prueba.**
- **NOVEDADES cuenta como código (B2):** va con el paquete; el bloque se reemplaza, no se acumula (tope 500; B24).
- **El último commit que va a `subir.js revisar` NO lleva `[skip ci]`.** APK verde → TRASPASO y AREAS ya (B26).
- Worktrees: no enlazar `tests/sim/.deps` ni `node_modules` (la zona truena al hashear el enlace); `preflight.js` en cada worktree.
- `require('./tests/sim/ci.js')` CORRE el CI entero: para la sintaxis, `node --check`.
- `NetBg.kt` 999 líneas (tope 1000). El nombre NUNCA en el anuncio Bluetooth. Límite semanal en aviso: solo chicos/medianos.
