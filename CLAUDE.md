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
- **Leer SOLO `TRASPASO.md` de origin/NEXOCHAT** (`git fetch origin NEXOCHAT && git show origin/NEXOCHAT:TRASPASO.md`; ≤ 40 líneas)
  y seguir su «Cola». Nada más hasta que la tarea lo pida: ni ESTADO.md, ni memoria de traspasos, ni transcripciones de otras sesiones.
  Para empezar basta que el dueño diga «sigue». Lo que no es código y lo URGENTE de la semana, en `TABLERO.md` §1 del privado.
- **Cerrar la sesión anterior (dueño 09-12):** tras leer el TRASPASO, `get_session` de la sesión de su línea «Escrito: … por» y, si
  `unpushed_work` es false, no está trabajando y no tiene el candado vivo → `archive_session` sin preguntar; si no, se deja y se dice en
  una línea por qué (REVISION «Trabajo sin el dueño» 5).
- **Al cerrar** (tema terminado o ~200 000 tokens): **reescribir `TRASPASO.md` entero** con la misma plantilla (Ahora · Cola · Esperando
  al dueño · Cuidado), ≤ 40 líneas, solo lo que no sale de GitHub ni del código; commit `[skip ci]` y push directo a NEXOCHAT (en
  comandos separados). Así el paso de sesión cuesta ~3 000 tokens de lectura.
- La **lista 🔴 de `docs/AREAS.md`**, solo si la cola está vacía o la tarea es de un área. Mapa de documentos: `docs/INDICE.md`. `docs/PROGRESO.md`, `docs/PENDIENTES.md`,
  `docs/ROBUSTEZ.md`, `NOVEDADES.md`, el privado y `docs/historial/` no se leen enteros: grep.
- Antes de proponer algo, grep en `docs/` por si ya está planeado.
- **iPhone (dueño 09-12):** va en paralelo y aparte; no mueve la Cola. Antes de cualquier trabajo de iPhone, leer SOLO
  `negocio/IOS_PLAN.md` del privado (etapas, estado y qué documento sigue); lo que toca Android ya está en AREAS «Orden de trabajo».

## Sesión
- **Estándar v2 (dueño 09-12): `docs/REVISION.md`.** Una sola sesión de trabajo (la del candado) lleva cada paquete hasta la APK verde y
  el dueño habla directo con ella. **Sin sesiones coordinadoras ni de «revisión de sesiones/estatus»:** el estatus sale de GitHub
  (`git ls-remote`, lista de CI, TRASPASO), nunca de transcripciones de otras sesiones. Diagnóstico y plática pueden ir en paralelo
  sin tocar código.
- **Una sesión = un tema.** Al cerrarlo: TRASPASO al día, subir y relevo (REVISION «Trabajo sin el dueño»). Traspaso único: `TRASPASO.md` en
  NEXOCHAT, con la cola de paquetes en orden (la memoria guarda reglas, no el estado del trabajo).
- **Cierre a ~200 000 tokens:** medirlo con `get_session` (sin session_id) → `context_usage.used_tokens`; al terminar el paquete en
  curso: TRASPASO, todo subido, candado soltado, crear la sesión siguiente (`create_session`, «Sigue») y avisar en una línea.
- Sin reloj de ausencia ni avisos programados, salvo uno para revisar un CI.

## Probar y subir
- **REVISIÓN OBLIGATORIA: `docs/REVISION.md` v2** (ganchos en `.claude/settings.json`; no se saltan ni se aflojan sin el dueño).
  Reglas de oro: (1) a NEXOCHAT solo llega un commit que ya salió verde en el CI; (2) paquete = una zona, una idea, ≤ ~1 h; (3) una
  sesión de trabajo sin coordinadora; (4) esperar hechos, no segundos, también en las pruebas (la que pasa aquí y falla en el CI se
  arregla en el mismo paquete); (5) sesión corta, lectura con grep.
- **Ciclo:** `candado.js tomar <tema>` + preflight → «roja antes» → **tras cada cambio `node tests/sim/zona.js` en verde ANTES del
  commit** (si no, se niega) → commit + push a la rama al momento → NOVEDADES → revisión completa → subir SOLO con
  `node tests/sim/subir.js revisar` (todas las pruebas + APK de prueba en el CI, rama `rev/*`) → `send_later` ~35 min +
  `node tests/sim/ci_aviso.js <trigger_id>` → en verde `node tests/sim/subir.js publicar` (el CI solo compila y publica) → otra vez
  `send_later` + `ci_aviso.js`; rojo = arreglo de raíz en ≤ 30 min o revertir. Respaldo si el CI de `rev/*` no responde: `prepush.js`
  local + `subir.js` sin argumento. **Tocar los bloqueos (B5) en modo automático se niega (H0):** pedirle al dueño el modo «Default».
  El turno no se cierra con código sin subir ni CI sin vigilar; `candado.js soltar` al cerrar.
- **No usar `npm run build:web` en el repo** (borra `dist/`, que tiene archivos versionados): compilar en una copia aparte.
- **Cadencia (dueño 09-12, v2): APK verde cada 1–2 h con código listo, tope 3 h**; a las 2 h se cierra el paquete con lo verde. Tren:
  el paquete siguiente se trabaja mientras el CI revisa el anterior. Lo listo sale antes que organizar o juntar ramas.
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
