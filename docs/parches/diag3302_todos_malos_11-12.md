# Diagnóstico automático 3302 · 11-12 17:24 (c283, cambio_camino c95d lan→net→lan→ble en 46 s) — raíz y arreglo

Apuntado en el privado. Para la sesión de trabajo (la del candado); esta sesión no tocó código.

## Qué pasó (registro)
1. 17:23:41 Wi-Fi local con c95d b→m (rtt 5374 ms, 7 s sin oír) → sale por internet. **Bien.**
2. El Bluetooth con c95d estaba **«en prueba»** (volvió tras caerse y aún sin primera señal): `rangoDe('ble')` da `'m'` aunque mi
   rango y el suyo sean bueno → «ble en MALO, sale por net» en el registro, pero `ble=bueno` en «Calidad de los caminos».
3. 17:24:13 c95d dice `net=m` (él con internet prestado) → **los tres en MALO** → `elegir()` regla 3 «todos malos → el de siempre»
   = **lan primero**: vuelve al Wi-Fi medido MALO (CAMB `causa=mejor`, engañosa) en vez del Bluetooth listo y sin medir.
4. 17:24:21 el Wi-Fi se corta → ble (`causa=caida`). Dos cambios de sobra y lo que iba se movió dos veces.

**Prueba de la raíz** (elegir puro): `{lan,ble,net listos; malo:{lan,ble,net}}` → `lan` (texto y general). Con `malo:{lan,ble}` →
`net` (paso 1, correcto).

## Arreglo (S, zona ruta)
- `elegir()` (src/core/ruta/elegir.js, regla 3) en tres escalones: (a) el primero ni MALO ni en prueba; (b) si no hay, el primero
  que no está MALO **medido** (el que está en prueba vale: «sin otro camino, la prueba no frena nada», calidad_live.js:17);
  (c) todos MALO medido → el de siempre, con `motivo = 'todos MALO: el de siempre'` y en `diag_v2.causaCambio` → `todos_malos`.
- Hechos: `_rutaHechos` (ble_startup.js) pasa `h.prueba = { ble: cal._enPruebaBle(nx) }` y `h.malo.ble` SIN la prueba
  (`rangoDe(nx, c, { sinPrueba: true })`; hoy la prueba se mete en `rangoDe` y no se distingue de un MALO medido).
- Roja antes: caso en `tests/sim/mando.js` (o calidad.js) con lo de arriba → hoy `lan`, después `ble`. Contraprueba: con el
  Bluetooth en prueba y otro camino bueno sigue saliendo por el bueno (lo del 06-12, Vivo −98 dBm, no cambia).

## Vecinos (no son nuevos)
- 463n4saw: la ventana [8,20) se reenvía 5 veces por WL con el Wi-Fi en MALO (relink `keepTooBig` lo deja) y queda en 95 % →
  P3 de diag3264.  · «Sin clave pública» de dbfe cada ~5 s → P6/P6b (Cola d).  · Wi-Fi Direct 6/6 «el otro no respondió» (03:11).
