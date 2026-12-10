# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 17:40 México · por `session_011rdCWUF8rgYZjvGDFWbd8U` (sin código) · archivar también `session_011rdCWTXeG7NLsa7sZsUbqg`.

## Ahora
- **Orden del dueño 09-12 17:30: primero que el proceso no se atore.** Medido: 3253→3255→3257→3260 = 48 min, 1 h 21, 1 h 53, 4 h 22; la
  pendiente pasa de 4,5 h. Pérdidas: addlento rojo 5× (~3 h) · choque de 2 paquetes ((b)7 perdió su verde por H3, ~1 h) · 14–23 min
  muertos tras cada rojo (aviso fijo de 35 min) · revisión de 40 min · 3 h 28 sin nada en el CI.
- **(b)7 sin publicar:** `rel-b7-nollego` @9e3cea9; `rev/fcea169` (#3262) ROJA solo por addlento (C 3,3 s > 3 s). (b)8 sin commit: `docs/parches/b8_pesado.txt`.

## Cola (una sesión, uno por uno)
1. **addlento de RAÍZ en la app = FILA de conexiones de paso (regla del dueño 09-12; explicada y aprobada 17:30).** Traza aquí (build
   de (b)7): abre 0 s → conecta a 6 a los 0,5 s → identificados 1,1–1,6 s → huecos libres 2,0 y 2,4 s → C 2,6 s; en el CI ×1,5 = 3,3–4,7 s.
   Causa: el identificado NO suelta al instante: `ANON_KNOWN_HOLD_MS` 700 (`ble_relay_conf.js`) + `ANON_PUMP_MS` 750 (`ble_privacy.js`), y
   `_closeIdleTransient(true)` (`ble_relay.js` ~708) suelta UNO por intento del que espera. Hacer: al llegar su kx con «Agregar» abierto y
   fila no vacía → soltar YA (nunca a medio «quién eres», con mensaje o de puente) y dar el hueco directo al siguiente (empujar, sin
   esperar bombeo ni escaneo); fila por señal y luego orden visto; «+» se salta la fila; sin respuesta ~4,5 s → al final; fila por NEXO
   ID/código, sin verse unos min → «fuera de alcance»; sin «Agregar», tope 3 sin rotar. Meta C ≈ 1,7 s local. **El tope de 3 s NO se afloja.**
   Luego `blobe2e.js` (arnés: jsdom `_cookieJar` null; Fase B 1×). Juntar en `rel-b7-nollego` → `revisar` → publicar (b)7.
2. **E1 (pide modo «Default»: B5).** (1) CI en 8 máquinas; (2) publicar lo verde antes de juntarle nada (`subir.js`: N+1 contiene a N;
   `publicar` niega con otra `rev/*` más vieja fuera); (3) `zona.js` local ≤ ~10 min; (4) vigilar el CI por HECHO: Bash en segundo plano con
   bucle `gh api` hasta que la corrida acabe (despierta al instante), `send_later` solo de respaldo; aviso al celular del dueño; (5) REVISION
   única fuente; (6) **prueba que tumba 2 revisiones → 1.º de la cola**; en el CI se repite solo ESA 1× y se apunta (respaldo).
3. Relés: parte nativa de (b)7 (`NetBg.kt`: hacer caso a «a tu relé X no llego» y a «ya escucho en todos» con la app dormida) → (b)8
   (desde `docs/parches/b8_pesado.txt`) → (b)9 relé «mudo». Al cerrar, (a)0 y (b)7 de AREAS a «En prueba». Gancho niega `build:web`.
4. (a)1–4 AREAS · (b)6 hora en la lista · (b)5 juegos · (b)1 esperas por hechos · (b)2 gemelo Kotlin · (b)4 F1 · `reconecta.js S17` 1×
   · diag. S24 3260 (09-12 13:53) sin apuntar · `node tests/sim/inestables.js` 1×/día.
5. **Despertador por Bluetooth (dueño 10-12: sí, a la cola):** el receptor registra `startScan` con `PendingIntent` (filtro: servicio NEXO)
   → con la app MUERTA el sistema la revive al ver cerca un contacto con algo pendiente → `BleService` → `BleSinApp` entrega. ~1 h, zona BLE.
## Esperando al dueño
- Grupos: al aceptar un grupo se agregan las tarjetas de los miembros sin que ellos acepten (existente): ¿se cambia?
- Estándar: (b) lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas por APK.
## Cuidado
- **Decisión del dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth (rastreo = inaceptable); solo tras conexión + clave.
- `ble_relay.js` en 998 líneas (tope 1000): la fila va en un archivo nuevo. `zona.js` en `src/ui/ble_*` ~300 pruebas (~75 min): fondo.
- Traza: `cd tests/sim && npm ci`; `NEXO_OUT=x tests/sim/build.sh <ref>`; copia de la prueba en el scratchpad (`require` absoluto).
