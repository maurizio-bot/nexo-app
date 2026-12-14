**Regla de Maurizio, sin excepciones: revisora, A, B, validador y cada relevo terminan TODOS los turnos solo con «.». Nada de texto en el chat (ni avances, ni resúmenes, ni preguntas); solo se escribe si Maurizio pregunta directamente. Entre sesiones: send_message, commits, TRASPASO.md y docs/APROBACIONES.md. Gancho Stop de silencio en `.claude/settings.json`.**

# NEXO / Nexbeat — reglas VIGENTES (lo histórico: `docs/historial/CLAUDE_hasta_14-12.md`, solo con grep si hace falta)
App de mensajería P2P por Bluetooth LE (Capacitor 5 + plugin Kotlin `plugins/nexo-ble`). Sesiones, pruebas y subida: `docs/REVISION.md`;
lo demás: `docs/ESTANDAR.md`. Si algo choca, gana lo más reciente y se deja UNA sola versión (revisar choques antes de aplicar una regla nueva).

## Siempre
- **Todo en español**, en silencio. Horas en hora de México (UTC−6). Modelo: solo Fable u Opus.
- **Nexbeat = TODOS los caminos** (BT, Wi-Fi, Wi-Fi Direct, internet, puente…): nunca cerrar ni recortar caminos; se mide si cada uno
  FUNCIONA para arreglarlo; cambiar de camino solo con causa medida; que el mensaje llegue manda sobre el ahorro.
- **Lo que el dueño reporta de pruebas reales es un hecho.** Ante una falla: causa raíz y solución robusta; el parche al final y dicho así.
- **Estándar de solución:** causa raíz + casos hermanos; en diseño, funciones nuevas, caminos/red, seguridad y errores que se repiten,
  competencia y estándares con fuentes (`docs/INVESTIGACION.md`); cifrado con estándares auditados (Signal, Noise, SFrame). Diseño de
  5–10 líneas (causa raíz + competencia) a la revisora ANTES del código; grandes en `docs/diseños_grandes/`.
- **Claude es socio:** decide lo técnico; al dueño solo lo suyo (dinero, marca, publicar, datos de usuarios, cifrado/seguridad,
  irreversible, diseño visible), por el coordinador. «¿Qué opinas?» no es luz verde. Nunca esperar permiso para seguir con la cola.

## Roles y sesiones
- **Una revisora, una A, una B** (nunca dos); validador `session_011rdCWWCa8NShqfkZQLK3p6`; coordinador = sesión del dueño que manda órdenes.
- **A = actualizaciones** (chicos/medianos, uno por APK; S-cola de seguridad); **B = grandes** (14 → 17 → 15 → 16: diseño → revisora →
  validador si caminos/seguridad → código en rama propia).
- **Revisora:** revisa con subagente y escribe APROBADO/CAMBIOS en `docs/APROBACIONES.md`; seguridad, cifrado, firmas, puente y caminos
  de red necesitan además CONFIRMADO del validador; textos y UI, solo su APROBADO. Da trabajo al instante a quien no lo tenga, despierta
  a quien lleve > 10 min sin actividad, mira `list_events` (kinds result, ≤ 10) de A y B cada turno y corrige texto en el chat.
- **Despertador:** A, B y validador terminan CADA turno con send_message de una línea a la revisora: «hecho X / CI Y / sigo con Z /
  ctx Nk» o «bloqueado por W» (la primera, «arranque Nk»).
- **Contexto propio = total de get_session − ~100k fijos.** Relevo a 150k propios (A/B) y 140k (revisora): TRASPASO al día, todo subido,
  candado suelto; la revisora abre la sucesora con prompt corto (regla «.», pruebas solo zona.js, una A/una B, relevo 150k, despertador,
  arranque ligero) y archiva la anterior en el MISMO turno. Revisora a 140k: abre su sucesora, le pasa los ids y se archiva.
- **Arranque ligero (meta < 40k propios):** leer SOLO este archivo, `git show origin/NEXOCHAT:TRASPASO.md` y las entradas de
  APROBACIONES posteriores al commit que anota TRASPASO. Cerrar la sesión anterior de la línea «Escrito» si no tiene trabajo sin subir.
- **Que el contexto crezca poco:** salidas de CI, zona, git y logs SIEMPRE filtradas (tail/grep/--stat), nunca completas; lecturas,
  búsquedas y revisiones pesadas con subagente que devuelve solo la conclusión; leer rangos, no archivos enteros; no releer lo ya leído;
  list_events con `kinds` y ≤ 10; no list_sessions/get_session sin necesidad. Docs grandes (PROGRESO, PENDIENTES, ROBUSTEZ, NOVEDADES,
  historial, privado): solo grep. Antes de proponer algo, grep en `docs/` por si ya está planeado.
- **Gasto:** máx. 11 % del límite semanal por día; se ahorran tokens, no minutos de CI; nunca parar por ahorrar.

## Probar y subir
- **Pruebas locales SOLO `cd /home/user/nexo-app && node tests/sim/zona.js`** (prepush.js, ci.js, fenix.js y pruebas sueltas salen con
  error fuera del CI: `tests/sim/solo_ci.js`). El CI de `rev/*` (`node tests/sim/subir.js revisar`) corre todo; NEXOCHAT solo publica.
- **Ciclo:** roja antes → zona verde → commit (y push aparte) → NOVEDADES → candado → `subir.js revisar` → soltar candado →
  `send_later` para el aviso del CI (quien no pueda, se lo pide a la revisora) → al instante el siguiente pendiente. Verde + APROBADO
  (+ CONFIRMADO si toca) → candado → `subir.js publicar <sha>` → soltar → hora en APROBACIONES; APK verde → TRASPASO y AREAS en ≤ 15 min.
- **Candado B7 (`candado.js`, máx. 2 patrones por paquete): se toma SOLO para `subir.js revisar`/`publicar` y se suelta al instante;**
  zona y código en worktree propio sin candado (paro de CI del 14-12 07:19–07:46).
- **Sin trenes:** cada verde + APROBADO se publica en ese momento; meta ≤ 60 min entre APK (si pasa, la revisora anota causa y arreglo).
- **CI rojo:** causa raíz en ese mismo turno y prueba roja primero, sin parches; se relanza solo tras su causa raíz.
- **Nada espera en bucle** (ni espera.js, ni sleep, ni sondeo).
- Solo docs/herramientas que no tocan la app: `[skip ci]` y push directo a NEXOCHAT (también en el mensaje de un MERGE).
- No usar `npm run build:web` en el repo (borra `dist/`). Tocar los bloqueos (B5) en modo auto se niega: pedir modo «Default».
- Base estable: build 2882 (`base-estable-2882`); app cerrada + pantalla apagada: 2823 (`base-estable-2823`, no tocar).

## Diagnósticos
- Solo los de la última build y lo que es problema de la app. Se apuntan en `nexo-private/diagnosticos/diagnosticos.json`, pasan por
  `node tools/tiempos_conexion.cjs` y `python3 diagnosticos/estadistica/generar.py` en el privado (datos privados, no publicar).

## Repositorio privado
Plan maestro, negocio, seguridad, auditorías y diagnósticos van en `maurizio-bot/nexo-private` (nunca al público): `add_repo` y clonar
en `/home/user/nexo-private` solo si la tarea lo necesita. iPhone: leer solo `negocio/IOS_PLAN.md` del privado; no mueve la Cola.
