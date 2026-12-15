# F5 (P5·B) — Aviso «malo» del par = pista; cambio a mejor camino antes de rojo

**Causa raíz (código en claude/g15-f4-mevoy):** `CalidadLive.rangoDe` (src/ui/calidad_live.js:343) da el efectivo = PEOR(mío, suyo vigente
120 s) y `elegir()` (src/core/ruta/elegir.js:244) salta todo camino MALO → el «m» ajeno manda aunque yo mida bueno y puede empujar a un
camino de pago (F1.6). Local: MALO tarda 18–30 s (tick 5 s × BAJAR_MALO 2 + hold 8 s, calidad.js:16-19) y antes de eso no se cambia
nada, aunque ya haya INTER y una alternativa medida buena (F1.1).

**Competencia/estándar:** QUIC (RFC 9000 §8.2/§9) y ICE consent freshness (RFC 7675): una señal del par sobre un camino es pista;
solo se migra tras validar el camino con medida propia. MPTCP (RFC 8684) igual: el par anuncia, el emisor decide con su RTT.

**Diseño:**
1. `rangoDe` separa: `efectivo` (para elegir) = mi medida; `suyo` = pista. Pista «m» o «i» del par → sonda inmediata propia de ese
   camino (tick acelerado 1 s por 10 s) y el camino queda «dudoso».
2. Cambio previo a rojo: si mi medida da INTER (3 lecturas, ~15 s) o dudoso + mi INTER (~5 s), y hay alternativa con medida propia
   BUENA de costo ≤ actual → cambio, respetando `puedeCambiar` (permanencia 60 s, freno 4/10 min). MALO propio sigue igual (forzoso).
3. Nunca a datos de pago por pista ajena: `h.pista` no habilita caminos con `costo` mayor; solo mi MALO medido (como hoy).
4. Quien mide bien no cambia por pista salvo a un camino cercano (BT/Wi-Fi Aware/LAN) con medida buena; su pantalla muestra el aviso.
5. UI (decidido por el dueño 15-12): ícono del camino azul = bien, amarillo = intermedio/dudoso, rojo = malo; avisos informativos con el
   estilo existente azul oscuro + dorado (se reutiliza la clase actual, sin estilo nuevo).
6. Pruebas rojas antes: sim `calidad.js` (par «m» + yo «b» → no salta; sí sonda), `oscila.js` (permanencia), vector elegir (pista no
   lleva a pago), INTER+alternativa buena → cambia antes de MALO.
Toca caminos → necesita CONFIRMADO del validador.
