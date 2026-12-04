# Índice de documentos — la puerta de entrada (creado 03-12-2026; rehecho 04-12-2026)

> **Estado del documento (04-12):** VIGENTE · tipo: índice · al crear, cerrar o pasar a historia un documento, se cambia su fila aquí.

**Para qué (dueño 03-12 y 04-12):** saber de un vistazo qué documento manda para cada cosa, si sigue vigente y cuándo abrirlo, sin
abrirlos todos, para que cualquier revisión sea rápida y fiable. **Cómo se lee:** se busca en la tabla «Si buscas…» (§A) y se abre solo
el documento y la sección que dice. Cada documento lleva arriba una línea «Estado del documento (fecha): VIGENTE / REFERENCIA /
HISTÓRICO · tipo · índice». `nexo-private/…` = repositorio PRIVADO `maurizio-bot/nexo-private` (se clona solo si la tarea lo necesita).

**Estado:** VIGENTE = manda y se mantiene · REFERENCIA = se consulta, no se mantiene (foto de un día o algo ya hecho) · HISTÓRICO =
superado (se busca con grep) · ⏸ = congelado hasta después de EDC. **Prioridad** (como el TABLERO): 🔴 urgente · 🟠 este mes · 🟢 después.

## A. Si buscas X → abre Y
| Si buscas… | Abre | Sección |
|---|---|---|
| Qué hago al empezar una sesión | `ESTADO.md` | bloque TRASPASO (≤ 60 líneas) |
| Reglas del dueño (gasto, cuándo subir APK, pruebas, respuestas) | `CLAUDE.md` | GASTO, CUÁNDO SUBIR |
| Qué falta por área y con qué peso; % de avance | `docs/AREAS.md` | tabla «Resumen» y lista 🔴; recalcular con `python3 tools/areas_calc.py docs/AREAS.md` |
| Lo urgente de la semana que no es código (tienda, probadores, fechas) | `nexo-private/TABLERO.md` | §1 URGENTE; §3 decisiones del dueño |
| Fechas de la tienda y la prueba cerrada | `nexo-private/negocio/DOC1_LANZAMIENTO.md` | tabla de fechas y O1 |
| Rumbo del producto, lanzamiento y metas de negocio | `nexo-private/negocio/PLAN_NEXBEAT.md` | partes 1–5 |
| Seguridad: qué falta y qué espera decisión | `nexo-private/AREAS_PRIVADAS.md` | §1 |
| Negocio y dinero: qué falta | `nexo-private/AREAS_PRIVADAS.md` | §6 |
| Cómo elegir el camino de envío (reglas del dueño) | `docs/DECISIONES_30-11.md` | §3 escaneo, §4 caminos, §7 rangos |
| Qué tan bien está cada camino (casillas, %), medición de internet | `docs/CALIDAD_CAMINOS.md` | tabla por camino; §6 internet |
| Cambio de camino por calidad medida (E0–E4) | `docs/CAMBIO_CAMINOS_PLAN.md` | escalones |
| Dos Nexbeat que eligen juntos (P1–P5) | `docs/COORDINACION_CAMINOS.md` | P1 a detalle |
| Contrato de caminos, `elegir()`, caminos nuevos (Wi-Fi Aware…) | `docs/CONTRATO_CAMINOS_28-11.md` | §B.2.10 caminos nuevos |
| Bluetooth en el nativo (LinkFsm, vuelve sola) | `docs/PLAN_BLUETOOTH_28-11.md` | fases |
| Auditoría de caminos por fases | `docs/AUDITORIA_CAMINOS.md` | F0–F5 |
| Qué debe decir el diagnóstico de transporte | `docs/DIAG_TRANSPORTE_PLAN.md` | — |
| Multitud / EDC (cientos de Nexbeat) | `docs/EDC_LIMITES.md` | lista de límites |
| Modo concierto, «¿Dónde están todos?», UWB | `docs/MODO_CONCIERTO.md` | Estado; «Nativo: propuesta A» |
| Despertar con FCM (entrega con la app cerrada) | `docs/FCM.md` | fases; endurecimiento |
| Fénix (recuperar la cuenta con guardianes) | `docs/FENIX.md`; diseño completo en `nexo-private/seguridad/FENIX_ENTORNO.md` | — |
| Funciones frente a WhatsApp/Telegram/Signal | `docs/COMPARATIVA_APPS.md` | §1–§8 |
| Plan para acortar distancia (2000 mensajes, sincronía, grupos 100, baratos) | `docs/PLAN_CAPACIDAD_27-11.md` | «Avance» arriba; §0–§7 |
| Pasar de la APK de GitHub a la de la tienda | `docs/PASO_A_TIENDA.md` | — |
| Textos para Play Console (ficha, permisos, seguridad de datos, clasificación, términos) | `nexo-private/negocio/PLAY_FICHA/` | un archivo por formulario |
| Probadores de la prueba cerrada | `nexo-private/negocio/PROBADORES.md` | — |
| Qué probó el dueño en teléfonos y por qué camino | `docs/MATRIZ_MISIONES.md` | — |
| Qué trae la próxima APK (texto para el usuario) | `NOVEDADES.md` | bloque `<!-- APK -->` |
| Qué traía una build vieja; bases estables y cómo volver | `docs/PROGRESO.md` (grep) | — |
| Qué módulo del código hace qué | `docs/ESTRUCTURA.md` | — |
| Pruebas: qué correr antes de subir | `CLAUDE.md` GASTO; `node tests/sim/prepush.js --list` | — |
| Índice de robustez y fallos conocidos por área | `docs/ROBUSTEZ.md` (grep) y `tests/sim/robustez.json` (`debiles`; `"g": "resuelto"` = ya arreglado) | — |
| Diagnósticos de teléfonos reales y tiempos de conexión | `nexo-private/diagnosticos/` | `diag_stats.js`, `tools/tiempos_conexion.cjs --resumen` |
| Canal directo de diagnósticos a Claude | `docs/CANAL_DIAGNOSTICO.md` | — |
| Forma de trabajo con el dueño (modo adelanto, contexto) | `docs/COMO_TRABAJAMOS.md` | §8, §9 |
| Legal, fiscal, licencia | `nexo-private/negocio/LEGAL_Y_FISCAL.md` | — |
| Marca, nombre, logo | `nexo-private/negocio/NOMBRE.md`, `negocio/icono_nexbeat_E2/` | — |
| Algo viejo (traspasos, pendientes y progreso hasta el 01-12, auditorías y planes superados) | `docs/historial/` (grep, no leer entero) | — |

## B. Documentos del repositorio público (`nexo-app`)
### B.0 Para empezar
| Documento | Estado | Prior. | Para qué sirve / cuándo abrirlo |
|---|---|---|---|
| `CLAUDE.md` | VIGENTE (reglas) | — | Reglas del dueño. Se carga solo en cada sesión. |
| `ESTADO.md` | VIGENTE (estado) | 🔴 | Bloque TRASPASO: lo inmediato. Lo primero que se lee. |
| `docs/AREAS.md` | VIGENTE (estado) | 🔴 | Avance por área (global 59 % al 04-12) y lista 🔴. Al cerrar un bloque, mover su línea y recalcular. |
| `docs/INDICE.md` | VIGENTE (índice) | — | Este archivo. |

### B.1 Caminos y robustez (área 2)
| Documento | Estado | Prior. | Para qué sirve / cuándo abrirlo |
|---|---|---|---|
| `docs/DECISIONES_30-11.md` | VIGENTE (reglas) | 🔴 | Decisiones del dueño sobre escaneo, caminos, pruebas y rangos; manda sobre el plan BT y el contrato. |
| `docs/CALIDAD_CAMINOS.md` | VIGENTE (estándar + registro) | 🔴 | Antes de tocar un camino: sus casillas, nivel y qué le falta; §6 internet medido. |
| `docs/COORDINACION_CAMINOS.md` | VIGENTE (diseño + plan) | 🔴 | Al trabajar P1–P5 (estado entre los dos, base del modo multitud). |
| `docs/CAMBIO_CAMINOS_PLAN.md` | VIGENTE (plan) | 🔴 | Al trabajar el cambio de camino (gemelo Kotlin, `elegir()`, E4 llamada). |
| `docs/AUDITORIA_CAMINOS.md` | VIGENTE (plan) | 🟠 | Cuando se haga la auditoría F0–F5. |
| `docs/CONTRATO_CAMINOS_28-11.md` | VIGENTE (contrato) | 🟠 | Al programar cualquier camino o `elegir()`; caminos nuevos §B.2.10. |
| `docs/PLAN_BLUETOOTH_28-11.md` | VIGENTE (contrato + plan) | 🟠 | Al tocar el Bluetooth nativo. |
| `docs/DIAG_TRANSPORTE_PLAN.md` | VIGENTE (plan) | 🟠 | Al cambiar lo que escribe el diagnóstico. |
| `docs/ENRUTADO_27-11.md` | VIGENTE (diseño) | 🟢 | Enrutado por contacto con causa medida (el código lo nombra). |
| `docs/EDC_LIMITES.md` | VIGENTE (estudio) | 🟠 | Al trabajar el modo multitud. |
| `docs/FCM.md` | VIGENTE (diseño) | 🟠 | Al tocar el despertador FCM o la entrega con la app cerrada. |
| `docs/REDES.md` | REFERENCIA (20-11) | — | Velocidad, batería y datos de cada red. |
| `docs/WIFI.md` · `docs/INTERNET.md` | REFERENCIA | — | Cómo se armaron el Wi-Fi local y el internet por relés. |
| `docs/SERVIDOR_PROPIO.md` | REFERENCIA ⏸ | — | Relé propio de pago: espera ingresos. |
| `docs/CONTRATOS_ENTREGA_OFFLINE_FASE_AB.md` | REFERENCIA (hecho) | — | Buzón de archivos y despertar (fases A–B); el código lo nombra. |

### B.2 Producto, seguridad, concierto, tienda
| Documento | Estado | Prior. | Para qué sirve / cuándo abrirlo |
|---|---|---|---|
| `docs/PLAN_CAPACIDAD_27-11.md` | VIGENTE (plan aprobado) | 🟢 (§1 el 06-12) | Funciones para acortar distancia; «Avance» arriba dice qué está hecho. |
| `docs/COMPARATIVA_APPS.md` | REFERENCIA (27-11, NEXO al día 04-12) | — | Antes de proponer una función: qué tienen las otras. |
| `docs/MODO_CONCIERTO.md` | VIGENTE (diseño) | 🟢 | Al tocar el modo concierto o la búsqueda; falta medir en campo. |
| `docs/FENIX.md` | VIGENTE (diseño) | 🟢 | Respaldo repartido y recuperación (resumen público). |
| `docs/PASO_A_TIENDA.md` | VIGENTE (plan, 0 %) | 🟠 | Antes de invitar a los contactos actuales a la de la tienda (cuando el dueño diga). |
| `docs/MATRIZ_MISIONES.md` | VIGENTE (registro) | 🟠 | Al recibir una prueba física del dueño: qué ya está probado. |

### B.3 Trabajo, pruebas y registros
| Documento | Estado | Prior. | Para qué sirve / cuándo abrirlo |
|---|---|---|---|
| `docs/COMO_TRABAJAMOS.md` | VIGENTE (reglas) | — | Forma de trabajo (modo adelanto §8, contexto §9). |
| `docs/ROBUSTEZ.md` | VIGENTE (registro + reglas) | — | Índice de robustez y rutina diaria §5 (grep). |
| `docs/ESTRUCTURA.md` | VIGENTE (referencia) | — | Antes de buscar en el código: qué archivo hace qué. |
| `docs/CANAL_DIAGNOSTICO.md` | VIGENTE (referencia) | — | Canal directo de diagnósticos. |
| `NOVEDADES.md` | VIGENTE (registro) | — | Al subir una APK: escribir el bloque `<!-- APK -->` (≤ 500 caracteres). |
| `docs/PROGRESO.md` | HISTÓRICO | — | Historial de builds y bases estables (grep). |
| `docs/PENDIENTES.md` | HISTÓRICO (puntero) | — | La lista vieja está en `docs/historial/`; el código lo nombra: no se mueve. |
| `README.md` | REFERENCIA | — | Presentación del repositorio. |

### B.4 Historia (`docs/historial/`, no se mantiene; grep)
Traspasos viejos (`ESTADO_traspaso_hasta_*`), `PENDIENTES_hasta_2026-12-01.md`, `PROGRESO_hasta_2026-12-01.md`, colas
(`COLA*.md`), pruebas físicas, investigaciones, revisiones externas y la auditoría de conexiones del 28-11
(`AUDITORIA_CONEXIONES_28-11.md`, movida el 04-12: superada por el contrato, el plan BT y CALIDAD_CAMINOS).

## C. Documentos del repositorio privado (`nexo-private`)
| Documento | Estado | Para qué sirve / cuándo abrirlo |
|---|---|---|
| `TABLERO.md` | VIGENTE (estado) | Lo primero en cualquier sesión que no sea solo código: urgentes §1, áreas §2, decisiones §3. |
| `AREAS_PRIVADAS.md` | VIGENTE (estado) | Áreas 1 Seguridad y 6 Negocio, con pesos (entran en el global de AREAS). |
| `README.md` | VIGENTE | Qué hay en el privado. |
| `negocio/PLAN_NEXBEAT.md` | VIGENTE (plan; manda) | Rumbo, escalera de lanzamiento y metas de negocio. |
| `negocio/DOC1_LANZAMIENTO.md` | VIGENTE (plan con fechas) | Tareas de tienda y lanzamiento con fecha y estado. |
| `negocio/DOC2_PRIMEROS_10_MINUTOS.md` | VIGENTE (diseño) | Experiencia del usuario nuevo (bienvenida, primer chat). |
| `negocio/PLAY_FICHA/` (FICHA, PERMISOS_Y_SERVICIOS, SEGURIDAD_DE_LOS_DATOS, CLASIFICACION_Y_PRUEBA_CERRADA, POLITICA_DE_PRIVACIDAD, TERMINOS_DE_USO) | VIGENTE (textos listos; términos en borrador) | Al llenar Play Console. |
| `negocio/PROBADORES.md` | VIGENTE (registro) | Lista de la prueba cerrada. |
| `negocio/LEGAL_Y_FISCAL.md` | VIGENTE (plan) | Contadora, IMPI, términos. |
| `negocio/icono_nexbeat_E2/`, `negocio/sitio_nexbeat/` | VIGENTE | Logo vigente; página pública de privacidad. |
| `seguridad/FENIX_ENTORNO.md` | VIGENTE (diseño) | Recuperación de cuenta (manda sobre `FENIX_RECUPERACION.md`). |
| `seguridad/PARA_LA_AUDITORIA_FINAL.md` | VIGENTE (lista) | Apuntes para la auditoría final antes de la tienda. |
| `seguridad/AUDITORIA_FINAL_2026-11-23.md`, `AUDITORIA_COMPLETA_03-11.md`, `AUDITORIA_ZIP_03-11.md`, `SEGURIDAD.md`, `SEGURIDAD_ATAQUE_2026-11-07.md` | REFERENCIA | Auditorías y análisis; AREAS_PRIVADAS cita sus pendientes. |
| `negocio/PLAN_NEGOCIO.md`, `RENTABILIDAD_MX.md`, `PAGOS_PROPUESTA.md`, `DIFUSION.md`, `CONVERSACION_ESTRATEGIA_2026-11-10.md`, `REVISION_EXTERNA_2026-11-19.md`, `PROPUESTA_RETENCION_2026-11-30.md`, `WHATSAPP_VS_NEXO.md`, `NOMBRE.md`, `PLAY_CODIGO_2026-11-22.md`, `PENDIENTES_NEGOCIO.md`, `icono_sol/` | REFERENCIA | Fuentes que resume `PLAN_NEXBEAT.md`; se consultan, no se mantienen. |
| `negocio/IDEAS.md`, `EMPRESAS_*`, `ESTUDIO_MINIJUEGOS.md`, `STREAM_PROPUESTA.md`, `IOS_*` | REFERENCIA ⏸ | Después de EDC. |
| `negocio/PLAN.md`, `PLAN_DE_BATALLA.md`, `RUTA_LANZAMIENTO.md`, `LANZAMIENTO.md`, `SISTEMA_LANZAMIENTO_HIBRIDO_2026-11-30.md`, `MONETIZACION_Y_ENTRETENIMIENTO.md`, `DICIEMBRE.md`, `A_LA_PAR.md`, `COMPARATIVA.md`, `IDENTIDAD.md`, `DISENO_2026.md`, iconos viejos, `seguridad/AUDITORIA.md`, `FENIX_RECUPERACION.md`, `VERIFICACION_ANALISIS_03-11.md` | HISTÓRICO | Superados (casi todos por `PLAN_NEXBEAT.md`); se quedan en su sitio porque otros documentos los nombran. |
| `diagnosticos/diagnosticos.json`, `tiempos_conexion.json` | registro | Cada diagnóstico del dueño (datos de personas reales: no al público). |
