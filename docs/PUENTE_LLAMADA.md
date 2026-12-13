# Puente de llamada robusto (3–9 participantes, voz y video) — diseño aprobado 13-12

> **Estado del documento (13-12):** EN PAUSA · tipo: diseño (pendiente de la investigación de modelos probados: SFU en cascada, Jami, Briar, Bridgefy, BitChat, Babel/BATMAN; el coordinador lo revisa contra ella antes de implementar) · índice: `docs/INDICE.md`
> La revisora revisa el código contra este documento (diseño + las 6 condiciones, cada una con prueba).

**Hoy (`group_call.js`, APK 3327/3329):** todo vecino común reenvía la voz (audio doble, subida ×N); con 3 y el puente que sale, B y C
quedan en «Sin señal»; el video no se reenvía.

## Diseño
1. **Elección determinista sin líder.** Cada uno ya manda en el estado 'c' a quién oye directo ('h'); se añade 'q' = capacidad
   (calidad del enlace por tramo + subida libre + batería, 0–100). Con la misma vista todos calculan igual, por cada par X↔Y sin enlace
   directo: candidatos = quienes oyen a los dos; orden (q desc, nx asc) → 1.º puente, 2.º reserva. Solo el puente reenvía ('r').
   Se recalcula con cada 'h' (2 s) y al entrar/salir alguien.
2. **Cambio < 2 s** sin renegociar: la reserva ya tiene tramo con los dos; al caer el puente, Y manda 'f' (me falta X) a la reserva y
   ésta reenvía al momento. El dedup origen:seq evita doble audio en el solape.
3. **Sin candidato:** camino por internet/relé con X si existe; si no, la fila dice «Sin ruta con X» (no «Sin señal»).
4. **Video por puente:** fotogramas ya codificados ('rv') con tope por q (p. ej. q < 40: 1 flujo a 5 fps/240p; si no, 15 fps/360p);
   la voz siempre primero.

**Descartadas:** todos reenvían (lo de hoy); inundación con TTL (bucles, ancho ×N²); líder/coordinador (punto único de falla y consenso);
renegociar un tramo directo al caer el puente (> 2 s).

## Condiciones (Duet/dueño 13-12; todas con prueba)
1. **Caída por latido, no por silencio de voz** (VAD/DTX daría cambios falsos): latido del puente cada 200 ms en el tramo; 600 ms sin
   latido = caído.
2. **Histéresis:** el puente solo cambia si cae o si otro candidato supera su q por ≥ 15 durante ≥ 6 s.
3. **Carga:** reparto determinista con tope de pares por puente según q (q/25 pares, mín. 1); el de mayor q no carga con todos.
4. **Vistas distintas:** dos que se creen puente → lo cubre el dedup; ninguno → el 'f' a los 600 ms. Prueba con vistas desfasadas 2 s.
5. **Vuelta del principal:** la reserva deja de reenviar solo al llegar el latido del principal y tras 1 s de solape; nunca dos
   reenviando de forma permanente.
6. **Seguridad y caminos:** lo reenviado sigue autenticado POR EL ORIGEN (el puente no puede inyectar ni alterar audio/video: hoy va
   con la llave común de la llamada, así que hace falta firma/MAC por origen; prueba de paquete alterado rechazado). Internet/relé solo
   si no hay camino gratis, respetando el decisor único de caminos (`elegir()`).

## Pruebas (rojas primero; `gcpuente9.js`)
3–9 participantes con matriz de bloqueos → exactamente 1 puente por par sin enlace y tope de carga; corte del puente en plena llamada →
hueco de voz < 2 s por la reserva; DTX (quien calla) no cambia de puente; histéresis; vistas desfasadas 2 s; vuelta del principal con
1 s de solape; sale el origen → nadie sigue reenviando; dos salidas seguidas; reingreso → re-elección sin doble; video por puente con
tope; paquete reenviado alterado → rechazado; sin ruta → «Sin ruta con X». Contraprueba 3329: doble reenvío y «Sin señal».
