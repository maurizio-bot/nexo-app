# Matriz de misiones (Puerta 1 del sistema de lanzamiento; plantilla 30-11)

> **Estado del documento (04-12):** HISTORIA · movido a `docs/historial/`; lo vigente está en `docs/TIENDA.md §2 (el registro vivo sigue ahí)`.


Para qué: una función NO está validada porque funcionó una vez. Aquí se apunta cada prueba física del dueño (que es un hecho) para saber
qué está probado, en qué teléfonos y con qué camino. Claude la llena con lo que el dueño cuenta y con su diagnóstico; el dueño solo
dice qué hizo y qué pasó. Plan completo: `nexo-private/negocio/SISTEMA_LANZAMIENTO_HIBRIDO_2026-11-30.md`.

**Misión cumplida** = llegó con ✓✓ **y** el otro lo abrió/oyó/vio. «Enviado» o ✓ solo NO cuenta.
**Validada** = al menos 3 misiones cumplidas, en ≥ 2 modelos de teléfono distintos, y ningún fallo sin explicar en la última build.

## Cómo apuntar una prueba (una línea por prueba)
`fecha y hora (México) · build · teléfonos (de → a) · tipo · camino · condición · resultado · tiempo · nota/diagnóstico`

- **tipo:** texto · foto · audio · vídeo · archivo · ubicación · llamada · videollamada
- **camino:** Bluetooth · Wi-Fi (misma red) · Wi-Fi Direct · internet · puente (por otro Nexbeat)
- **condición:** app abierta · app oculta · app cerrada · pantalla apagada · tras alejarse y volver · tras apagar/prender Bluetooth
- **resultado:** ✅ cumplida · ⚠ llegó tarde o hubo que reintentar · ❌ no llegó (con diagnóstico de los dos)

## Tablero (lo llena Claude a partir del registro de abajo)
| tipo \ camino | Bluetooth | Wi-Fi | Wi-Fi Direct | internet | puente |
|---|---|---|---|---|---|
| texto | | | | | |
| foto | | | | | |
| audio | | | | | |
| vídeo | | | | | |
| archivo | | | | | |
| ubicación | | | | | |
| llamada | | | | | |
| videollamada | | | | | |

En cada casilla: `cumplidas/intentos · modelos · último fallo (build)`; ✔ si está validada.

## Registro
<!-- una línea por prueba, la más nueva arriba -->
