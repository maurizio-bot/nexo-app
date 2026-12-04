# Índice de documentos (creado 03-12-2026)

> **Estado del documento:** VIGENTE · tipo: índice · al día 04-12 (reordenado por área). Al crear, cerrar o pasar a historia un documento, se cambia su fila aquí.

**Para qué (dueño 03-12):** saber de un vistazo qué documento manda para cada objetivo, si sigue vigente, cuánto va y qué prioridad
tiene, sin abrirlos todos. **Cómo se lee:** se busca el objetivo y se abre solo el documento que manda. El estado vivo por área está en
`docs/AREAS.md`; lo que no es código (tienda, lanzamiento, marca, negocio, legal), en el `TABLERO.md` del repositorio privado.
Cada documento vigente lleva arriba una línea «Estado del documento» con lo mismo que su fila.

**Tipo:** estado (foto de hoy) · reglas · diseño (cómo debe funcionar) · plan (escalones por hacer) · contrato (especificación para
programar) · estudio/auditoría (foto de un día) · registro · historia. **Vigente:** ✅ manda · 📎 referencia (se consulta, no se mantiene)
· 🗄 historia. **Prioridad** (igual que el TABLERO): 🔴 urgente · 🟠 este mes · 🟢 después · ⏸ congelado. **%:** el de su área en
AREAS.md o el que calcula el propio documento; «—» si no aplica.

**Regla del orden (04-12):** un documento VIVO por área (el «hub»: qué manda hoy y dónde está el detalle); los documentos de detalle que
el código nombra en sus comentarios NO se mueven (si se movieran, los comentarios quedarían rotos); lo cumplido o superado pasa a
`docs/historial/`. No se mueven tampoco los que leen scripts o pruebas (`NOVEDADES.md`, `docs/AREAS.md`, `docs/ROBUSTEZ.md`).

## 0. Para empezar una sesión
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `CLAUDE.md` | reglas | ✅ | — | — | Lo indispensable de cada sesión (idioma, principio, qué leer, preflight/prepush, 20 %). |
| `docs/ESTANDAR.md` | reglas | ✅ | — | — | Estándar de trabajo único: todas las reglas con su porqué (gasto, decidir, pruebas, subir, diagnósticos, documentos). Se lee por secciones. |
| `ESTADO.md` (bloque TRASPASO) | estado | ✅ | — | 🔴 | Lo inmediato: qué sigue, pruebas en curso. Se lee al empezar. |
| `docs/AREAS.md` | estado | ✅ | global 56 % | 🔴 | Avance por área con pesos y la lista 🔴. Recalcular: `python3 tools/areas_calc.py docs/AREAS.md`. |
| `nexo-private/TABLERO.md` | estado | ✅ | — | 🔴 | Lo que no es código y lo URGENTE de la semana (§1). |
| `docs/INDICE.md` | índice | ✅ | — | — | Este archivo. |

## 1. Caminos: conexión, cambio de camino y robustez (área 2 — 53 %)
**Hub del área: `docs/CAMINOS.md`** (principios, qué documento manda, estado por camino, cambio de camino, auditoría F0–F5).
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/CAMINOS.md` | estado + decisiones | ✅ | — | 🔴 | Documento vivo del área: empezar aquí. |
| `docs/DECISIONES_30-11.md` | decisiones del dueño | ✅ | — | 🔴 | §3 escaneo BT, §4 camino según dónde está el otro, §6 diagnósticos 29-11, §7 rangos bueno/intermedio/malo; manda sobre el plan BT y el contrato. |
| `docs/CALIDAD_CAMINOS.md` | estándar + registro | ✅ | Bluetooth 48 % | 🔴 | Casillas M1–M12 por camino, nivel 0–5; huecos de Bluetooth. |
| `docs/COORDINACION_CAMINOS.md` | diseño + plan | ✅ | P1–P3 en app | 🔴 | Dos Nexbeat se dicen su estado y eligen juntos; escalones P1–P5. |
| `docs/CAMBIO_CAMINOS_PLAN.md` | plan | ✅ | E1–E3 hechos | 🔴 | Cambio de camino por calidad medida, E0–E4 (E4 = llamada). |
| `docs/CONTRATO_CAMINOS_28-11.md` | contrato + diseño | ✅ | — | 🟠 | Contrato común, tabla `elegir()`, anti-oscilación, calendario; §G manda sobre §F; §B.2.10 caminos nuevos. |
| `docs/PLAN_BLUETOOTH_28-11.md` | contrato + plan | ✅ | fases 1–2 hechas | 🟠 | Capa Bluetooth en el nativo (LinkFsm, prueba de vida, vuelve sola); §7.0 manda sobre §4–§5. |
| `docs/ENRUTADO_27-11.md` | diseño | ✅ | — | 🟢 | Enrutado por contacto con causa medida (base del contrato). |
| `docs/EDC_LIMITES.md` | estudio | ✅ | n.º 1 hecho | 🟠 | Multitud: límites con cientos de Nexbeat cerca (P5, meta EDC). |
| `docs/REDES.md` | estudio | 📎 | — | 🟢 | Panorama de cada red (velocidad, conexión, batería, datos) del 20-11. |
| `docs/WIFI.md` | diseño | 📎 | — | — | Cómo se armó el Wi-Fi local (oct-11). |
| `docs/SERVIDOR_PROPIO.md` | diseño | 📎 | — | ⏸ | Relé propio de pago: espera ingresos (16-11). |

## 2. Entrega sin la app abierta (área 2)
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/FCM.md` | diseño | ✅ | — | 🟠 | Despertador tipo WhatsApp (FCM) sin que el servidor vea el contenido (#87). |
| `docs/CONTRATOS_ENTREGA_OFFLINE_FASE_AB.md` | contrato | 📎 | hecho | — | Buzón de archivos y despertar robusto (fases A–B, 09-11). El código lo nombra: no se mueve. |

## 3. Diagnóstico
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/DIAGNOSTICO.md` | referencia | ✅ | — | — | Documento vivo: canal directo de diagnósticos a Claude (llave, relés, qué trae cada uno). Reglas de revisión: `docs/ESTANDAR.md` §7. |
| `docs/DIAG_TRANSPORTE_PLAN.md` | plan | ✅ | §1–§4 hechos | 🟠 | Cuadre por contacto, pérdidas, archivos, calidad de caminos en el diagnóstico; falta §5 resto y §6. |

## 4. Seguridad (área 1 — 54 %)
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/FENIX.md` | diseño | ✅ | — | 🟢 | Recuperar la cuenta con los guardianes (desde 4, trozos dañados). |
| `nexo-private/AREAS_PRIVADAS.md`, `nexo-private/seguridad/` | estado + auditorías | ✅ | 54 % | 🟢 | Detalle de seguridad (privado). Auditoría final: una, antes de la tienda. |

## 5. Concierto y multitud
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/MODO_CONCIERTO.md` | diseño | ✅ | parte de la app hecha | 🟢 | Grupo en un concierto, «¿Dónde están todos?», UWB para los últimos metros. |

## 6. Tienda y publicación (área 7 — 48 %)
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `nexo-private/TABLERO.md` §1 y `negocio/DOC1_LANZAMIENTO.md` | estado + plan | ✅ | — | 🔴 | Camino crítico de la tienda (probadores, AAB, Play Console, capturas). |
| `docs/TIENDA.md` | plan + registro | ✅ | paso: 0 % | 🟠 | Documento vivo (lo técnico del repo): §1 paso de la APK de GitHub a la de la tienda; §2 matriz de misiones (pruebas físicas del dueño). |

## 7. Producto y competencia
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/PLAN_CAPACIDAD_27-11.md` | plan | ✅ | — | 🟢 | «Acortar la distancia» con las otras apps (aprobado 27-11). El código lo nombra. |

## 8. Pruebas y código
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/ROBUSTEZ.md` | registro | ✅ | — | — | Revisiones y medición de robustez (se busca con grep; lo nombran `tests/sim/robustez.js` y `tools/diag_analyze.cjs`). Rutina: ESTANDAR §5–§7. |
| `tests/sim/README.md` | referencia | ✅ | — | — | Cómo funciona el simulador y sus pruebas. |
| `docs/ESTRUCTURA.md` | referencia | ✅ | — | — | Qué módulo hace qué en el código. |
| `NOVEDADES.md` | registro | ✅ | — | — | Lo nuevo de cada APK (bloque `<!-- APK -->` = la siguiente; lo leen pruebas). |
| `README.md` | referencia | 📎 | — | — | Presentación del repositorio. |

## 9. Historia (no se mantienen; buscar con grep)
| Documento | Qué tiene |
|---|---|
| `docs/PROGRESO.md` | Historial de builds y bases estables (cómo volver a una). |
| `docs/PENDIENTES.md` | Puntero: la lista vieja de pendientes está en `docs/historial/`. El código lo nombra: no se mueve. |
| `docs/historial/` | Planes, revisiones, traspasos y pendientes viejos. Movidos el 04-12: `COMO_TRABAJAMOS` (→ ESTANDAR), `AUDITORIA_CAMINOS` (→ CAMINOS §6), `AUDITORIA_CONEXIONES_28-11`, `INTERNET`, `CANAL_DIAGNOSTICO` (→ DIAGNOSTICO), `PASO_A_TIENDA` y `MATRIZ_MISIONES` (→ TIENDA), `COMPARATIVA_APPS`, `DECISIONES_30-11_cumplido` (§1–§2). Antes: `PRUEBAS_FISICAS`, `PLAN_ENTREGA`, `NEXO_CONTEXTO`, `REVISION_*_29-11`, `MEDICION_CAMINOS`, `COLA_DE_PULIDO`. |
