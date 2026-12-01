# Cambio de caminos por calidad — plan por escalones (01-12-2026, para el dueño)

Base: `DECISIONES_30-11.md` §7 (rangos del dueño) y `CONTRATO_CAMINOS_28-11.md` (§A.4 medidas, §B.2 tabla, §B.3 anti-oscilación,
§D.3 fase 5). Lo que YA existe: la tabla `elegir()` en modo sombra (solo anota `[RUTA-SOMBRA]`), el calendario y las causas
(`src/core/ruta/`), el Bluetooth en el nativo con prueba de vida `lp` (fase 2), el Wi-Fi con histéresis 3/8 y la llamada que reelige
camino por trama (`calls.js` `_sendFrame`). Lo que FALTA: medir la calidad (no existe `MedidasCamino`), los rangos, el aviso entre los
dos teléfonos, preparar el camino de reserva y darle el mando a `elegir()`.

Cada escalón = su prueba en `tests/sim`, su APK y una prueba corta del dueño. Costos en % del límite SEMANAL (Opus), aproximados.

| # | Escalón | Qué ve el usuario | Costo | Riesgo |
|---|---|---|---|---|
| E0 | Diseño cerrado en papel: qué se mide en cada camino, umbrales con margen, mensaje «calidad» entre los dos, qué se prepara y cuánto cuesta (escaneo, WD tumba el Wi-Fi) | nada | 2–3 % | bajo |
| E1 | Medir en tiempo real por contacto y camino: Bluetooth (RSSI suavizado, ida y vuelta del `lp`, escrituras repetidas), Wi-Fi (latido), internet (ida y vuelta al relé, tiempo a ✓✓), WD (velocidad). Sale en el diagnóstico | nada (solo diagnóstico) | 6–8 % | bajo |
| E2 | Rangos bueno / intermedio / malo con histéresis; en intermedio, aviso al otro teléfono por el camino que aún va; sin alternativa, aviso a los dos de la mala conexión | aviso de mala conexión | 5–7 % | medio |
| E3 | Preparar la alternativa en intermedio («preparar antes de soltar») y cambiar a ella en malo; `elegir()` sale de la sombra para textos y archivos (fase 5 del contrato, quitando los órdenes viejos uno a uno) | ya no se corta: cambia solo | 12–15 % | ALTO (toca todo lo que reenvía) |
| E4 | Llamada que cambia de camino sin cortarse: prepara en intermedio, cambia en malo (Bluetooth ↔ Wi-Fi ↔ internet; por internet, reconexión WebRTC) | la llamada sigue al alejarse | 8–10 % | alto |

Total ≈ 33–43 % de una semana, unos 5–7 días de trabajo de Claude más las pruebas del dueño entre escalones (cada APK ~85 min de CI).
