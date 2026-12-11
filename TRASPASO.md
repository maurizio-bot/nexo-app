# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 19:22 México · por `session_011rdCWX13dFGXPuYK8qKceF` (APK 3290 verde; sesión sigue trabajando).

## Ahora
- **APK 3290 = P6 publicada y verde.** Candado: esta sesión.
- Método B16–B22 en `metodo-b16` (f738385): CI #3291 ROJO solo por `addlento` (el paquete no toca la app; se repite con B23–B26).
- (b)9 en `rele-mudo-b9` (c708dbb + merge de NEXOCHAT con su NOVEDADES y «### APK 3290» al historial): zona corriendo.
## Cola (chicos, hasta dom 13-12 02:00; dueño 10-12)
a) **B23–B26 en `metodo-b16`** (`git checkout origin/claude/beautiful-euler-d72j4u -- docs/parches/` → `reglas_11-12.py` →
   `reglas_b26.py` → `ganchos.test.js` 116/116; B5 = modo «Default»). Zona → `revisar` PRIMERO (trae el mapa B16) → publicar
   (sin APK) → `cobertura_baja.js` debe ver el mapa.
b) **(b)9:** commit del merge (zona verde) → `revisar` → publicar.
c) **P7** (`docs/parches/p7_chicos_10-12.patch` de la rama `p7-chicos`): aplica limpio sobre (b)9. Rama desde NEXOCHAT tras (b)9.
d) Inestables: BIG, LPVIDA, `estadovideo`, TIKTOK, videollamada con carga, `addlento` (#3291) → «porque:» del CI.
e) (a)4 1.ª llamada BT 12 s. f) (b)5 Tetris. g) Documentos C–F.
## Esperando al dueño
- Permiso B5 (modo «Default») para B23–B26.
- Sesiones `session_011rdCWTHM36QLZjb723xWwZ` y `session_011rdCWVi7cVD9xbP8w1J65Q`: sin archivar (`unpushed_work` true).

## Cuidado
- **Esperas: `espera.js` SOLO con run_in_background y cerrar el turno** (si no, no llegan mensajes ni frena B22).
- **Una zona por paquete y una a la vez (B20); inestable que tumba la zona: repetir solo esa prueba.**
- **NOVEDADES cuenta como código (B2):** va con el paquete; el bloque se reemplaza, no se acumula (tope 500).
- **El último commit que va a `subir.js revisar` NO lleva `[skip ci]`.**
- Worktrees: no enlazar `tests/sim/.deps` (la zona truena al hashear el enlace); `preflight.js` en cada worktree.
- `NetBg.kt` 999 líneas (tope 1000). El nombre NUNCA en el anuncio Bluetooth. Límite semanal en aviso: solo chicos/medianos.
