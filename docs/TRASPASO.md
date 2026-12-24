# TRASPASO (formato fijo: ≤ 20 líneas; cada frente REESCRIBE su sección al relevar; lo viejo no se guarda aquí) · ORDEN Y REPARTO: docs/TANDAS.md (no se copia aquí)
## S = A en TANDAS (S-24dic-ap sigue; escrito 24-12 20:35 UTC)
- D-1 + D-2: EN CI rev/f2452f7 (run 51663401540), encima de rev/cc756ed; la publica coordinación. APK 3812 (F-105 y D-4) publicada
- D-15b (botones completos): claude/d15b-botones sobre junta-s14; botones.js es la roja; el arreglo de 44 px en press.js, sin commit aún
- D-5 sola: claude/junta-s13, aprobada; la corre y arregla coordinación (P3 de programar.js)
- D-9 + D-14 + D-21: claude/junta-s14 @ 017830e09 sobre s13, sin correr: duelos.js, records.js, connect4.js, latigo.js, attachmas.js. Falta ver roja records.js con el código de ba781faaa. El dueño ve las capturas (látigo con su secuencia, juegos, clasificación) antes de publicar
- D-6 (carpetas) FUERA. D-11 y funciones nuevas: no empezar. F-108 cerrada; F-38, F-107 y F-126 esperan teléfonos o datos
- D-21 queda sin: aviso del reto con la app cerrada
- NOVEDADES de s11 dice «APK 3813 (… D-3, D-10 y D-12)»: D-10 no iba; corregirlo y poner el número real
- NO tocar sin orden: F-159, F-10, SEG-M1, SEG-Q, SEG-A etapa 2, D-16, D-20, F-39, F-106. T-REOF: solo O6 null, espera registro
- Contenedor nuevo: git fetch --unshallow origin NEXOCHAT; `npm ci` en raíz y tests/sim; en los demás worktrees, enlaces a node_modules y tests/sim/.deps

## F = B y C en TANDAS (releva a F64-24dic, 24-12 20:29 UTC)
- ORDEN DEL DUEÑO (24-12 20:20 UTC, vía coordinación): no empezar ninguna función nueva. Se termina lo aprobado y luego pendientes de antes
- EN CI: rev/cc756ed (run 51661729510) = D-12 + D-3, rama claude/junta-f3. Verde → `subir.js publicar cc756ed` SOLO si coordinación confirmó el sí del dueño (preguntado); luego la APK al historial de NOVEDADES y a la cola
- D-10 lista en claude/d10-d3 @ 9f0451ce5: espera el SVG del pulpito que manda coordinación. Al llegar: ponerlo, prueba, captura, juntar NEXOCHAT (choca en i18n/*_b.js, main_chats.js, profile.js, NombresWeb), correr net, lan, simbolobt, malasenal y nombrecabecera, --cambio y revisar
- SIGUIENTE: F-92 C33 (la cuenta diaria en el nativo) y su tercer paso (quitar; lista en su fila; la tabla, en nexo-private diagnosticos/REVISION_DIAGNOSTICO_23-12.md) · después F-32 parte 2 (necesita un resumen diario del dueño con «Nexbeat en segundo plano»; preguntado a coordinación)
- ESPERAN ORDEN, no tocar: D-7 (parada; diseño en nexo-private docs), F-104, F-96, F-92 B12, el Worker de F-161, F-159, F-10, D-16, D-20, F-39, F-106 y las demás funciones nuevas
- El vigilante de paros y su candado no los toca nadie (CLAUDE.md). zona.js: una a la vez; no cambiar archivos del worktree mientras corre. Kotlin en local compila si se reintenta (Maven da 429)
