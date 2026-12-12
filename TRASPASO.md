# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 11-12-2026 18:06 México · «Ahora» corregido por la revisora `session_011rdCWThg2Hg5mqb7BE4fH9` (C9). Sesión de trabajo (candado 67deffbc):
`session_011rdCWWHjBk3LjcVyXQqPej` (modo auto). Revisora: `session_011rdCWThg2Hg5mqb7BE4fH9`, relevo de `session_011rdCWX3K3PYHtkww8HGFJY` (por contexto).

## Ahora
- **18:06:** zona de G (rama `g-l2`) corriendo de nuevo → commit → `subir.js revisar`. `/home/user/wt-reglas`: tope de funciones calientes
  + `revisora_c8c9_11-12.patch` listos (zona sellada); el commit lo frena B5: falta modo «Default» del dueño (pedido). Límite 94 %.
- Última APK verde: **APK 3302** (sin cambios de la app). Más de 11 h sin APK. Ningún rev/* en curso.
- Hecho hoy: (a) revert de deslizar P1/P6 (`deslizar` 1388932; envioestado verde 2/2 en local → la roja de #3305 era de deslizar);
  deslizar revertido = NEXOCHAT en la app (subir.js lo niega, B27). Herramientas de deslizar a NEXOCHAT 80bc156. (b) **Reglas v3
  aplicadas** en NEXOCHAT f796fbd + **arreglo B** (B2 usa `es_app.noEsApp`: lo que no toca la app sube directo con `[skip ci]`);
  ganchos.test B22(d) ajustado (Prueba-cambiada en el commit). APROBADOS.json → aplicado (34de3b0). El aviso L1 que aún salga es viejo.
## Cola
a) **G** (archivo grande L2CAP → Wi-Fi a mitad y reanuda): parche al día `docs/parches/G_l2_wifi_11-12.patch` (sobre NEXOCHAT de
   ahora, con NOVEDADES y NexoBlePlugin.kt bajado a 1000 líneas). big.js: antes FALLO / después OK (llega en 2 s, reanuda desde
   368 KB). Zona: solo falló TAMAÑO (1001 líneas, ya arreglado); falta volver a correrla, commit (rama `g-l2`), `subir.js revisar`.
   Kotlin sin compilar aquí (Maven 429): lo compila el CI. Toca .part (T-D1): se guarda 24 h para reanudar → avisar al dueño (seguridad).
a2) **Ruta «todos malos»** (diag 3302 17:24, c95d lan→net→lan→ble): `elegir()` regla 3 toma lan MALO en vez del Bluetooth «en prueba»;
   arreglo S (zona ruta) en `docs/parches/diag3302_todos_malos_11-12.md`. Tren: mientras G está en el CI.
a3) **Cámara (dueño 12-12 00:0x, cambia la opción A de 3171):** «atrás» en la cámara del teléfono → vuelve al CHAT (hoy abre la de NEXO en
   vídeo); el vídeo se graba con los botones de la cámara del teléfono y debe volver a «Antes de enviar». Medir antes si el teléfono
   devuelve vídeo con la llamada actual (solo foto); prueba roja antes. Tras a2.
b) Raíz de Agregar bimodal (0,5/1,5 s al abrir) ≤ 24 h.  c) #3277 `big.js --l2 --mb=4`: ble→ninguno.
d) deslizar P1/P6 de nuevo (su prueba ENVIO P0/P1/P6 cae con ellos: causa por medir), luego P4 → P3 → P2 (H1) → P5
   (`docs/parches/deslizar_sincronia_11-12.md`).  e) sin ✓✓ (`docs/parches/sin_palomas_11-12.patch`).  f) S17 reconecta.js.
g) Tras el reinicio (dom 13-12 02:00): lo demás.
## Esperando al dueño
- Aviso de seguridad de G (.part 24 h). Límite semanal alto: gastar con cabeza hasta el reinicio.

## Cuidado
- Lo manda la revisora: seguir sus mensajes; send_message solo si es indispensable.
- **No mandar a `subir.js revisar` lo que no toca la app.** Zona: run_in_background, una a la vez (B20); esperar con espera.js.
- `git add` y `git commit` en comandos separados; el push, en otro. B19: cambiar una comprobación pide `-m "Prueba-cambiada: …"`.
- NexoBlePlugin.kt está en 1000 líneas justas (TAMAÑO): lo nuevo va en archivos de extensión (Plugin*.kt).
- NOVEDADES cuenta como app (B2). Worktrees: `preflight.js` en cada uno. El nombre NUNCA en el anuncio Bluetooth.
