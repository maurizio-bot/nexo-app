# F24 — Agregar de cerca: el sondeo del kx pasa de reloj a hecho (B23, 16-12)
Causa raíz (ble_near_req.js:29,245): la aceptación que llega antes que su kx espera con un `setInterval` de 300 ms × 40 (tope ~12 s) y
re-pide el kx cada 1,5 s (ACC_KX_ASK_EVERY=5): el agregado se decide en el siguiente tic, no en cuanto llega la llave; y si la llave
llega tarde (MTU 23) el tope fija los ~12 s. `_nearKxArrived` (ble_privacy.js:77) YA corre en cuanto entra el kx, pero solo sirve DESPUÉS del tope.
Competencia: Signal/WhatsApp/Briar no sondean: el apretón de manos avanza al recibir el mensaje (estado por evento, reloj solo de red de seguridad).
Cambio (sin cerrar ni recortar caminos, misma regla S9 «misma llave → agregado; otra o nunca → bandeja»):
1. Sin setInterval de 300 ms: se guarda `_nearAccW[nx] = {deviceId, p, proof, t0}` y `_nearKxArrived` lo reanuda al instante (mismo código `_onNearReq(..., late=true)`).
2. Re-pedir el kx ligero por HECHO (enlace listo de nuevo / kx saliente que se pierde), con el reloj de 1,5 s solo como respaldo; el tope de 12 s queda como red de seguridad (a la bandeja como hoy, `keepOut`).
3. Estado «esperando»: la traza `[ADD] … agregado en X s` ya existe; se añade `esperaKx_ms` en el log para medir.
Casos límite (FOCO 10): kx llega en 0 ms (antes de la aceptación → no espera); llega a los 5 s (agregado en <50 ms tras llegar); nunca llega (12 s → bandeja, igual que hoy); llega con OTRA llave (bandeja, S9); enlace rehecho en medio (re-pide por el hecho, un solo kx en vuelo); app cerrada (sin reanudar: al volver `_nearKxArrived` cubre).
Roja: tests/sim/kxevento.js — kx a +1 s, +4 s, +8 s: tiempo entre la llegada del kx y el agregado (hoy hasta 300 ms + cola de eventos; el arreglo < 50 ms) y que NO haya ningún `setInterval` de 300 ms vivo; contraprueba: con el sondeo viejo falla.
