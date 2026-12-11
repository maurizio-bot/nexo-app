# Dos carriles separados: revisión rápida por cambio y revisión completa nocturna (11-12) — DISEÑO DEL DUEÑO

> **Decisión del dueño (11-12, ~21:40 México):** el trabajo y la revisión completa van **separados e independientes**: la sesión de
> trabajo sigue con lo suyo (revisión rápida por cambio) y la completa corre aparte, de noche, sobre la última APK verde, sin frenar ni
> estorbar al trabajo. Sustituye a «Lo que decide el dueño» de abajo.
>
> - **Carril 1 (trabajo, día y noche):** `rev/*` = pruebas del mapa + núcleo fijo + Kotlin si cambió + APK (~10–15 min) → publicar.
> - **Carril 2 (completa, independiente):** las 515 en el CI sobre la última NEXOCHAT verde, **cada noche a las 02:00 México** (programada)
>   y a mano cuando se quiera. No es requisito de ninguna APK, no usa la máquina de la sesión ni tokens. Verde → nada. Roja → la revisora
>   busca la causa y qué APK la trajo, y va **primera en la cola** de la sesión de trabajo como arreglo de raíz.
> - Los cambios que el mapa no ve (estilos, compilación, simulador, mapa viejo) siguen con revisión completa en el carril 1.

## Propuesta original

**Problema (dueño 11-12: «por cambios chicos nos tardamos mucho»):** cualquier cambio, aunque sea de una línea, cuesta ~1 h 10 a
1 h 50: zona 20–50 min + **CI de revisión 36–40 min fijos** + publicar ~6 min. El CI corre **las 515 pruebas en cada revisión**.
Medido en la última corrida completa (48692243220): 4 partes de 28–32 min cada una (~125 min de pruebas, ~15 s por prueba en promedio)
+ compilar 2 min. El tamaño del cambio no cambia nada.

## Qué se propone
En `rev/*` (revisión) el CI corre solo:
1. **Las pruebas que el mapa relaciona con el cambio** (las mismas que elige la zona: hoy 19 para `puente-espera`, 115 con un archivo
   común como `net_publish.js`). Se calculan contra la última corrida **completa** verde, no contra la anterior, para que nada se escape
   entre dos revisiones rápidas.
2. **Un núcleo fijo** de ~25–30 pruebas que cubren lo esencial: texto por Bluetooth, por Wi-Fi y por internet, acuses ✓✓, cifrado,
   «Agregar», arranque, adjunto y reconexión. Corre siempre.
3. **Las pruebas de Kotlin**, si cambió Kotlin, y **compilar la APK**, como hoy.

**La corrida completa (515) sigue existiendo**, pero no en cada cambio:
- una vez por noche y otra a mediodía (programadas, sobre NEXOCHAT);
- y siempre que haya un cambio que el mapa no puede ver bien: archivos de `src` que no son JS (estilos, página), `package.json`,
  la compilación, los ayudantes del simulador (`native_mock.js` y similares), un mapa de más de 24 h o un cambio de nivel superior
  no inocuo. En esos casos la revisión es completa, como hoy.
- **Si una corrida completa sale roja:** se sabe qué APK lo trajo (entre dos completas hay pocas revisiones), se arregla de raíz o se
  revierte, como cualquier rojo.

## Cuánto ahorra (estimado con los tiempos medidos)
| Cambio | CI hoy | CI con mapa |
|---|---|---|
| Chico, pocas funciones (p. ej. `puente-espera`, 19 pruebas + núcleo) | 36–40 min | **~8–10 min** |
| Archivo común (115 pruebas + núcleo) | 36–40 min | **~12–15 min** |
| Algo que el mapa no ve (estilos, compilación…) | 36–40 min | 36–40 min (completa) |

Con la zona ya corta (arreglo del mapa) y esto, un cambio chico quedaría en **~30–40 min** de punta a punta, en vez de ~1 h 10–1 h 50.

## Qué se pierde y cómo se compensa
- **Riesgo:** un fallo en una parte que el mapa no relaciona con el cambio (efectos indirectos por tiempos o estado compartido) podría
  pasar a una APK y verse en la corrida completa siguiente, unas horas después, no antes de publicar.
- **Compensación:** el núcleo fijo cubre lo crítico en cada cambio; las completas dos veces al día acotan el daño a pocas APK; los
  cambios que el mapa no ve van siempre completos; y las inestables conocidas no se saltan nunca.

## Lo que decide el dueño
1. ¿Revisión con mapa + núcleo en `rev/*`, y completas dos veces al día? (recomendado)
2. ¿O completas más seguido (p. ej. cada 3 APK) a cambio de algo menos de ahorro?

Con el sí, la sesión de trabajo lo implementa como paquete de método (B5), con su prueba y su roja antes.
