# Diagnóstico resumen diario 10-12 (nx1n36c283, build 3297) — revisión y propuestas

Apuntado en el privado (diagnosticos.json 11-12 01:11, tiempos y estadística al día). Día casi entero en 3290/3294 (nativo 3297 desde 23:19).

| # | Falla | Estado | Qué hace el ejecutor |
|---|---|---|---|
| 1 | **Wi-Fi Direct 0 de 11**, todos «el otro no respondió (25 s)»; «trabajando 14,1 min» = **~77 s por intento** (el acuse es de 8 s y la oferta de 25 s: no cuadra). Se elige «por tamaño» y el archivo espera en serie antes del buzón (21 por buzón, mediana 46 KB/s). Se repite a diario (09-12 «patrón conocido») → **app**. | NUEVA (no está en la cola; ESPERAS #10 es otra cosa: el JOIN) | Causa raíz: medir de dónde salen los 77 s (¿reintentos de la misma oferta? ¿espera de permiso/estado antes?) y por qué no llega ni el `wk` (¿canal de la oferta con el otro dormido? ¿CONTROL sin guardar por relé?). Propuesta: **oferta en PARALELO con el buzón** (el que llegue primero; no se cierra ningún camino) y al diagnóstico: canal de la oferta, si el otro la recibió, estado de su app. Prueba roja antes: `wdparalelo` (oferta sin acuse → el archivo sale por buzón al momento, no a los 25–77 s). Tamaño S. |
| 2 | Puente ACK timeout ×144 | YA CORREGIDA en 3294 (`d36d0fa`, puente-espera: el bucle de 9 s, ×106 el 10-12 19:51) | Nada; confirmar en el resumen del 11-12 que baja. Si no baja, se reabre. |
| 3 | Relé inestable (apartado) ×32 · sin relés ×11 | EN ESPERA de verificar (ESPERAS #8: «re-verificar tras la sonda (b)9 de 3294») | Con el resumen del 11-12 (día entero en 3297): si sigue ×30, mirar si la sonda nueva aparta relés sanos. |
| 4 | 4 sin ✓✓ «sin camino al salir, app dormida» | SIN DATO: el resumen no dice destinatario ni si el otro estaba apagado | Agregar al resumen diario el Nexbeat ID y la edad de cada sin ✓✓ (ESTANDAR §7.4). XS. |
| 5 | relé no contesta (deslizar) ×1 | Va en el encargo deslizar (H4) | Nada aparte. |
| — | Buzón lento, Wi-Fi local «sin Wi-Fi» ×10 | Externo / del teléfono | Nada (en silencio). |

**Orden sugerido en la cola:** 4 (XS) junto al paquete deslizar · 1 tras deslizar (antes de I4) · 2 y 3 se miran con el resumen del 11-12.
