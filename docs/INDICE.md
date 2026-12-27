# Índice de documentos (creado 03-12-2026)

> **Estado del documento:** VIGENTE · tipo: índice · al día 27-12, APK 3964 (filas nuevas y lo que manda hoy; las demás, del 22-12). Al crear, cerrar o pasar a historia un documento, se cambia su fila aquí.

**Para qué (dueño 03-12):** saber de un vistazo qué documento manda para cada objetivo, si sigue vigente, cuánto va y qué prioridad
tiene, sin abrirlos todos. **Cómo se lee:** se busca el objetivo y se abre solo el documento que manda. El estado vivo por área está en
`docs/AREAS.md`; lo que no es código (tienda, lanzamiento, marca, negocio, legal), en el `TABLERO.md` del repositorio privado.
Cada documento vigente lleva arriba una línea «Estado del documento» con lo mismo que su fila.

**Lo que manda hoy (27-12):** qué falta y cuánto, `docs/CUENTA_PENDIENTES.md` · cada tarea, `docs/COLA_S.md` y `docs/COLA_F.md` · quién lleva qué, `docs/TRASPASO.md` · cómo se reparte y se sube, `docs/TANDAS.md` · candados puestos, `docs/CANDADOS.md` · lo que espera al dueño, `docs/ESPERAN_A_MAU_26-12.md` del privado. Historia, no se mantienen: APROBACIONES.md, INVESTIGACION.md, PLAN_3464.md, PROCESO_RECORTE.md, RECORTE_REGLAS_21-12.md, prompt_sucesora.md, traspaso_historia.md.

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
| `docs/REVISION.md` | reglas | ✅ | — | — | Revisión estándar OBLIGATORIA paso por paso (dueño 08-12) y los bloqueos B1–B26 que la hacen cumplir. Manda sobre ESTANDAR §5–§6. |
| `docs/REVISORA.md` | historia | 🗄 | — | — | Reglas de la sesión revisora: ese rol se cerró el 21-12. |
| `docs/PLAN_TOP3.md` | plan | 📎 | — | — | Orden hacia la Meta 1 (11-12). Referencia: ahora mandan las colas S y F. |
| `docs/ESTANDAR.md` | reglas | ✅ | — | — | Estándar de trabajo único: todas las reglas con su porqué (gasto, decidir, pruebas, subir, diagnósticos, documentos). Se lee por secciones. |
| `TRASPASO.md` | puntero | 📎 | — | — | Los roles viejos, cerrados; el vivo es `docs/TRASPASO.md`. |
| `docs/TRASPASO.md` | estado | ✅ | — | 🔴 | **Traspaso vivo** de S y F, ≤ 20 líneas. |
| `docs/COLA_S.md`, `docs/COLA_F.md` | estado | ✅ | — | 🔴 | Tareas de las dos ejecutoras: quién, rama y APK. |
| `docs/PROMPT_EJECUTOR.md` | reglas | ✅ | — | 🔴 | Cómo trabaja una ejecutora, de la tarea a la APK. |
| `ESTADO.md` | puntero | 📎 | — | — | Dónde está cada cosa. |
| `docs/AREAS.md` | estado | ✅ | global 60 % (09-12) | 🔴 | **«Orden de trabajo»** (pendientes comprobados en el código el 22-12) y avance por área. |
| `nexo-private/TABLERO.md` | estado | ✅ | — | 🔴 | Lo que no es código y lo URGENTE de la semana (§1). |
| `docs/INDICE.md` | índice | ✅ | — | — | Este archivo. |

## 1. Caminos: conexión, cambio de camino y robustez (área 2 — 61 %)
**Hub del área: `docs/CAMINOS.md`** (principios, qué documento manda, estado por camino, cambio de camino, auditoría F0–F5).
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/CAMINOS.md` | estado + decisiones | ✅ | — | 🔴 | Documento vivo del área: empezar aquí. |
| `docs/parches/` | plan | ✅ | — | 🔴 | Parches y planes listos para la sesión de trabajo (los nombra la Cola del TRASPASO): lo ya aplicado pasa a `docs/historial/parches_hasta_11-12/`. |
| `docs/ESPERAS_CAMINOS.md` | plan | ✅ | en parte | 🟠 | Esperas de los caminos por hechos: W6 hecho, W5 y W13 no, las demás sin comprobar. |
| `docs/PRESENCIA_RELES.md` | diseño + plan | ✅ | aprobado 06-12; (a)+(c) hechos 06-12 noche, faltan b/d/e | 🔴 | Saludos/presencia, grupos y copias en relés: tráfico ∝ acciones. |
| `docs/DECISIONES_30-11.md` | decisiones del dueño | ✅ | — | 🔴 | §3 escaneo BT, §4 camino según dónde está el otro, §6 diagnósticos 29-11, §7 rangos bueno/intermedio/malo; manda sobre el plan BT y el contrato. |
| `docs/CALIDAD_CAMINOS.md` | estándar + registro | ✅ | Bluetooth 49 % · internet 58 % | 🔴 | Casillas M1–M12 por camino, nivel 0–5; huecos de Bluetooth. |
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
| `docs/PUENTE_LLAMADA.md` | diseño | ✅ | — | — | Puente de llamada 3–9 (voz y video): elección determinista con reserva, latido, histéresis, carga, autenticación por origen (13-12). |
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

## 6. Tienda y publicación (área 7 — 54 %)
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `nexo-private/TABLERO.md` §1 y `negocio/DOC1_LANZAMIENTO.md` | estado + plan | ✅ | — | 🔴 | Camino crítico de la tienda (probadores, AAB, Play Console, capturas). |
| `docs/TIENDA.md` | plan + registro | ✅ | paso: 0 % | 🟠 | Documento vivo (lo técnico del repo): §1 paso de la APK de GitHub a la de la tienda; §2 matriz de misiones (pruebas físicas del dueño). |

## 7. Producto y competencia
| Documento | Tipo | Vigente | % | Prior. | Qué tiene |
|---|---|---|---|---|---|
| `docs/PLAN_CAPACIDAD_27-11.md` | plan | ✅ | — | 🟢 | «Acortar la distancia» con las otras apps (aprobado 27-11). El código lo nombra. |
| `docs/FEEDS.md` | guía | ✅ | 0 % | 🟢 | Feeds (boceto del dueño 11-12); congelado hasta la Meta 1. |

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

## 10. Repositorio privado (`nexo-private`; se clona solo si la tarea lo necesita)
| Si buscas | Abre | Dónde |
|---|---|---|
| Lo urgente de la semana que no es código (tienda, probadores, fechas) | `nexo-private/TABLERO.md` | §1 URGENTE; §3 decisiones del dueño |
| Fechas de la tienda y la prueba cerrada | `nexo-private/negocio/DOC1_LANZAMIENTO.md` | tabla de fechas y O1 |
| Rumbo del producto, lanzamiento y metas de negocio | `nexo-private/negocio/PLAN_NEXBEAT.md` | partes 1–5 |
| Seguridad: qué falta y qué espera decisión | `nexo-private/AREAS_PRIVADAS.md` | §1 |
| Negocio y dinero: qué falta | `nexo-private/AREAS_PRIVADAS.md` | §6 |

| Documento | Estado | Para qué sirve / cuándo abrirlo |
|---|---|---|
| `TABLERO.md` | VIGENTE (estado) | Lo primero en cualquier sesión que no sea solo código: urgentes §1, áreas §2, decisiones §3. |
| `AREAS_PRIVADAS.md` | VIGENTE (estado) | Áreas 1 Seguridad y 6 Negocio, con pesos (entran en el global de AREAS). |
| `README.md` | VIGENTE | Qué hay en el privado. |
| `negocio/LECCIONES_LANZAMIENTOS.md` | VIGENTE | Lanzamientos de la competencia y sus primeros 60 s, con fuentes (05-12). |
| `negocio/LECCIONES_COMPETENCIA.md` | VIGENTE | Historias de la competencia (por qué subieron y cayeron), reglas y objetivos (05-12). |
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
| `negocio/IOS_PLAN.md` | VIGENTE ▶ (plan por etapas; manda en iPhone) | **Lo primero y lo único que se lee al empezar trabajo de iPhone** (dueño 09-12: en paralelo, no mueve la Cola). Lleva a `IOS_INVESTIGACION/EVALUACION.md` (Etapa 1), `IOS_DECISIONES.md` (Etapa 2) y lo que siga. |
| `negocio/IOS_PROPUESTA.md`, `IOS_INVESTIGACION/` | REFERENCIA | Base del plan del iPhone; `IOS_PROPUESTA` §8 recibirá la lista de paquetes en la Etapa 4. |
| `negocio/IDEAS.md`, `EMPRESAS_*`, `ESTUDIO_MINIJUEGOS.md`, `STREAM_PROPUESTA.md`, `IOS_MAC.md` | REFERENCIA ⏸ | Después de EDC (`IOS_MAC.md`: corregido 09-12, no hace falta Mac propia). |
| `negocio/PLAN.md`, `PLAN_DE_BATALLA.md`, `RUTA_LANZAMIENTO.md`, `LANZAMIENTO.md`, `SISTEMA_LANZAMIENTO_HIBRIDO_2026-11-30.md`, `MONETIZACION_Y_ENTRETENIMIENTO.md`, `DICIEMBRE.md`, `A_LA_PAR.md`, `COMPARATIVA.md`, `IDENTIDAD.md`, `DISENO_2026.md`, iconos viejos, `seguridad/AUDITORIA.md`, `FENIX_RECUPERACION.md`, `VERIFICACION_ANALISIS_03-11.md` | HISTÓRICO | Superados (casi todos por `PLAN_NEXBEAT.md`); se quedan en su sitio porque otros documentos los nombran. |
| `diagnosticos/diagnosticos.json`, `tiempos_conexion.json` | registro | Cada diagnóstico del dueño (datos de personas reales: no al público). |
