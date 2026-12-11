# Diagnósticos 11-12 01:17 (c283 cambio_camino) y 01:18 (c95d resumen 10-12), build 3297 — revisión y propuestas

Apuntados en el privado (31b5f46).

| # | Falla | Estado | Qué hace el ejecutor |
|---|---|---|---|
| 1 | **7 archivos a c95d en 95 % desde 21:23 (4 h)** con c95d en línea y la app abierta; c95d dice que recibió 21 archivos → el emisor no cierra el estado. Ya pasó el 09-12 (276fgic6, 7 h). | **Arreglo escrito, SIN aplicar y fuera de la Cola:** P3 de `docs/parches/diag3264_P1-P5.md` (raíz: `sending` no baja a `pending` en el vault y nadie lo recarga). `pendOk` no existe en NEXOCHAT. | Meterlo en la Cola YA (S, con su prueba `filepend.js` roja antes). Es entrega (Meta 1) y «los dos chats iguales». Revisar en el mismo paso P1, P2, P4 y P5 de diag3264: ninguno consta aplicado. |
| 2 | Tras cambiar de red los relés vuelven en 0,3 s, pero 6482 se da por caído («se cayó MI internet») y vuelve solo 5 min después, con SU aviso de presencia. El deslizar de 01:15:30: «pedidos a 0 contactos, 33 sin camino» con 6482 y c95d en línea. | Es **H4 del encargo deslizar** (medido en un teléfono real) + latido al volver a la app (ESPERAS Parte 2, en espera). | P1 del deslizar: preguntar «¿estás?» a los contactos del chat o con pendientes ANTES de declarar «sin camino», y después comparar. Agregar este caso a la prueba P0. |
| 3 | «Sin clave pública de 0682/1431: queda pendiente» cada ~6 s | Revisar si d324812 (P6, «sin reintentos con reloj») lo cubre o si es otro bucle | Medir de dónde salen los 6 s; si es reloj, a raíz. XS. |
| — | Relés inestables c283 ×32 y c95d ×10 | Igual que diag_resumen_10-12 #3 | Con el resumen del 11-12. |

**Orden sugerido:** paquete deslizar (P0 con el caso 2) → P3 de diag3264 (archivo en 95 %) → Wi-Fi Direct en paralelo → I4…
