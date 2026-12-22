# PLAN TOP 3 — de 6,7 a más de 9,1 (pendientes ordenados por prioridad y tamaño)

> **Estado (22-12-2026):** REFERENCIA. Sus fechas (P0 hasta el 13-12) ya pasaron y el «congelar funciones nuevas» lo levantó el dueño el
> 22-12 para las funciones de uso diario (menciones, notas, carpetas…). El orden vigente: `docs/COLA_S.md`, `docs/COLA_F.md` y
> «Orden de trabajo» de `docs/AREAS.md`. Comprobado en el código el 22-12: filas 1, 2 (I1) y 3 HECHAS; 4 y 7 en parte; 8 (I3) y 9 sin terminar;
> 15 (letra), 22 (iPhone) y la parte R8 de la 23 sin código. Las notas (6,7…) son de la APK 3294: no se han vuelto a medir.

## 1. Dónde estamos y adónde vamos
Análisis externo de la APK 3294 (0–10; media simple de 5 dimensiones):

| | Robustez | Funcionalidad | Calidad | Seguridad | UX | **Media** |
|---|---|---|---|---|---|---|
| **Nexbeat 3294** | 6,0 | 8,5 | 6,5 | 5,8 | 6,7 | **6,7** |
| 4.º SimpleX | 8,5 | 8,2 | 8,7 | 9,5 | 8,0 | 8,6 |
| 3.º Telegram | 9,5 | 9,8 | 9,5 | 7,2 | 9,5 | 9,1 |
| **Meta 1 (pasar a SimpleX)** | 8,5 | 8,7 | 8,5 | 9,0 | 8,5 | **≥ 8,7** |
| **Meta 2 (pasar a Telegram)** | 9,3 | 9,0 | 9,2 | 9,5 | 9,0 | **≥ 9,2** |

**Decisión:** la funcionalidad (8,5) ya es nuestro punto fuerte. **Congelar funciones nuevas** hasta la Meta 1; todo el esfuerzo a
seguridad (5,8), robustez (6,0), calidad (6,5) y UX (6,7). Lo que más resta, según el informe: enrutado sin un único dueño probado,
falta de evidencia de ejecución (batería y teléfonos), seguridad S1–S6 y una app con demasiadas funciones a la vista.

## 2. Reglas del plan
- **Prioridad:** P0 = ahora (antes del reinicio semanal, dom 13-12) · P1 = semana siguiente · P2 = después · P3 = tras la Meta 1.
- **Tamaño** (horas de Claude, sin CI): XS < 30 min · S ≤ 1 h · M 1–4 h · L > 4 h (se parte en paquetes de ≤ 1 h).
- Cada punto con el método de siempre: causa raíz, roja antes → verde, zona, CI y APK. **[dueño]** = necesita al dueño; se anota en
  «Esperando al dueño» y se sigue con el siguiente.
- Los números de la tabla se vuelven a medir con la misma rúbrica al cerrar cada fase (§4).

## 3. Pendientes ordenados

### P0 — ahora (hasta dom 13-12)
| # | Qué | Dimensión | Tamaño | Detalle |
|---|---|---|---|---|
| 0 | Terminar lo que está en curso: «Agregar» (#3296), P7, dos carriles + mapa (d2) | Calidad/Robustez | S c/u | TRASPASO |
| 1 | **I4** quitar el plugin muerto nexo-auth (AES-CBC) de la compilación y del repo | Seguridad (S6) | XS | AREAS, I4 |
| 2 | **I1** E1 repetido con otro id: descartar el cifrado repetido (borrado por antigüedad) + corte E1 el 18-12 | Seguridad (S1) | S | AREAS, I1 |
| 3 | **I2** migración en reposo atómica (temporal + renombrar) + contador en el diagnóstico | Seguridad (S4) | S | AREAS, I2 |
| 4 | **Esperas por hechos — Bluetooth** (W1–W4: estado GATT, cola al caer, CCC, «no conectado») | Robustez | M (4 paq.) | ESPERAS_CAMINOS §Aceptación |
| 5 | **Evidencia publicada:** la nocturna de 02:00 deja un resumen (pasan/fallan/inestables, fecha, APK) en el repo | Calidad | S | ci_mapa_propuesta |
| 6 | Seis inestables conocidas a raíz (BIG, LPVIDA, estadovideo, TIKTOK, videollamada con carga…): ninguna «pasa sola» | Calidad/Robustez | M | TRASPASO e) |

### P1 — semana siguiente
| # | Qué | Dimensión | Tamaño | Detalle |
|---|---|---|---|---|
| 7 | Esperas por hechos — Wi-Fi local (W5–W7), internet (W8, re-verificar tras (b)9), puente/Jump/WD (W9–W11), calidad (W12–W13) | Robustez | L (4 paq.) | ESPERAS_CAMINOS |
| 8 | **I3** almacenamiento nativo con lista blanca sacada del uso real + rutas normalizadas | Seguridad (S5) | S | AREAS, I3 |
| 9 | **Gemelo Kotlin del decisor** (M11b): vectores compartidos JS = Kotlin al 100 %; quitar los restos de «sombra» (ble_send.js) | Robustez/Calidad | L (3–4 paq.) | 🔴 1, CAMINOS §6 |
| 10 | **Auditoría independiente del protocolo** — elegir auditor y alcance | Seguridad (S2) | — | 🔴 9 **[dueño: auditor y dinero]** |
| 11 | **Protocolo de prueba física por APK** (pantalla apagada, app cerrada, cambio de red; 2 teléfonos) con hoja de resultados | Robustez | S + pruebas | **[dueño: teléfonos]** |
| 12 | F1 matriz camino × evento × estado de app (solo lo que no cubren W1–W13) | Robustez/Calidad | M | CAMINOS §6 |
| 13 | Reducir tokens de arranque de las sesiones (conector Docs apagado; medir) | Calidad (proceso) | XS | **[dueño: ajustes]** |

### P2 — después
| # | Qué | Dimensión | Tamaño | Detalle |
|---|---|---|---|---|
| 14 | **Pantalla principal: encontrar, agregar y conversar primero**; lo avanzado en «Más» (bienvenida ya hecha) | UX | M | **[dueño: cómo se ve]** |
| 15 | **I5** respetar la letra del sistema (textZoom = fontScale, tope 130 %) + capturas 100/115/130 % | UX | S | **[dueño: decide]** |
| 16 | Accesibilidad: etiquetas para TalkBack, contraste, áreas táctiles | UX | M | nuevo |
| 17 | Pulpo/ícono legible en tamaños chicos | UX | S | **[dueño: diseño]** |
| 18 | Juegos: estadística con Tetris normal, récords propios y de contactos, 4 botones (↓, círculo y hora: ✅ 3278–3285) | UX | S | AREAS (b)5 |
| 19 | Coordinación entre dos P2–P4 + tope de enlaces del nativo | Robustez | L | 🔴 1a |
| 20 | Segunda ronda de ataques en teléfonos + Fénix Entorno | Seguridad | M | **[dueño: teléfonos]** |
| 21 | Metadatos (S3): lo que falta de relleno | Seguridad | M | **[dueño: decide el relleno]** |
| 22 | Preparar Android para el iPhone (UUID propio + GATT nuevo) — antes de la tienda | Funcionalidad | S | AREAS (c)9 |
| 23 | Google Play: AAB en teléfonos, R8/DEX (exigido 15-02-2027), formularios | Publicación/Calidad | M | **[dueño: tienda]** |

### P3 — tras la Meta 1 (funciones nuevas, hoy congeladas)
Multitud radio Kotlin (🔴 7) · caminos nuevos (Wi-Fi Aware) · texto en el aviso con la app cerrada · llamadas (datos por relés, DTX,
eco) · notas de vídeo · poscuántico (no prometer «nivel Signal» ni «poscuántico garantizado» hasta la auditoría).

## 4. Fases y medida
| Fase | Cierra | Meta esperada |
|---|---|---|
| A (P0) | S1, S4, S6, esperas BT, evidencia nocturna, inestables | Seguridad ~7,5 · Robustez ~7,0 · Calidad ~7,5 |
| B (P1) | S5, esperas completas, gemelo Kotlin, prueba física, auditor elegido | Robustez ~8,5 · Calidad ~8,5 · Seguridad ~8,5 → **Meta 1** |
| C (P2) | UX principal, accesibilidad, coordinación, ataques, metadatos | UX ~8,5 · Seguridad ~9,0 (con auditoría) |
| D | Auditoría independiente publicada, tienda, P3 | **Meta 2** |
Al cerrar cada fase, la revisora vuelve a puntuar con la rúbrica del informe y ajusta este orden.
