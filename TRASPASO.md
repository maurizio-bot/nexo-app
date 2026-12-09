# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 08:55 México · por `session_011rdCWUkKYD82oLAdR486gS` («Sigue»; cerrada por tokens; **candado SUELTO**).

## Ahora
- APK **3257** verde y publicada: relés (a)0. Su revisión (#3256) cayó 1× en addlento (C 4,6 s > 3 s, ajeno a relés) y pasó al
  relanzar la parte fallida (parche, no raíz: ver Cola 4).
- **NOVEDADES:** falta pasar 3255 y 3257 al historial. NO se puede subir solo (B2 lo cuenta como código): va DENTRO del próximo paquete
  con APK. Hecho como parche: privado `parches/novedades_3255_3257.patch` (`git am`). El bloque APK queda «Sin cambios en la app todavía.»: reescribirlo.

## Cola (en orden de urgencia del dueño 09-12; una sesión de trabajo los lleva uno por uno)
1. **Relés, urgente:** (b)7 aviso «a tu relé X no llego» (~2 h, saludo + «dónde leo» + nativo) · (b)8 ráfaga al abrir (damus «noting
   too much») — detalle en `docs/AREAS.md` «Orden de trabajo».
2. (a)1–4 de AREAS · (b)6 hora en la lista · (b)5 juegos · (b)1 esperas por hechos · (b)2 gemelo Kotlin · (b)4 F1.
3. **H3 → «Esperando al dueño»** (abajo). El parche ya no es el v1: usar `parches/h3_b9_b10_v2.diff` del privado (base fbbe89d, zona
   verde, 71/71 bloqueos).
4. **addlento inestable (×3 en 7 días):** C (último en la pasada del escaneo) sale a 2–2,8 s o a 4,5–5 s, también en NEXOCHAT sin
   cambios. Medido: el nativo simulado abre las conexiones de paso de una en una (0,6–3 s cada una) y C queda al final. Probado y
   DESCARTADO: reintentar al soltarse un hueco (empeoró: 5,2–5,7 s). Raíz por buscar: orden/paralelo de conexiones de paso o el sim.
- Registro de inestables: `node tests/sim/inestables.js` 1×/día (cambia `tests/sim/inestables.json`: no dejarlo sin commit en una rama ajena).

## Esperando al dueño
- **H3 (B9 reloj + B10 contexto + «PreToolUse» una sola vez):** el gancho niega en «auto» el commit de archivos de bloqueos (H0). Pedir
  modo «Default» → `git apply` del v2 → zona → commit → revisar → publicar. Mientras, `gancho_edit.js` NO corre (B5 no protege Edit/Write).
- Grupos: al aceptar un grupo se agregan las tarjetas de los miembros sin que ellos acepten (existente): ¿se cambia?
- Huecos del estándar: (b) autorizar la lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas sí/no por APK.
- Plan de la semana (AREAS «Orden de trabajo» b) propuesto, no aprobado; los demás [dueño: …] están en AREAS.

## Cuidado
- **Hueco de B5:** por el «PreToolUse» repetido, Edit/Write sobre archivos de bloqueos NO pide permiso (solo Bash lo hace). No usarlo.
- `zona.js` con cambio en `src/net` corre ~230 pruebas (~40 min): lanzarlo en segundo plano con timeout largo (retoma si se corta).
- Para correr una prueba suelta: `tests/sim/build.sh wip` y `cd tests/sim && npm install` (jsdom) la 1.ª vez.
- El gancho niega todo comando cuyo texto diga `build:web` (usar Edit/Write). Commit y push a NEXOCHAT en comandos separados (B2).
- Mientras otra sesión tenga el candado, esta no toca código: solo docs `[skip ci]`, diagnóstico o plática.
