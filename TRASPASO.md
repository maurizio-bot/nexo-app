# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 20:40 México · por la revisora `session_011rdCWTASoknNQ6EU5TgxnU` (relevo). Sesión de trabajo
de ahora: `session_011rdCWUo2GE5jTXu48YFznz` (auto). Revisora: `session_011rdCWVsqWR38o67HPuPDfs`.

## Ahora
- **Plan del dueño (11-12 20:05–20:40):** 1) forma de trabajo estable y rápida (hoy) · 2) sábado: acabar pendientes, un paquete
  chico por APK, una APK cada ≤ 2 h · 3) domingo (tras el reinicio semanal 02:00): paquetes grandes. Él propone, nosotros ejecutamos
  en tiempo y forma; metas cortas y realistas, cumplirlas sin excusas. Fechas: prueba cerrada en Play ya atrasada (DOC1 del privado).
- **Reglas, ganchos y documentos de proceso CONGELADOS** hasta 3 APK seguidas en ≤ 3 h. Rojo = revert en el acto, sin reintentos.
  Causa de las 14 h sin APK: `docs/parches/apk_14h_raiz_12-12.md`.
- **CI nuevo aplicado (70ba563):** zona ≤ 5 min, CI 12 partes + fail-fast + reuso desde el rojo; mapa solo en NEXOCHAT.
- **a2 en CI** rev/5a94d80 #3309 (desde 20:32). **Compromiso con el dueño: APK de a2 publicada a las 21:00.** APK 3308 (G) verde.
## Cola
a2) **Ruta «todos malos»:** `docs/parches/a2_todos_malos_12-12.patch` (elegir regla 3 en tres escalones, h.prueba aparte, causa
   `todos_malos`; prueba mando.js P7/I5 roja antes, verde después). Su zona iba 162/321 sin rojas suyas (1 ✗ «ESTADOS COMO TIKTOK»:
   ver si es inestable).
a3) **Cámara «atrás» → chat:** `docs/parches/a3_camara_atras_12-12.patch` (camera.js; fotocamara.js (c) cambiada: commit con
   `Prueba-cambiada:`). Vídeo con la cámara del teléfono: `docs/parches/camara_a3_12-12.md` parte 2 (diseño del selector → dueño).
b) Raíz de Agregar bimodal (0,5/1,5 s al abrir) ≤ 24 h.  c) #3277 `big.js --l2 --mb=4`: ble→ninguno.
d) deslizar P1/P6 de nuevo, luego P4 → P3 → P2 (H1) → P5 (`docs/parches/deslizar_sincronia_11-12.md`).
e) sin ✓✓ (`docs/parches/sin_palomas_11-12.patch`).  f) S17 reconecta.js.  g) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Aviso de seguridad de G (.part se guarda 24 h para reanudar). Modo «Default» para B5 (zona_tope_c8c9, si aún hace falta).
- Límite semanal ~94 %: ejecutor barato (salidas cortas, sin relecturas).

## Cuidado
- Lo manda la revisora: seguir sus mensajes. Sesión anterior `session_011rdCWWHjBk3LjcVyXQqPej`: archivarla si ya está quieta.
- `git add`, `git commit` y push en comandos separados. Zona: run_in_background, una a la vez (B20). El gancho B23 niega cualquier
  orden que contenga el nombre del guion de espera en primer plano (incluso grep/sed): usar Read/Grep.
- NexoBlePlugin.kt en 1000 líneas justas: lo nuevo va en Plugin*.kt. El nombre NUNCA en el anuncio Bluetooth.
