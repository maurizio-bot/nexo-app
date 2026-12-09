# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 11:57 México · por `session_011rdCWTZztsW1jyS9Gw3RCy` («Sigue»; cerrada por tokens; **candado SUELTO**).

## Ahora
- **En revisión, sin publicar:** `rev/88e7129` (CI #3258, rama `rel-b7-nollego`): la sesión siguiente lo vigila (`ci_aviso.js`) y en verde
  `subir.js publicar`. Trae (b)7 «a tu relé X no llego» (`nollego.js`: nl en el aviso de presencia → el otro escucha en todos y contesta te;
  nativo por rep/rf, sin Kotlin) + Jump: fallos simultáneos ya no escalan la espera (raíz de `concierto.js` inestable, también en la base).

## Cola (en orden de urgencia del dueño 09-12; una sesión de trabajo los lleva uno por uno)
0. **E1 estándar v2.1 (dueño 09-12 14:15 «Ok»; B5 → «Default»), tras publicar (b)7:** (1) CI en 8 máquinas (3256/3258: +50 min c/u
   por repetir una máquina); (2) lo verde se publica ANTES de juntarle nada, FORZADO en `subir.js` (09-12: H3 se publicó con (b)7 en revisión y tiró su verde
   de #3258 → ~2 h perdidas): `revisar` exige que el paquete N+1 contenga a N y `publicar` niega si hay otra `rev/*` más vieja verde o
   en curso que no esté dentro; REVISION paso 4; (3) `zona.js` local tope ~10 min, batería
   completa solo en `rev/*`; (4) PushNotification al dueño en cada hecho (revisión, verde/roja, APK, decisión) y «Sigue» con candado ajeno
   se cierra sola; (5) REVISION única fuente, corregir notas de memoria que la contradicen. Luego inestables (4) antes que lo nuevo.
1. **Relés:** (b)8 ráfaga al abrir (damus «noting too much»: presencia + saludos + sincronía juntos; lo de baja prioridad tras lo urgente)
   — detalle en `docs/AREAS.md` «Orden de trabajo». **Justo después, (b)9 relé «mudo para escribir»** (dueño 09-12: «Conectando…» y
   mensajes lentos). Al cerrarlo, borrar (a)0 y (b)7 de AREAS (ya hechos) y moverlos a «En prueba».
2. (a)1–4 de AREAS · (b)6 hora en la lista · (b)5 juegos · (b)1 esperas por hechos · (b)2 gemelo Kotlin · (b)4 F1.
3. **H3: HECHO** (APK 3260). (b)7 en `rev/3ee4c39` (#3261, relanzado por addlento): en verde, `subir.js publicar` desde `rel-b7-nollego`.
4. **Inestables:** addlento (×4; C 4,5–5 s). **Regla del dueño 09-12 = el arreglo:** FILA de conexiones de paso en el orden visto; con
   alguien esperando, el que ya dijo su nombre se suelta AL INSTANTE y entra el siguiente de la fila (sin esperar a que el escaneo lo
   vuelva a ver); la fila del soltado queda en pantalla y «+» reconecta. Hoy suelta solo al ver otro candidato (~2 s) y sin orden ·
   `reconecta.js S17` cayó 1× en la zona 09-12 y pasó al repetir (sin mirar aún).
- Registro de inestables: `node tests/sim/inestables.js` 1×/día (cambia `tests/sim/inestables.json`: no dejarlo sin commit en una rama ajena).

## Esperando al dueño
- **H3 (B9 reloj + B10 contexto + «PreToolUse» una sola vez):** el gancho niega en «auto» el commit de archivos de bloqueos (H0). Pedir
  modo «Default» → `git apply` del v2 → zona → commit → revisar → publicar. Mientras, `gancho_edit.js` NO corre (B5 no protege Edit/Write).
- Grupos: al aceptar un grupo se agregan las tarjetas de los miembros sin que ellos acepten (existente): ¿se cambia?
- Huecos del estándar: (b) autorizar la lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas sí/no por APK.
- Plan de la semana (AREAS «Orden de trabajo» b) propuesto, no aprobado; los demás [dueño: …] están en AREAS.

## Cuidado
- **Hueco de B5:** por el «PreToolUse» repetido, Edit/Write sobre archivos de bloqueos NO pide permiso (solo Bash lo hace). No usarlo.
- `zona.js` con cambio en `src/net`/`src/ui/ble_*` corre ~300 pruebas (~75 min): en segundo plano y esperar con `timeout 590 bash -c 'until …'`.
- `src/ui/ble_relay.js` está en 1000 líneas justas (tope de `tamano.js`): lo nuevo ahí obliga a partirlo.
- Prueba suelta: `NEXO_OUT=otro tests/sim/build.sh wip` si la zona está usando `builds/wip` (si no, mezcla versiones).
- El gancho niega todo comando cuyo texto diga `build:web` (usar Edit/Write). Commit y push a NEXOCHAT en comandos separados (B2).
- Mientras otra sesión tenga el candado, esta no toca código: solo docs `[skip ci]`, diagnóstico o plática.
