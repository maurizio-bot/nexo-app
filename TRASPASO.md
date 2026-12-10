# TRASPASO — lo único que se lee al empezar

> **Reglas de este archivo (dueño 09-12):** ≤ 40 líneas · se **reescribe entero** al cerrar cada sesión (no se añade debajo; lo viejo
> queda en `git log -p TRASPASO.md`) · solo lo que NO se puede sacar de GitHub o del código · enlaces, no copias · vive SOLO en
> NEXOCHAT (commit `[skip ci]`, push directo) para que no choque entre ramas · plantilla fija, mismos apartados siempre.

**Escrito:** 09-12-2026 21:30 México · por `session_011rdCWUsiJ1VWERucauKmL5` (cerrada por tokens; **candado SUELTO**).

## Ahora
- **APK 3264 publicada en verde** (a86ab9d): (b)7 «a tu relé X no llego» + **fila de conexiones de paso** (addlento de raíz,
  `src/ui/ble_fila.js`: al llegar el kx con «Agregar» abierto y fila no vacía suelta YA y empuja al siguiente; C 1,6–2,0 s local,
  base 2,6–3,4 s) + arnés `blobe2e.js` (WebSocket de jsdom con la ventana cerrada). Falta pasar NOVEDADES al historial como «APK 3264» (el gancho niega subirlo solo; va con (b)8).
- **(b)8 WIP sin commit:** `docs/parches/b8_pesado_v2.diff` (sobre a86ab9d; `git apply`). Lo pesado = la mitad del tope CONOCIDO
  del relé; **sin freno fijo** (el de 60/min dejaba sin llegar 12 MB: `bignet.js` rojo → ahora 116 s, igual que la base).
  pesadorele/cupoprio/politicareles/bignet verdes; la zona quedó a medias (149 ✓, 0 ✗). Su hunk de NOVEDADES: rehacerlo a mano.
- **Abierto (Q5) primal:** «too many gift wraps» NO enseña tope por minuto (a propósito: `rechazoreles.js`) y, al ser «rate», pausa el
  relé ENTERO (también textos), aunque el rechazado fuera un trozo «f». Falta diseño: pausar solo lo pesado si el rechazado era pesado.

## Cola (una sesión, uno por uno)
1. **R0–R3 + E1:** el plan R0–R3 lo mandó otra sesión (`session_011rdCWXXUTTcWBhcWSfhUjS`, 03:09Z) y NO llegó aquí: pedírselo al dueño.
   E1 (pide modo «Default»: B5): CI en 8 máquinas; publicar lo verde antes de juntar; `zona.js` ≤ ~10 min (hoy 40 min y sin
   repetir SOLO la que falla: «estados como TikTok» tumbó una zona entera, pasó 2/2 sola); vigilar el CI por HECHO (bucle `gh api`
   en segundo plano: probado hoy, funciona); prueba que tumba 2 revisiones → 1.º de la cola.
2. (b)8: aplicar el v2 → zona → commit → `revisar` → publicar. Luego Q5 (primal).
3. Fila, siguientes pasos: «+» se salta la fila; sin respuesta ~4,5 s → al final; fila por NEXO ID/código; sin verse unos min →
   «fuera de alcance». Relés: (b)7 nativo (`NetBg.kt`, detalle en `docs/parches/b8_pesado.txt`) → (b)9 relé «mudo».
4. (a)1–4 AREAS · (b)6 hora en la lista · (b)5 juegos · (b)1 · (b)2 gemelo Kotlin · (b)4 F1 · `reconecta.js S17` 1× · diag. S24 3260
   sin apuntar · `inestables.js` 1×/día · **resúmenes diarios de los relés** (de la misma sesión de arriba; detalle con el dueño).

## Esperando al dueño
- Plan R0–R3 (no llegó a esta sesión).
- Grupos: al aceptar un grupo se agregan las tarjetas de los miembros sin que ellos acepten (existente): ¿se cambia?
- Estándar: (b) lista de memoria vieja a limpiar; (d) emulador en el CI o 3 pruebas fijas por APK.

## Cuidado
- **Decisión del dueño 09-12:** el nombre NUNCA va en el anuncio Bluetooth (rastreo = inaceptable); solo tras conexión + clave.
- Pruebas de `srcmod` (pesadorele, politicareles) leen de una BUILD: `NEXO_OUT=x tests/sim/build.sh wip` y pasar `builds/x`.
- No cambiar de rama con la zona corriendo (usa el árbol): publicar desde `git worktree`. `ble_relay.js` en 999 líneas.
