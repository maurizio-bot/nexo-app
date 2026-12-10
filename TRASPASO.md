# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 10-12-2026 17:28 México · por `session_011rdCWTDiktwPaymxPnS69n` (cierre por contexto, pedido del dueño).

## Ahora
- APK 3288 = (b)8 publicada y verde. Candado suelto.
## Cola (chicos, hasta dom 13-12 02:00; dueño 10-12)
a) **P6 SOLO a revisión:** rama `p6-sin-clave` (d324812, zona verde; roja antes 9 fallos → 9/9 `p6sinclave.js`). Falta: juntar
   NEXOCHAT (trae (b)8) y NOVEDADES: el bloque `<!-- APK -->` se REEMPLAZA por la línea de P6 («Con un contacto que aún no
   actualiza la app, tu mensaje espera sin reintentar sin parar y sale solo en cuanto él abre la app.») y «### APK 3288» al
   historial (su línea es la del bloque actual). Zona → `subir.js revisar` → publicar.
b) **Método B16–B21** (rama `metodo-b16`, `docs/parches/metodo_aplicado.patch`, zona verde aquí; roja antes 82/85 → 85/85): falta
   el commit (B5 → modo «Default»). Y **«Nunca parado» B22**: ya está en la rama `nunca-parado` (786c41f); no reescribirlo.
c) **(b)9 en su propio paquete:** `docs/parches/b9_rele_mudo_v2_10-12.patch` en la rama `rele-mudo` (bc945c4). Rama desde NEXOCHAT,
   `git apply`, roja antes (`relemudo.js builds/<3288>`: 7 fallos), verde 8/8 + `bgcupo.js` OK, zona, revisar. Añade a lo del
   parche v1: aviso temprano por OK (no por rxAt: pregunta «pb» y OK prueban que lo que mando llega; `_dropSilent` porOk) y el
   «sin OK» cuenta aunque otros confirmen antes (antes el temporizador se borraba y el mudo nunca bajaba); `bgcupo` C2 cuenta solo
   los 3 textos (medido: el 4.º sobre es el estado kind 30078 `d:nx`, legítimo) → commit con `Prueba-cambiada:`.
d) **P7** ya escrito en la rama `p7-chicos` (677b4e8).
e) Inestables: BIG (24 MB Wi-Fi), LPVIDA (zombi con transferencia), `estadovideo` 3200, TIKTOK 3230 y videollamada con carga: pasan
   solas → «porque:» del CI. f) (a)4 1.ª llamada BT 12 s. g) (b)5 Tetris. h) Documentos C–F.
## Esperando al dueño
- Sesión `session_011rdCWTHM36QLZjb723xWwZ` («Sigue: (b)8…»): no se archivó (`unpushed_work` true; lo suyo salió en la 3288).
  `session_011rdCWVi7cVD9xbP8w1J65Q` («¿Lo autorizas?»): tampoco.

## Cuidado
- **Una zona por paquete; si una inestable tumba la zona, repetir solo esa prueba, no la zona entera** (dueño 10-12).
- **NOVEDADES cuenta como código (B2):** va con el paquete, nunca `[skip ci]` a NEXOCHAT. El bloque se reemplaza, no se acumula
  (CI #3286 rojo por 588 > 500).
- **El último commit de una rama que va a `subir.js revisar` NO puede llevar `[skip ci]`:** GitHub no corre el CI (rev/10c51a1).
- Ninguna espera sin trabajo en paralelo (worktree aparte, sin correr pruebas). Al dueño: al EMPEZAR, al TERMINAR y con APK VERDE.
- Zona sin mapa (hasta B16): ~1 h. `setsid nohup` + `espera.js --log`. `subir.js publicar` desde worktree limpio (sin `.deps` enlazado).
- Límite SEMANAL en aviso: solo chicos/medianos. `NetBg.kt` 999 líneas (tope 1000). El nombre NUNCA en el anuncio Bluetooth.
