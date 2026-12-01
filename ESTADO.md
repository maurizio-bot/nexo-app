# 📌 ESTADO ACTUAL DE NEXO — LEER ESTO PRIMERO

> **Este archivo es el punto de encuentro entre el Claude de la compu (Claude Code) y el Claude del teléfono.**
> Quien entre —sea quien sea— lo PRIMERO que hace es leer este archivo para saber en qué punto está el proyecto.
> Vive en GitHub (rama `NEXOCHAT`), así que los dos lo pueden leer desde donde estén.

## ⭐ Regla del dueño (prioridad SIEMPRE)
**Funcional y robustez primero.** El error que aparece se resuelve **en el momento**, no se dejan cabos sueltos.
No preguntar «¿qué priorizo?» cuando hay un error o algo roto: se corrige. (Monetización/entretenimiento van después de que lo funcional esté firme.)

## 🔄 Cómo usar este archivo (la regla)
- **Claude de la compu (yo, Claude Code):** actualizo este archivo al terminar cada bloque de trabajo y lo subo a GitHub. Es lo primero que leo al empezar.
- **Claude del teléfono:** leé este archivo primero (pedí «traé la última versión de `ESTADO.md` de GitHub»). Si hacés algo nuevo:
  1. Anotalo en el apartado **«⚠️ Trabajo del teléfono sin subir»** de abajo.
  2. **Si podés escribir en GitHub:** commiteá tu trabajo a una rama (p. ej. `monetizacion-telefono`) y anotá acá el nombre de la rama. Así el de la compu lo trae.
  3. **Si solo podés leer GitHub:** avisale al dueño que el trabajo quedó en el teléfono, para que lo pegue en la compu. (Si no se sube a GitHub, el otro Claude NO lo puede ver.)
- **Dueño (Maurizio):** si trabajaste en el teléfono y quedó algo sin subir, decímelo en la compu y lo integro.

---

## Dónde estamos (actualizado: 2026-12-01 ~13:30, México)

### TRASPASO (empezar una sesión limpia desde aquí; MÁXIMO ~60 líneas: lo viejo pasa a `docs/historial/`)
Lo anterior a este bloque, con el detalle de cada arreglo: `docs/historial/ESTADO_traspaso_hasta_2026-12-01.md`.
- **Último publicado:** APK 3197 (01-12 ~13:00). **APK 3201** (push 14:07 México, CI ~15:35, run 46734083666; se cancelaron 3198–3200 para juntar todo, pedido
  del dueño: «E1, E2 y modo sol en una sola APK»): hora de enlaces, videollamada en cuadros, ✓✓ con clave pendiente, relé del puente,
  burbujas juntas con un solo «Reintentar», E1+E1b (medición `[CALIDAD]`), E2 (aviso `cq` + «⚠ Señal débil…»), MODO SOL (sensor de luz,
  `modo_sol.js`, `PluginLight.kt`, Ajustes → Apariencia). Kotlin compilado aquí (`tests/kotlin-android`, gradle compileKotlin ✓).
- **Siguiente (cambio de caminos):** con los diagnósticos `[CALIDAD]` de la 3201, afinar los umbrales de partida (plan §2). E3 (preparar y
  cambiar) y E4 (llamada que cambia de camino) tras el reinicio del sáb 06-12. Modo sol: la paleta es inversión con fotos/burbujas
  vueltas a invertir; los emojis dentro del texto de los OTROS salen con el color invertido (límite conocido; paleta propia si el dueño
  la pide). Capturas: `tests/sim/sol_shots.js`.
- **Esperando al dueño:** ECO al hablar desde el vivo en grupo (Samsung+vivo+tablet): no hay reenvío en la malla → lo devuelve el
  altavoz de OTRO teléfono; se le pidió probar vivo↔Samsung y vivo↔tablet de a dos + diagnósticos de los tres.
- **Tras el reinicio del límite (sáb 06-12 ~02:00 México):** E3 y E4 del plan (preparar/cambiar y llamada que cambia de camino); y con el otro solo con internet
  prestado, preferir Jump BT→puente→Wi-Fi local (la tablet tenía la ruta y eligió relés; el S24 eligió gw). Decir el costo antes.
- **Barato, cuando haya un rato:** `native_mock` `opts.dialWaitsRange` (hoy solo en `llamarsinenlace.js`) como lo normal del
  simulador (toca muchas pruebas).
- **Decisiones del dueño vigentes:** «leído» sin entregar = A (espera al siguiente enlace, no dispara búsqueda). (29-11) MiroFish NO;
  foto de GRUPO en grande SÍ; donaciones SÍ (falta la plática de cómo cobrar); correos de probadores AÚN NO; pistas de primer uso SÍ.
  PENDIENTE suyo: qué se congela del plan «Proof of Reliability».
- **Contenedor nuevo:** `npm ci` (raíz y `tests/sim`); `tests/sim/build.sh` (wip) antes de cualquier prueba; enlace de Chromium
  (`/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/` → los de `chromium_headless_shell-1243/chrome-headless-shell-linux64/`,
  `headless_shell` → `chrome-headless-shell`); Gradle: `~/.gradle/init.d/repos.gradle` con el espejo
  `https://maven-central.storage-download.googleapis.com/maven2` (+ `--refresh-dependencies`; si el portal está bloqueado, lo compila el
  CI). OJO: trabajar sobre `origin/NEXOCHAT` (puede haber una rama local vieja). Privado: `add_repo` + clonar en `/home/user/nexo-private`.

## ✅ Trabajo del teléfono — YA INTEGRADO
> Acá se anota lo que se hizo en el teléfono y se trajo al repo.

- **[✅ 04-11] Monetización + entretenimiento** — el dueño avanzó el plan en el teléfono; se integró a `nexo-private/negocio/MONETIZACION_Y_ENTRETENIMIENTO.md`. Tiene las fuentes de ingreso (Fundador 199 MXN, Negocios, etc.), el modo entretenimiento para el **15-nov** (sala de juegos: Conecta 4 + piedra-papel-tijera) y una **checklist de decisiones del dueño**.

---

## Documentos de referencia (el detalle largo)
- `docs/AREAS.md` — lo que falta, por área (lista 🔴 al día).
- `NOVEDADES.md` / `docs/PROGRESO.md` — lo de cada APK; bases estables y cómo volver.
- `docs/historial/` — lo viejo (traspasos, PENDIENTES y PROGRESO completos hasta el 01-12).
- `docs/ROBUSTEZ.md` — índice de robustez, mediciones y rutina diaria.
- `nexo-private/seguridad/AUDITORIA_FINAL_2026-11-23.md` — última auditoría completa (anterior: `AUDITORIA_COMPLETA_03-11.md`).
- `CLAUDE.md` — instrucciones del proyecto.
