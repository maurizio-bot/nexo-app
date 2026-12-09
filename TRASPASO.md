# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 15:40 México · por `session_011rdCWUb5fS6938Xsg9efNd` («Sigue: H3»; cerrada por tokens; **candado SUELTO**).

## Ahora
- **H3 HECHO** (APK 3260 verde): B9 reloj + B10 contexto + «PreToolUse» una vez; `gancho_edit.js` ya corre (B5 protege Edit/Write).
- **(b)7 en revisión, SIN publicar:** `rev/3ee4c39` (#3261, rama `rel-b7-nollego` = (b)7 + Jump + NEXOCHAT con H3). Intento 1: addlento
  (inestable); intento 2: `blobe2e.js` sin resultado (TypeError jsdom `_cookieJar` en el arnés; en local 3/3 OK); intento 3 relanzado
  15:38. Lo vigila la sesión siguiente; en verde `node tests/sim/subir.js publicar` desde `rel-b7-nollego` (si NEXOCHAT trae código
  nuevo, juntarlo, zona y `revisar` otra vez). Relanzar partes fallidas = parche, no raíz.
- Diagnóstico manual S24 3260 (09-12 13:53) sin apuntar en `diagnosticos.json`: datos en el mensaje de «Sesiones activas y conexión
  lenta» → resumen: S23 con relés de lectura que no abren (lo arregla (b)7); primal «too many gift wraps» por 597 trozos «f» de archivos.

## Cola (en orden de urgencia del dueño 09-12; una sesión de trabajo los lleva uno por uno)
0. **E1 estándar v2.1 (dueño «Ok»; B5 → «Default»), tras publicar (b)7:** (1) CI en 8 máquinas (`build-apk.yml` matrix 1..8 y
   `CI_SHARD /8`; `ci.js` ya reparte por n); (2) lo verde se publica ANTES de juntarle nada, forzado en `subir.js` (N+1 contiene a N;
   `publicar` niega con otra `rev/*` más vieja fuera); (3) `zona.js` local tope ~10 min; (4) PushNotification al dueño en cada hecho y
   «Sigue» con candado ajeno se cierra sola; (5) REVISION única fuente. Luego inestables (4) antes que lo nuevo.
1. **Relés:** (b)8 ráfaga al abrir + que lo pesado (trozos de archivos) no gaste el tope de gift wraps del relé de los textos · luego
   (b)9 relé «mudo» (prioridad baja: no se vio en el diag. 3260). Al cerrar, (a)0 y (b)7 de AREAS a «En prueba».
2. (a)1–4 de AREAS · (b)6 hora en la lista · (b)5 juegos · (b)1 esperas por hechos · (b)2 gemelo Kotlin · (b)4 F1.
4. **Inestables:** addlento (×4; C 4,5–5 s) = **FILA de conexiones de paso (regla del dueño 09-12, afinada):** con «Agregar» abierto
   y alguien esperando, se suelta AL INSTANTE al que ya dijo su nombre (el más antiguo identificado; nunca a uno a medio «quién eres»;
   el que no contesta en ~4,5 s pasa al final) y entra el siguiente de la fila sin esperar al escaneo; fila por señal más fuerte, luego
   orden visto; tocar «+» se salta la fila; la fila guarda NEXO ID/código (no la dirección, que rota) y sin verse unos min → «fuera de
   alcance»; no soltar la que lleva mensaje o hace de puente; sin «Agregar», tope 3 sin rotar. Hoy suelta solo al ver otro candidato
   (~2 s). · `blobe2e.js` arnés (jsdom `_cookieJar` null) · `reconecta.js S17` 1× (sin mirar).
- Registro de inestables: `node tests/sim/inestables.js` 1×/día (cambia `tests/sim/inestables.json`: no dejarlo sin commit en una rama ajena).

## Esperando al dueño
- Grupos: al aceptar un grupo se agregan las tarjetas de los miembros sin que ellos acepten (existente): ¿se cambia?
- Huecos del estándar: (b) autorizar la lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas sí/no por APK.
- Plan de la semana (AREAS «Orden de trabajo» b) propuesto, no aprobado; los demás [dueño: …] están en AREAS.

## Cuidado
- **Decisión del dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth (rastreo = inaceptable); solo tras conexión + clave.
- `zona.js` con cambio en `src/net`/`src/ui/ble_*` ~300 pruebas (~75 min): segundo plano. `ble_relay.js` en 1000 líneas (tope): partirlo.
- Prueba suelta: `NEXO_OUT=otro tests/sim/build.sh wip` si la zona usa `builds/wip`. Gancho niega `build:web`. Commit y push separados.
