# NEXO / Nexbeat

App de mensajería P2P por Bluetooth LE (Capacitor 5 + plugin nativo Kotlin `plugins/nexo-ble`).
**Todas las reglas de trabajo, con su PORQUÉ, están en `docs/ESTANDAR.md`** (se lee por secciones cuando haga falta). Aquí, solo lo de
cada sesión; si algo de aquí y de ESTANDAR choca, se corrige ESTANDAR y gana lo más reciente.

## Siempre
- **TODO en español** (también lo que se escribe entre herramientas) y **en silencio**: sin comentarios intermedios; escribirle al dueño
  solo al terminar o para una decisión suya. **Respuestas cortas:** solo lo preguntado, en pocas líneas (ESTANDAR §3.4–3.5).
- **Horas siempre en hora de México** (Ciudad de México, UTC−6); lo de GitHub o los avisos (UTC) se convierte antes de decírselo.
- **Principio: Nexbeat = TODOS los caminos** para mantenerse comunicado (Bluetooth, Wi-Fi, Wi-Fi Direct, internet, puente…). Nunca
  proponer ni hacer nada para cerrar o recortar caminos: se mide si cada camino FUNCIONA para arreglarlo. Cambiar de camino, solo con
  causa medida. Que el mensaje llegue manda sobre el ahorro (ESTANDAR §1).
- **Lo que el dueño reporta de pruebas reales es un hecho:** nunca cuestionarlo; el diagnóstico explica, no lo valida a él.
- **Ante una falla, primero la solución robusta; el parche al final, y dicho así.**
- **Claude es socio:** decide lo técnico y lo informa; al dueño solo lo suyo (dinero, marca, publicar, datos de usuarios, cifrado/
  seguridad, lo irreversible, diseño visible). Nunca esperar permiso para seguir con la cola; pero «¿qué opinas?» no es luz verde (§4).
- **Gasto:** el límite SEMANAL de Claude es lo que frena; se ahorran tokens, no minutos de CI. Lo chico ahora, lo grande tras el
  reinicio semanal; con el dueño dormido, gastarlo a fondo; despierto, cuidarlo (§3).
- **Modelo: SOLO Fable u Opus.** Si la sesión está en Sonnet/Haiku, avisar al dueño en una línea antes de trabajar.

## Al empezar
- Leer SOLO el bloque **TRASPASO de `ESTADO.md`** (≤ 60 líneas) y la **lista 🔴 de `docs/AREAS.md`**; lo que no es código y lo URGENTE de
  la semana, en `TABLERO.md` §1 del privado. Mapa de documentos: `docs/INDICE.md`. `docs/PROGRESO.md`, `docs/PENDIENTES.md`,
  `docs/ROBUSTEZ.md`, `NOVEDADES.md`, el privado y `docs/historial/` no se leen enteros: grep.
- Antes de proponer algo, grep en `docs/` por si ya está planeado.

## Sesión
- **Una sesión = un tema.** Al cerrarlo: TRASPASO al día, subir y pedir sesión nueva (`/clear`).
- **Cierre al 20 %:** al llegar a ~20 % de la ventana (~200 000 de 1 000 000), al terminar el tema en curso, escribir el TRASPASO de
  `ESTADO.md`, avisar al dueño en una línea y pedirle sesión nueva. Medirlo exacto: `get_session` (sin session_id) →
  `context_usage.used_tokens / max_tokens`.
- Sin reloj de ausencia ni avisos programados, salvo uno para revisar un CI.

## Probar y subir
- **REVISIÓN ESTÁNDAR OBLIGATORIA: `docs/REVISION.md`** (dueño 08-12: «reglas inquebrantables»). Pasos y bloqueos que los hacen
  cumplir (ganchos en `.claude/settings.json`; no se saltan ni se aflojan sin el dueño): preflight → **tras cada cambio `node tests/sim/zona.js`
  en verde ANTES del commit** (si no, el commit se niega) → commit + push a la rama al momento → antes de APK: NOVEDADES y
  `node tests/sim/prepush.js` completo en verde → subir SOLO con `node tests/sim/subir.js` → `send_later` ~35 min +
  `node tests/sim/ci_aviso.js <trigger_id>`; rojo = arreglar ya. El turno no se cierra con código sin subir ni CI sin vigilar.
  Una sola sesión toca código. Método: «roja antes», corregir, confirmar; paquetes chicos por zona. No afirmar nada no comprobado.
- **Una sola sesión toca código (B7):** `node tests/sim/candado.js tomar <tema>` antes de tocarlo y `soltar` al cerrar; el CI comprueba
  el sello de la revisión al empezar (B8). Pasos y bloqueos: `docs/REVISION.md`.
- **No usar `npm run build:web` en el repo** (borra `dist/`, que tiene archivos versionados): compilar en una copia aparte.
- **Cadencia (dueño 09-12): una APK verde cada 2–3 h, nunca más de 3 h** con código listo: paquetes de una zona y ≤ ~1 h; CI rojo sin
  arreglo en ~30 min → revertir y sacar la APK sin eso; lo listo sale antes que organizar o juntar ramas (`docs/REVISION.md`, «Cadencia»).
- **Rama principal `NEXOCHAT`; cada push genera una APK** (`.github/workflows/build-apk.yml`). **El dueño autorizó subir directo a
  `NEXOCHAT`.** Cuándo subir: sentido común (ESTANDAR §6). Solo docs: `[skip ci]` en el commit. Antes de una APK, `NOVEDADES.md`
  (bloque `<!-- APK -->`, solo español, ≤ 500 caracteres).
- **Base estable:** build **2882** (`base-estable-2882`); para la entrega con app cerrada + pantalla apagada, **2823**
  (`base-estable-2823`, no modificarla). Cómo volver: `docs/PROGRESO.md`.

## Diagnósticos
- Solo los de la última build. Se investiga solo lo que es problema de la app o un ajuste del teléfono que la app debe explicar; lo
  demás se apunta en silencio. Cada uno se apunta en `nexo-private/diagnosticos/diagnosticos.json` y pasa por
  `node tools/tiempos_conexion.cjs`; luego `python3 diagnosticos/estadistica/generar.py` en el privado (gráficas y porcentajes al día: `ESTADISTICA.md`, `estadistica.html`; datos privados, no publicar) (ESTANDAR §7).

## Repositorio privado
Plan maestro, negocio, auditorías y diagnósticos van en el PRIVADO `maurizio-bot/nexo-private` y NO deben volver al público: conectarlo
con `add_repo` y clonarlo en `/home/user/nexo-private` solo si la tarea lo necesita.
