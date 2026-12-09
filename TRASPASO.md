# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 06:55 México · por `session_011rdCWVAzcKqNecUspbBBYk` («Sigue»; cerrada por tokens; **candado SUELTO**).

## Ahora
- APK verdes de hoy: **3253** (H0/H1; «SELLO v2» funcionó: NEXOCHAT se saltó las pruebas) y **3255** (H2: `tests/sim/inestables.js`,
  caminos espera el hecho, addlento `solo: true`). Falta pasar la 3255 al historial de NOVEDADES (mismo texto que la 3253).
- **(a)0 relés en revisión:** rama `ccr-f41ec63f-isp52m` en `02eb7bf`, CI #3256 en `rev/02eb7bf`. El dueño la quiere **YA y como APK
  propia**: verde → `git checkout ccr-f41ec63f-isp52m` · `candado.js tomar` · `subir.js publicar` · send_later + `ci_aviso.js`.
  Kotlin no se pudo correr aquí (Maven 429): si el CI cae en `RelayPolicyRepartoTest`, es del vector nuevo `destinos`.

## Cola (en orden de urgencia del dueño 09-12; una sesión de trabajo los lleva uno por uno)
1. Publicar (a)0 (arriba).
2. **H3 (B9 reloj + B10 contexto)**: parche ya aprobado por el dueño en pantalla, en el privado `parches/h3_b9_b10.diff` (base
   ed01394; `git apply` limpio). Su propio paquete: aplicar → zona → revisar → publicar. Tocar ganchos pide modo «Default» (H0): si
   se niega, a «Esperando al dueño». Además: `.claude/settings.json` tiene «PreToolUse» dos veces (la 2.ª pisa a la 1.ª: gancho_edit no corre).
3. **Relés, urgente:** (b)7 aviso «a tu relé X no llego» · (b)8 ráfaga al abrir (damus «noting too much») — detalle en `docs/AREAS.md`.
4. (a)1–4 de AREAS · (b)6 hora en la lista · (b)5 juegos · (b)1 esperas por hechos · (b)2 gemelo Kotlin · (b)4 F1.
- Registro de inestables: correr `node tests/sim/inestables.js` 1×/día; ≥ 2 en 7 días → paquete. Hoy: S1 sincro (no se reprodujo,
  11/11) y MODO CONCIERTO (≈ inestable 2× en prepush local hoy).
- Diagnósticos 08/09-12 ya están en el privado (c283 lan→ble correcto, 2 resúmenes).

## Esperando al dueño
- Grupos: al aceptar un grupo se agregan las tarjetas de los miembros sin que ellos acepten (existente): ¿se cambia?
- Huecos del estándar: (b) autorizar la lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas sí/no por APK.
- Plan de la semana (AREAS «Orden de trabajo» b) propuesto, no aprobado; los demás [dueño: …] están en AREAS.

## Cuidado
- **Hueco de H0:** una sesión abierta por otra y sin nadie conectado se aprobó sola dos cambios a bloqueos en modo Default; cerrarlo tras los relés.
- `zona.js` con cambio en `src/net` corre ~230 pruebas (~40 min): lanzarlo en segundo plano con timeout largo (retoma si se corta).
- La rama `rev/4cdf6bf` no se pudo borrar (el proxy corta los borrados de rama); no estorba.
- El gancho niega todo comando cuyo texto diga `build:web` (usar Edit/Write). Commit y push a NEXOCHAT en comandos separados (B2).
- Mientras otra sesión tenga el candado, esta no toca código: solo docs `[skip ci]`, diagnóstico o plática.
