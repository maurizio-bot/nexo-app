# 14 h sin APK con código de la app (11-12 02:58 → 12-12 20:00) — causa medida en GitHub

**Estado:** diagnóstico de la revisora (dueño 11-12 19:58: «quiero saber por qué no es posible una APK constante»). Datos: lista de CI,
`git log origin/NEXOCHAT`, compare de cada `rev/*`. Hora de México.

## Lo que pasó
| Hora | Hecho |
|---|---|
| 02:58 | APK 3299: la última con código de la app. 05:31, APK 3302: sin código de la app |
| 05:31–12:54 | **7 h 20 min sin ningún CI**: herramientas primero (zona por bloques) + zona local de ~2 h |
| 12:54 / 14:18 / 15:19 | **El mismo paquete (deslizar P1/P6) rojo 3 veces** (#3303–#3305). Los empujes 2 y 3 son *merges* de NEXOCHAT, no arreglos |
| ~16:15 | Revert de deslizar: **3 h 20 min después del primer rojo** (la regla dice 30 min) |
| 16:15–18:35 | 2 h 20 min sin CI: reglas v3, candados, relevos, parches B5 |
| 18:35 | G (archivo grande, JS + simulador + Kotlin) → #3306 rojo: **una prueba Kotlin que ni compilaba** |
| 19:18 | G otra vez → #3307 |

En esas 14 h: **2 paquetes de app** intentados, **5 CI y los 5 rojos o sin terminar**; **47 commits en NEXOCHAT, 42 `[skip ci]`
y 33 de reglas, revisora o TRASPASO.**

## Causas raíz (de mayor a menor peso)
1. **El proceso se come el trabajo.** Ante cada retraso se respondió con reglas, ganchos y documentos nuevos (reglas v3, candados C1–C9,
   K1–K10, L1–L8, B28–B32). Cada regla nueva es un gancho más que puede negar un commit (B2/B27 negó herramientas, B5 en auto deja
   parches sin aplicar: `zona_tope`, `reglas_v3`, `candado_revisora`) y más contexto que leer, así que las sesiones llegan antes a
   ~200k y hay más relevos (≥ 4 en el día), cada uno de 20–40 min sin avanzar. Por cada commit de app hubo ~7 de proceso.
2. **Rojo sin raíz ni revert a tiempo.** Deslizar se reintentó 2 veces sin arreglo (solo merge) en vez de revertir a los 30 min:
   ~3 h perdidas. Nada lo impidió: la regla D (rojo forzado) sigue en parche.
3. **La comprobación local no predice el CI.** 4 de 4 rojos los encontró el CI, no la zona. La zona compila el Kotlin del plugin
   (`compileKotlin`) pero **no las pruebas Kotlin** (`tests/kotlin`, «Pruebas Kotlin (JVM)»): #3306 falló por eso. Y la zona tarda hasta
   2 h (más que el CI, 35–45 min), así que cada vuelta rojo → arreglo → CI cuesta 2–3 h.
4. **Paquetes grandes, sin carril chico.** G mezcla JS, simulador, Kotlin y reanudación con `.part`; deslizar toca dos chats. Mientras
   uno está rojo no hay nada chico y verde listo para salir, así que la APK espera al paquete más difícil.
5. **El tope de 3 h solo avisa.** Lo ve la revisora, se escribe un documento y nadie cambia de plan (revertir y sacar lo verde).

## Arreglo (robusto primero)
A. **Congelar reglas nuevas** hasta que haya 3 APK seguidas en ≤ 3 h: ante un retraso, se arregla la herramienta concreta o se revierte;
   no se escribe otra regla ni otro documento de proceso. La revisora no hace commits salvo TRASPASO en relevos.
B. **Revert automático a los 30 min de un rojo** sin arreglo empujado (parche D de `apk_9h_raiz_11-12.md`): aplicarlo ya (B5, Default).
C. **La zona corre también `compileTestKotlin`** cuando cambia Kotlin o `tests/kotlin` (2–3 min), y con tope de 15 min
   (`zona_tope_c8c9_12-12.patch`, ya listo, espera Default).
D. **Carril chico:** cada APK lleva como mucho UN cambio de riesgo; lo grande va detrás, en su rama, y no bloquea a lo chico verde.
E. **CI desde el rojo + fail-fast** (Cola a1): rehacer solo lo que falló baja cada reintento de ~40 a ~10 min.

Con B + C + D (sin reglas nuevas), el día de hoy habría tenido APK a ~13:30 (revert de deslizar) y G habría salido en su primer CI.
