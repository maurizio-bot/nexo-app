# Índice de documentos (creado 03-12-2026)

> **Estado del documento:** VIGENTE · tipo: índice · al día 03-12. Al crear, cerrar o pasar a historia un documento, se cambia su fila aquí.

**Para qué (dueño 03-12):** saber de un vistazo qué documento manda para cada objetivo, si sigue vigente, cuánto va y qué prioridad
tiene, sin abrirlos todos. **Cómo se lee:** se busca el objetivo y se abre solo el documento que manda. El estado vivo por área está en
`docs/AREAS.md`; lo que no es código (tienda, lanzamiento, marca, negocio, legal), en el `TABLERO.md` del repositorio privado.
Cada documento vigente lleva arriba una línea «Estado del documento» con lo mismo que su fila.

**Tipo:** estado (foto de hoy) · reglas · diseño (cómo debe funcionar) · plan (escalones por hacer) · contrato (especificación para
programar) · estudio/auditoría (foto de un día) · registro · historia. **Vigente:** ✅ manda · 📎 referencia (se consulta, no se mantiene)
· 🗄 historia. **Prioridad** (igual que el TABLERO): 🔴 urgente · 🟠 este mes · 🟢 después · ⏸ congelado. **%:** el de su área en
AREAS.md o el que calcula el propio documento; «—» si no aplica.

## 0. Para empezar una sesión
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `CLAUDE.md` | reglas | ✅ | — | — | Lo indispensable de cada sesión (idioma, principio, qué leer, preflight/prepush, 20 %). |
| `docs/ESTANDAR.md` | reglas | ✅ | — | — | Estándar de trabajo único: todas las reglas con su porqué (gasto, decidir, pruebas, subir, diagnósticos, documentos). |
| `ESTADO.md` (bloque TRASPASO) | estado | ✅ | — | 🔴 | Lo inmediato: qué sigue, pruebas en curso. Se lee al empezar. |
| `docs/AREAS.md` | estado | ✅ | global 56 % | 🔴 | Avance por área con pesos y la lista 🔴. Recalcular: `python3 tools/areas_calc.py docs/AREAS.md`. |
| `nexo-private/TABLERO.md` | estado | ✅ | — | 🔴 | Lo que no es código y lo URGENTE de la semana (§1). |
| `docs/INDICE.md` | índice | ✅ | — | — | Este archivo. |

## 1. Caminos: conexión, cambio de camino y robustez (área 2 — 53 %)
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/DECISIONES_30-11.md` | reglas | ✅ | — | 🔴 | Decisiones del dueño 29/30-11 (rangos bueno/intermedio/malo, pruebas); manda sobre el plan BT y el contrato. |
| `docs/CALIDAD_CAMINOS.md` | estándar + registro | ✅ | Bluetooth 48 % | 🔴 | Casillas M1–M12 por camino, nivel 0–5 y peso; qué falta para que cada camino decida solo. |
| `docs/COORDINACION_CAMINOS.md` | diseño + plan | ✅ | 0 % en código | 🔴 | Dos Nexbeat se dicen su estado y eligen juntos; escalones P1–P5 (P1 a detalle). |
| `docs/CAMBIO_CAMINOS_PLAN.md` | plan | ✅ | E1–E3 hechos | 🔴 | Cambio de camino por calidad medida, escalones E0–E4 (E4 = llamada). |
| `docs/AUDITORIA_CAMINOS.md` | plan | ✅ | 0 % | 🟠 | Revisar parte por parte cada conexión, reconexión y cambio (F0–F5). |
| `docs/CONTRATO_CAMINOS_28-11.md` | contrato + diseño | ✅ | — | 🟠 | Contrato común de los caminos, tabla `elegir()`, anti-oscilación; §B.2.10 caminos nuevos (Wi-Fi Aware, punto de acceso, BT clásico). |
| `docs/PLAN_BLUETOOTH_28-11.md` | contrato + plan | ✅ | fases 1–2 hechas | 🟠 | Capa Bluetooth en el nativo (LinkFsm, prueba de vida, vuelve sola). |
| `docs/DIAG_TRANSPORTE_PLAN.md` | plan | ✅ | — | 🟠 | Qué debe decir el diagnóstico de transporte para que revisar sea aburrido. |
| `docs/ENRUTADO_27-11.md` | diseño | ✅ | — | 🟢 | Enrutado por contacto con causa medida (base del contrato). |
| `docs/EDC_LIMITES.md` | estudio | ✅ | n.º 1 hecho | 🟠 | Multitud: límites con cientos de Nexbeat cerca (P5, meta EDC). |
| `docs/REDES.md` | estudio | 📎 | — | 🟢 | Panorama de cada red (velocidad, conexión, batería, datos) del 20-11. |
| `docs/AUDITORIA_CONEXIONES_28-11.md` | auditoría | 📎 | — | — | Foto de las conexiones el 28-11 (base del contrato y del plan BT). |
| `docs/WIFI.md` · `docs/INTERNET.md` | diseño | 📎 | — | — | Cómo se armaron el Wi-Fi local y el internet por relés (oct-11). |
| `docs/SERVIDOR_PROPIO.md` | diseño | 📎 | — | ⏸ | Relé propio de pago: espera ingresos (16-11). |

## 2. Entrega sin la app abierta (área 2)
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/FCM.md` | diseño | ✅ | — | 🟠 | Despertador tipo WhatsApp (FCM) sin que el servidor vea el contenido (#87). |
| `docs/CONTRATOS_ENTREGA_OFFLINE_FASE_AB.md` | contrato | 📎 | hecho | — | Buzón de archivos y despertar robusto (fases A–B, 09-11). El código lo nombra: no se mueve. |

## 3. Seguridad (área 1 — 54 %)
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/FENIX.md` | diseño | ✅ | — | 🟢 | Recuperar la cuenta con los guardianes (desde 4, trozos dañados). |
| `nexo-private/AREAS_PRIVADAS.md`, `nexo-private/seguridad/` | estado + auditorías | ✅ | 54 % | 🟢 | Detalle de seguridad (privado). Auditoría final: una, antes de la tienda. |

## 4. Concierto y multitud
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/MODO_CONCIERTO.md` | diseño | ✅ | parte de la app hecha | 🟢 | Grupo en un concierto, «¿Dónde están todos?», UWB para los últimos metros. |

## 5. Tienda y publicación (área 7 — 48 %)
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `nexo-private/TABLERO.md` §1 y `negocio/DOC1_LANZAMIENTO.md` | estado + plan | ✅ | — | 🔴 | Camino crítico de la tienda (probadores, AAB, Play Console, capturas). |
| `docs/PASO_A_TIENDA.md` | plan | ✅ | 0 % | 🟠 | Pasar todo de la APK de GitHub a la de la tienda sin perder nada. |
| `docs/MATRIZ_MISIONES.md` | registro | ✅ | — | 🟠 | Cada prueba física del dueño: qué está probado, en qué teléfonos y por qué camino. |

## 6. Producto y competencia
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/PLAN_CAPACIDAD_27-11.md` | plan | ✅ | — | 🟢 | «Acortar la distancia» con las otras apps (aprobado 27-11). El código lo nombra. |
| `docs/COMPARATIVA_APPS.md` | estudio | 📎 | — | — | Funciones de Nexbeat frente a WhatsApp, Signal, Telegram, Briar (27-11). |

## 7. Cómo trabajamos, pruebas y código
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/ROBUSTEZ.md` | registro + reglas | ✅ | — | — | Revisiones de robustez, medición y rutina diaria (se busca con grep). |
| `docs/ESTRUCTURA.md` | referencia | ✅ | — | — | Qué módulo hace qué en el código. |
| `docs/CANAL_DIAGNOSTICO.md` | referencia | ✅ | — | — | Canal directo de diagnósticos a Claude. |
| `NOVEDADES.md` | registro | ✅ | — | — | Lo nuevo de cada APK (bloque `<!-- APK -->` = la siguiente). |
| `README.md` | referencia | 📎 | — | — | Presentación del repositorio. |

## 8. Historia (no se mantienen; buscar con grep)
| Documento | Qué tiene |
|---|---|
| `docs/PROGRESO.md` | Historial de builds y bases estables (cómo volver a una). |
| `docs/PENDIENTES.md` | Puntero: la lista vieja de pendientes está en `docs/historial/`. El código lo nombra: no se mueve. |
| `docs/historial/` | Planes, revisiones, traspasos y pendientes viejos (p. ej. `PRUEBAS_FISICAS`, `PLAN_ENTREGA`, `NEXO_CONTEXTO`, `REVISION_*_29-11`, `MEDICION_CAMINOS`). |
