# F5 (P5·B) — Aviso «malo» del par = pista; cambio a mejor camino antes de rojo · r2

**Causa raíz (código en claude/g15-f4-mevoy):** el aviso b/i/m ya sale hoy (`_avisar`, calidad_live.js:65,73) y solo a contactos.
`CalidadLive.rangoDe` (calidad_live.js:~341-357) da el efectivo = PEOR(mío, suyo vigente 120 s) y `elegir()` (elegir.js:~244-251) salta
todo camino MALO → el «m» ajeno manda aunque yo mida bueno y puede poner internet de pago delante (F1.6). Local: MALO tarda 18–30 s
(tick 5 s × BAJAR_MALO 2 + hold 8 s, calidad.js:16-19) y antes de eso no se cambia nada aunque haya INTER y alternativa buena (F1.1).

**Competencia/estándar** (fila F5 en docs/INVESTIGACION.md): QUIC RFC 9000 §8.2/§9 (migrar solo tras validar el camino con PATH_CHALLENGE
propio; la señal del par no migra), ICE consent freshness RFC 7675 (cada lado decide con sus propias comprobaciones y su tope de ritmo),
Signal/RingRTC (WebRTC: cambio de red por ICE restart con medida propia), Google Nearby Connections (el «bandwidth upgrade» lo decide
quien mide, y el viejo medio sigue hasta que el nuevo está probado).

**Diseño r2:**
1. **Costo = PAGO vs gratis**, el que ya existe: `PAGO = {net, p2p, gw}` vs gratis `{lan, aware, wd, ble, rf}` con `h.costo` de
   `costoDeRed` (elegir.js:163-193, `_gratisPrimero`). La pista nunca pone un PAGO delante de uno gratis.
2. `rangoDe` para elegir = **solo mi medida**; el «m»/«i» del par queda como `pista` y **solo acelera la sonda** propia (tick 1 s × 10 s)
   y marca el camino «dudoso» (amarillo). Nunca cambia el camino por sí sola (también quien mide bien: sin excepción de cercanía).
3. **Cambio antes de rojo:** solo con INTER propio medido (3 lecturas a 5 s ≈ 15 s; con pista + sonda a 1 s ≈ 5 s) y alternativa con
   medida propia BUENA y gratis (o PAGO si el actual ya es PAGO), respetando `puedeCambiar` (permanencia 60 s, freno 4/10 min). MALO
   propio sigue como hoy (forzoso).
4. **Tope DoS:** 1 ráfaga acelerada por (par, camino) cada ≥ 60 s; nunca acelerada sobre net de pago; la pista solo vale de contacto
   con clave (la puerta de onPeer). Roja: 100 «m» seguidos = 1 ráfaga.
5. **Caso asimétrico (diag 3224):** mi medida del BLE incluye el acuse: «b» sin acuse en `sinAckMs` = INTER propio (y `okBle` posterior
   sigue anulando la pista). Roja: yo «b» sin acuse + él «m» → el mensaje sale por otro camino (no se pierde) y el BLE queda dudoso.
6. **Aviso visible:** si el cambio previo mueve el camino, la cabecera muestra el ícono nuevo (azul bien / amarillo dudoso o intermedio /
   rojo malo) y un aviso informativo con el estilo existente azul oscuro + dorado: «Conexión lenta por <camino>: cambiando a <camino>».
   Quien mide bien y recibe pista: solo «<Nombre> tiene mala conexión» (sin cambio).
7. **Rojas antes:** sim `calidad.js` (par «m» + yo «b» → no salta, sí 1 ráfaga), vector elegir (pista nunca PAGO delante de gratis),
   tiempos INTER + alternativa (≤ 15 s; con pista ≤ 5 s), asimétrico 3224, tope 100 «m».
Toca caminos → necesita CONFIRMADO del validador.
