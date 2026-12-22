# Nexbeat — Estado por área (% recalculados 09-12-2026 con `tools/areas_calc.py`; «Orden de trabajo» y lista 🔴 al día 10-12)

> **Estado del documento (09-12):** VIGENTE · tipo: estado/avance + orden de trabajo · al día 16-12 (APK 3536: L6 en prueba («Llegó a N de M» en grupos, «No se entregó» + «Intentar ya», salto sin trabar, vídeo ilegible, adjunto dañado); APK 3533: lotes 1–3 de s15 en prueba (llaves de llamada/grupo, caminos estables, Fénix, Wi-Fi local, grupo por internet); APK 3518: D1 clave por internet «sin verificar» con aviso visible (los pendientes salen) + F5 e1–e2 · APK 3513: S12 el PIN nuevo de Fénix no puede ser trivial + F7 BLE en modo alto al instante con cola/llamada y equilibrado en reposo, con tope de 4 arranques de escaneo/30 s · APK 3508: S3 recuperación de cuenta con contactos de confianza activada para todos (guardián único bloqueado) + F6 la cola nativa reintenta con la app cerrada y la bandeja solo cede en internet puro · APK 3497: S4 cifrado en reposo con anti-rollback + F4 caminos del contacto en lista · APK 3490: S10 archivos grandes por Wi-Fi Direct/LAN/L2CAP llevan su sha y entregan los 24 MB; S6 diagnóstico, en prueba · APK 3486: S13 P-28, un mensaje por dos caminos a la vez se procesa una vez y no pierde su confirmación; APK 3483: llamadas con voz más fluida y «Sonando…»/«No le llega» al llamar; APK 3479: 14 E7a+E7b, reintentos de envío y de claves con espera más pareja; APK 3476: btcopias, con Bluetooth lento no se encola otra copia de un texto que aún sale y recuperar los mensajes que faltan ya no falla si la respuesta tarda o la app se reinició, en prueba · APK 3473: S11 «14A toques crudos», el token de despertar ya no sale crudo a contactos, solo el sello `s1.` (`_wakeSeal`, con reintento y tope de 20 s) en prueba · APK 3469: Fénix (recuperar cuenta) manda sus pedazos también por Wi-Fi/internet, cifrados y solo a contactos aceptados; APK 3464: archivos grandes eligen carril por clase (Wi-Fi/NET) con histéresis y sin cortar envíos a medias, relés reales separados de la gracia (A (a)+(5)+(b)(c)+v1); APK 3457: S5 Eb cifrado en reposo más fuerte (clave probada con KCV; r1 cerrada) en prueba · APK 3455: S8 buzón de solicitudes (sin firma válida ni clave guardada se descartan; E-7/P-12) · APK 3448: S9 primer contacto de cerca (llave por kx firmada y con ID que sale de ella; si no, «sin verificar») en prueba; APK 3438: 17 E1 (mide causa de cada cambio de camino, `_notaCamb`) en prueba; APK 3434: 14 E6a1+E6a2 (un decisor de caminos, `_caminoListo`) + chico 9 (diagnóstico «Agregar») + N5 ✅ — 14 CERRADA; APK 3431: 14 E6b ✅; APK 3428: S2 «no probó» al re-agregar + chico 8 + arreglo V6 ✅; APK 3414: 14 E4 L3 ✅, E4 cerrada; APK 3412: 14 E4 L2 ✅; APK 3406: S7 Fénix ✅; % de seguridad recalculado con el privado) · índice de todos los documentos: `docs/INDICE.md`

**Método:** cada área cuenta sus bloques de trabajo grandes sin repetir (se quitan los que dejó viejos una build posterior o la regla
«no se arreglan versiones viejas»); peso grande ×3, mediano ×2, pequeño ×1; «en prueba del dueño» cuenta 80 %; % = hecho / (hecho + falta).
Recalcular: `python3 tools/areas_calc.py docs/AREAS.md` (áreas 1 y 6 salen del privado).

Desde el 16-11 lo vigente se ordena aquí (seguridad y negocio: `nexo-private/AREAS_PRIVADAS.md`). `docs/PENDIENTES.md` queda como
historial. Al cerrar un bloque: mover la línea de «Falta» a «En prueba» o «Hecho» y recalcular la fila de la tabla. Cada pendiente
(«Falta» y «Espera») lleva **[sin dueño]** o **[dueño: qué decide]** antes de su peso.

> **11-12: el orden lo manda `docs/PLAN_TOP3.md`** (prioridad y tamaño para llegar al 3.er lugar; funciones nuevas congeladas hasta la Meta 1). Aquí sigue el detalle.

## Orden de trabajo (09-12; la sesión de trabajo lo toma al acabar la Cola de `TRASPASO.md` — `docs/REVISION.md` «Trabajo sin el dueño»)
Paquete = una zona, una idea, ≤ ~1 h, hasta la APK verde. **Costo** ≈ horas de trabajo de Claude (sin el CI). **[sin dueño]** se hace
solo; **[dueño: …]** se anota en «Esperando al dueño» del TRASPASO y se pasa al siguiente. Al cerrar uno: borrarlo de aquí y mover su
línea del área a «En prueba»/«Hecho».

**En prueba (APK 3566, 21-12):** tren4 + P5·S5 (A): tras el corte E1, la presencia y la respuesta de sincronía sin firma de un contacto se rechazan y se vuelven a pedir.
**En prueba (APK 3552, 20-12):** S#6 ✅ tu copia en Google ya no se abre con un solo contacto (Shamir, guardianes); avisos «Crea/Cambia tu PIN» esperan calma y van debajo de la llamada.
**En prueba (APK 3543, 20-12):** #91 ya no sale el aviso vacío «Puede haber mensajes nuevos» (solo con mensaje real).

**En prueba (APK 3278–3302, 10/11-12):** botón ↓ (3278), círculo en vez de «Conectando…» (3281), llegadas sin los 500 ms (3283), hora del último mensaje (3285), ráfaga al abrir (3288), «Sin clave» P6 (3290), relé mudo y puente que no reintenta cada 9 s (3294), «Agregar» con quien está a tu lado primero (3297), P7 chicos: carga por cualquier enlace Wi-Fi local, aviso cq repetido una sola vez, sin «hace NaN s» (3299); APK 3302 solo herramientas (permisos de sesión y gancho de silencio; sin cambio en la app). **✅ G (APK 3308, 12-12):** archivo grande por L2 → Wi-Fi (el .part se guarda 24 h para reanudar; aviso de seguridad pendiente del dueño). **✅ a2 (APK 3311, 12-12):** ruta «todos malos» en tres escalones (el primero sano; si no, el no MALO medido; todos MALO → el de siempre). **✅ a3 (APK 3313, 12-12):** «atrás» en la cámara del teléfono vuelve al chat (sin abrir la de Nexbeat ni pausar el Bluetooth). **✅ a4+e (APK 3315, 12-12):** pausa de cámara C5/C6 y vuelta a los 60 s (Q13d); e: sin ✓✓. **✅ b) (APK 3318, 12-12):** «Agregar» siembra las filas al abrir (relay.anon), el escaneo nunca se apaga y «Reintentar» redibuja; addlento ≤ 0,6 s. **✅ d) (APK 3320, 12-12):** deslizar en un chat trae al momento lo que le falte a cualquiera de los dos, aunque sean muchos (P1/P6). **✅ urgente borrado (APK 3323, 12-12):** borrarse los dos (aunque compartan grupo) y volver a verse en «Agregar»; un grupo ya no re-agrega a nadie. **✅ chatfijo + I1/I4 (APK 3325, 13-12):** el chat fijo manda foto, vídeo y voz; corte E1 18-12; sin nexo-auth (AAB `nexo-tienda-1.0.0-3325.aab` en artefactos). **✅ puente de 3 (APK 3327, 13-12):** en la llamada de 3, si B y C no se oyen, A les pasa la voz. **✅ «Salió» (APK 3329, 13-12):** en la llamada de 3, cuando alguien cuelga los otros lo ven aunque hablen por el puente. **✅ D1a (APK 3334, 13-12):** el diagnóstico automático ya no va por relés públicos y sale anonimizado (cola de 4) también en GitHub. **✅ D1b+D1c+MSG (APK 3337, 13-12):** diagnóstico más corto (solo lo necesario, sin repetir una falla que ya se arregla). **✅ puente v2 etapa 1 (APK 3339, 13-12):** en la llamada de grupo, el que no oye a alguien elige UN puente (mejor batería), reserva en < 1 s, «Sin ruta con X». **✅ puente v2 etapa 2 (APK 3341, 13-12):** marca por emisor: quien hace de puente no puede cambiar ni inventar la voz; «sin verificar» si no se puede comprobar. **✅ tren 2 (APK 3348, 13-12):** S1+S1b puente (llave por tramo, ventana débil cerrada al abrir el tramo), P6c «Sin clave» con espera creciente, vaivén BT (el 2.º enlace peor no corta al bueno), D2 batería en µAh. **✅ tren 3 (APK 3352, 13-12):** archivos grandes por relés (sin Tor no se trocean de 25 MB; piso del buzón; reanuda por Tor tras cortarse el Wi-Fi), diagnóstico con tiempos por etapa y anomalías (D1); siguiente: tren 4 (D1 cam/hora acaac03 + S3 solo-admin 5405037). **✅ tren 4 (APK 3354, 13-12):** S3 grupo solo-admin (gsWriteOk único) y D1 camino/hora en el diagnóstico. **✅ tren 5 (APK 3356, 13-12):** relé→BT (lo guardado en un relé sin ✓✓ se reenvía directo al aparecer por BT/Wi-Fi) y «A MEDIAS» (archivos que se reanudan o se cierran con motivo); «cobertura (8)» roja por btoffsilencio Z1 1,1 s = INESTABLE medido (Z1 0,9 s 4/4 con cobertura antes y después del tren 5). **✅ tren 6 (APK 3358, 14-12):** S5 cifrado en reposo Ea (fábrica única; lo guardado se lee siempre cifrado; «cobertura (2)/(7)» rojas: reconecta S17 y addlento, solo medición); **✅ tren 7 (APK 3363, 14-12):** cola cruzada (lo que iba a un enlace Bluetooth cortado o atascado sale al momento por la otra conexión del contacto; el puente reabre su sesión). **✅ tren 8 (APK 3370, 14-12):** S4 reapunte con prueba de pareja (un teléfono que se hace pasar por un contacto con su ID, anuncio o clave ya no se queda con sus mensajes: solo una prueba firmada lo enlaza). **✅ (APK 3377, 14-12, 15 E1):** los archivos que llegan por internet se guardan sin riesgo de quedar a medias (escribir → sincronizar → mover) y un trozo dañado ya no cuenta como recibido. **✅ (APK 3380, 14-12, 15 E2):** mensajes, archivos grandes y paso de cuenta se guardan completos (sincronizados) antes de darse por recibidos; un archivo grande cortado sigue desde lo que de verdad quedó guardado. **✅ (APK 3385, 14-12, 14 E2+E3):** con datos de pago o internet prestado se usan primero los caminos gratis y se sube a datos si el Bluetooth no confirma a tiempo; el respaldo por internet de lo que salió por un camino local es un paso del calendario (sobrevive a cerrar la app). **✅ 15 E3 (APK 3399, 14-12):** se borran los `.nxtmp` huérfanos (archivos a medio guardar) al arrancar; grande 15 cerrada (E1–E3). **✅ 14 E4a (APK 3403, 14-12):** un archivo atorado por Bluetooth sigue por Wi-Fi o internet desde donde iba. ✅ 14 E4 L1 (causa anotada de cada reintento, APK 3409). ✅ 14 E4 L2 (los 5 sitios restantes, APK 3412). ✅ 14 E4 L3 (APK 3414; 14 E4 cerrada). ✅ 14 E5a+E5b (APK 3418). ✅ 14 E5c (APK 3420; 14 E5 cerrada). Siguiente: 14 E6 (E6a1 A, E6b B). **En prueba (APK 3257–3266, 09/10-12):** (a)0 relés con el par caído (3257, JS + Kotlin); aviso «a tu relé X no llego» y
esperas de Jump (3264, JS; el nativo va con (b)9); fila de «Agregar» de raíz (addlento, 3264); lo pesado por internet a la mitad del
tope CONOCIDO del relé (3266, JS + Kotlin). **Antes (APK 3251, 09-12):** puente sin internet de raíz (CI 3250), juegos con pausa y partida
guardada, seguridad de la 3247 (nada sale sin cifrar, solicitudes selladas, topes de mensajes a medias, Fénix D/E, identidad), copia a
Google solo protegida, lista de chats (la foto abre las opciones, sin ⋮), reensamblado Bluetooth por enlace. Al salir verde → «En prueba».

**(a) Lo chico de la siguiente APK** (tras los documentos y H0–H3 de la Cola del TRASPASO)
0. ✅ Hecho en la APK 3257 (relés con el par de la etiqueta caído: sale por los relés del contacto fuera de la lista común; JS + Kotlin).
1. ✅ Hecho en la APK 3278 (10-12): el botón ↓ escucha `#messages-container`.
2. ✅ Hecho en la APK 3281 (10-12): círculo girando en lugar de «Conectando…».
3. ✅ Hecho en la APK 3283 (10-12): la sincronía espera a que se guarde lo recibido (`rxSavesPending`), sin los 500 ms.
4. 1.ª llamada por Bluetooth que no conecta en 12 s (apuntado en la rama de la APK única): ver si es la app o la prueba — ~1 h [sin dueño]

**(b) Esta semana** (hasta el reinicio semanal, domingo 13-12 1:59)
1. Esperas de los caminos por hechos (`docs/ESPERAS_CAMINOS.md`, dueño 09-12), 5 paquetes: BT #1–#4 · Wi-Fi #5–#7 · internet y puente ·
   Wi-Fi Direct/Jump/calidad · latido por lo medido — ~5 h [sin dueño]
2. Gemelo Kotlin del cambio de camino (🔴 1, app dormida), 3–4 paquetes — ~4 h [sin dueño] (plan de semana propuesto al dueño 09-12)
3. Huecos del estándar (Cola 5 del TRASPASO): una fuente de reglas, marcar estables y regla de revertir, H4 `traspaso.js`, candado a
   30 min — ~3 h [sin dueño]; memoria vieja: HECHO 10-12 (5 notas viejas borradas, dueño); emulador en el CI: NO por ahora, para mucho después (dueño 10-12)
4. Si sobra: F1 de la auditoría de caminos (🔴 1b) — ~2 h [sin dueño]
5. Juegos, pantalla de estadística (dueño 09-12): agregar el Tetris normal y el mejor puntaje del usuario y de sus contactos (dueño 10-12: SÍ, el récord viaja a los contactos en un mensaje oculto y cifrado); pasan
   de 3 a 4 botones: Tetris Versus = ladrillitos + «VS», Tetris normal = solo ladrillitos, Conecta 4 = círculo rojo y amarillo juntos (§5) — ~1 h [sin dueño]
6. ✅ Hecho en la APK 3285 (10-12): hora relativa del último mensaje en la lista de chats, 18 idiomas.
7. ✅ Hecho en la APK 3264 (JS); falta el nativo, que va junto con el 9 (TRASPASO: «(b)7 nativo → (b)9»).
8. ✅ Hecho en las APK 3288 (ráfaga al abrir) y 3290 (P6 «Sin clave»).
9. ✅ Hecho en la APK 3294 (11-12): el relé que no confirma baja de puntos y entra otro (aviso temprano por OK).
   ✅ Hecho en la APK 3294 (11-12): (b)9 relé mudo v2 + el puente ya no reintenta cada 9 s a un contacto dormido (diag. 3290).
   ✅ Hecho en la APK 3297 (11-12): «Agregar» ordena por señal (quien está a tu lado sale primero; addlento de raíz).

**(c) Después del reinicio semanal** (lo grande)
1. Coordinación entre dos: P2–P4 y tope de enlaces del nativo (🔴 1a) — ~6 h [sin dueño]
2. Caminos nuevos: textos y llamadas por Wi-Fi Aware, archivos grandes (§2) — ~4 h [sin dueño]; luego prueba real en sus teléfonos
3. Texto del mensaje en el aviso con la app cerrada (llave en el Keystore; aprobado) (§3) — ~3 h [sin dueño]
4. Multitud n.º 6: radio en multitud (Kotlin) (🔴 7) — ~3 h [sin dueño]; prueba de campo [dueño: con muchos teléfonos]
5. Llamadas: gasto de datos por relés, sin DTX, videollamada solo por Bluetooth (§4) — ~4 h [sin dueño]; eco [dueño: pruebas de a dos y diagnósticos]
6. Notas de vídeo (§3) — ~4 h [dueño: cómo se ve]
7. Poscuántico completo (aprobado por el dueño 09-12, «no ahora»; detalle en el privado §1): renovación de claves del ratchet con
   ML-KEM (~4 h, 2 paquetes) y capa poscuántica en llamadas/videollamadas sobre WebRTC (~3 h) [sin dueño]
8. Auditoría de seguridad final (🔴 9) — ~4 h [dueño: seguridad]
9. **Preparar Android para el iPhone (dueño 09-12: el iPhone se retomó en paralelo; Android va primero)** — P1: segundo anuncio con
   el UUID propio de 128 bits + servicio GATT nuevo junto al viejo (características ID y PSM), sin tocar lo de Android↔Android
   (`nexo-private/negocio/IOS_DECISIONES.md` A1–A4) — ~1,5 h [sin dueño]. Va ANTES de Google Play para que la versión de tienda ya
   anuncie el UUID y los iPhone futuros vean a los Android instalados. Lo demás del iPhone (A5, A7 y todo Swift) NO entra aquí: lista
   aparte en `IOS_PLAN.md` (privado)
10. Google Play (🔴 8): AAB instalado, Android 13+/15/16 [dueño: probar en sus teléfonos]; formularios, capturas, probadores [dueño: tienda]
11. **Requisitos nuevos de Google Play (correo del 10-12; se exigen desde el 15-02-2027):** (a) DEX: si el código pasa de 10 MB debe
   ir reducido/optimizado al menos un 25 % → medir el DEX del AAB y, si hace falta, encender R8 (hoy `minifyEnabled false` en
   `android/app/build.gradle`) con reglas para Capacitor y `nexo-ble`, y pasar la batería completa; (b) memoria: el uso (P90) por debajo
   del límite de Google → revisarlo en Android vitals cuando la app esté en la tienda y soltar imágenes y memoria con la app oculta — ~2 h [sin dueño]

## Resumen

| # | Área | % | Estado en una línea |
|---|---|---|---|
| 1 | Seguridad | **56 %** | Cifrado sólido y auditado; plan de ataque 07-12 y prueba destructiva 3247 arreglados (3248–3257); falta la segunda ronda de ataques en teléfonos, Fénix Entorno y la auditoría final. Detalle en el privado. |
| 2 | Conexión y robustez | **58 %** | Bluetooth, internet, Wi-Fi, Jump y puente funcionan; cambio de camino E1–E3 y mando a `elegir()` hechos, entrega con la app cerrada en prueba; falta el gemelo Kotlin, las esperas por hechos (09-12), la coordinación entre dos (P2–P4), los caminos nuevos (Wi-Fi Aware…), la auditoría de caminos y el modo multitud. Medición de internet: `CALIDAD_CAMINOS.md` §6. |
| 3 | Mensajes y chat | **77 %** | Todo lo básico hecho, editor de fotos, lista de quién ve mis estados, voz en Opus y adjuntos por su contenido real; visor, varias fotos, buscador, encuestas, temporales y bloquear en prueba; falta el texto en el aviso con la app cerrada, las notas de vídeo y el punto de encuentro. |
| 4 | Llamadas | **67 %** | Voz, vídeo, grupo, dos a la vez, pantalla compartida y auricular/altavoz automático (03-12) hechos; la llamada que cambia de camino (E4, 07-12) en prueba; falta el eco, el gasto de datos por relés y sin DTX. |
| 5 | Interfaz | **71 %** | 5 idiomas, estilo unificado, nombre Nexbeat y logo E2, sin ✕ (gestos); estados en su pantalla y modo sol en prueba; sin avisos de camino en la de tienda (04-12); bienvenida ≤ 40 s hecha (05-12, §1.9 l; falta probarla en teléfonos). |
| 6 | Negocio y dinero | **23 %** | Plan y estudios hechos, cobros fase 1; lo demás va con la tienda y EDC. Detalle en el privado. |
| 7 | Publicación | **54 %** | Cuenta, paquete, privacidad, ficha, página de invitación y diagnóstico escondido hechos; targetSdk 36 y versión de tienda en código (falta probar el AAB); faltan formularios, capturas, probadores y prueba cerrada (iPhone: en paralelo, lista aparte en el privado `negocio/IOS_PROPUESTA.md` — dueño 09-12). |
| | **Global** | **60 %** | Media ponderada por el peso de cada área (11-12: 170,4 / 286, con 4 pendientes nuevos de la auditoría externa 3294; sin iPhone: 60 %). |

## 🔴 Problemas grandes (al día 09-12; la lista del 19-11 con su detalle: `docs/historial/PENDIENTES_hasta_2026-12-01.md` y este archivo en git)
1. **Cambio de camino por calidad medida** (bueno / intermedio = preparar alternativa con el otro / malo = cambiar; `DECISIONES_30-11.md` §7)
   y **llamada que cambia de camino**: E1 (medir), E2 (aviso entre los dos) y lo principal de E3 (preparar en intermedio, cambiar en
   malo; 01-12) HECHOS; mando a `elegir()` HECHO 07-12 (C1: WD y puente son caminos; `wd.eligible` y `big_file.route` también, F5);
   E4 (llamada) HECHO 07-12 (`llamadacamino.js`, en la 3248); falta el gemelo Kotlin (app dormida). `CAMBIO_CAMINOS_PLAN.md`.
   09-12: esperas por hechos, no por tiempo (`ESPERAS_CAMINOS.md`, propuesta con 13 hechos ignorados; sin código).
1a. **Coordinación entre dos Nexbeat** (se dicen su estado y eligen juntos el camino; base del modo multitud): diseño y P1 a detalle
   hechos (`COORDINACION_CAMINOS.md`), P1 de la app hecho 03-12; escalones P1–P5. **Caminos nuevos** (Wi-Fi Aware, punto de acceso local,
   Bluetooth clásico): diseño 03-12 (`CONTRATO_CAMINOS_28-11.md` §B.2.10).
1b. **AUDITORÍA DE CAMINOS (dueño 01-12) EN CURSO 07-12:** F0 hecho, F5 casi, 4 fallos arreglados con `auditcaminos.js`; faltan F1–F4 y lo apuntado (`docs/CAMINOS.md` §6).
2. **App dormida o muerta por el sistema** (#87): Bluetooth entero en el nativo (fase 2, pasos 1–5, APK 3190) y «vuelve sola»
   (3189/3192): EN VIGILANCIA. 01-12: el vivo Y quedaba fuera de la red con «reconectar automáticamente» apagado (ajuste del teléfono).
3. **Internet prestado y Jump**: el puente elige relé por puntos (01-12); HECHO EN PARTE 03-12: si YO le presto internet por Bluetooth
   y ese Bluetooth está listo, su «internet» no cuenta como otro camino y va directo por Bluetooth (`net_link.js` `canReach` +
   `gw.servingBt`). 07-12: con él PRESTADO, `elegir()` deja internet al final (Jump por Bluetooth y los directos antes) y P3/`EstRegla.kt`
   no lo cuentan como internet que lo lleva; falta la prueba real.
4. **Wi-Fi Direct** (vagón, multitud): cuando se intenta funciona (≈22 MB/s); arreglados el Wi-Fi del otro apagado (3196), el montaje
   medido y el acuse en 8 s (3197). Falta la prueba del dueño en el caso real sin Wi-Fi ni datos.
5. **Llamadas**: eco al hablar desde el vivo en grupo de 3 (esperando pruebas del dueño de a dos y diagnósticos). La llamada ya cambia de
   camino sin cortarse por la calidad medida y regresa al Wi-Fi bueno (E4, 07-12, sin APK; falta probarlo al alejarse).
6. **Entrega con la app CERRADA y la pantalla APAGADA** y **enlaces repetidos**: EN VIGILANCIA (23-11 llegó en 1 s; reconector único
   en el nativo, 29-11).
7. **Modo multitud para EDC** (cientos de Nexbeat cerca): `EDC_LIMITES.md` cambios 1–5, 8, 9 y 10 HECHOS (3 y 9 el 07-12, sin APK:
   `pendidx.js`, `multitudjs.js`); 7 (lista por partes) HECHO 07-12 (`listapartes.js`); falta 6 (radio en multitud, Kotlin + campo).
8. **Google Play**: targetSdk 36, borde a borde, versión de tienda y AAB en código; cuenta, paquete, privacidad y Firebase hechos (03-12);
   falta probar el AAB instalado y en Android 15/16, formularios, capturas, 12 probadores y la prueba cerrada (estado al día: TABLERO del privado §1).
   **Antes de que los contactos actuales bajen la de la tienda:** APK de GitHub con el paso de todo a la de la tienda (mismo Nexbeat ID;
   dueño 02-12, cuando él diga): `docs/TIENDA.md` §1.
9. **Auditoría de seguridad final** (una, al privado) antes de la tienda.

## 🎯 Objetivos por lecciones de la competencia (05-12; reglas en `ESTANDAR.md` §1.9, historias en el privado `negocio/LECCIONES_COMPETENCIA.md`)
No cambian el plan del fin de semana (obligatorio). Lo que ya está en la lista 🔴 solo se marca con su lección.
- **Urgente (antes de la tienda):** (1) auditoría de seguridad final — ya 🔴 9 (Bridgefy, bitchat). (2) Revisar cada texto de la app y
  de la ficha: prometer solo lo garantizado («ver una vez» ya usa FLAG_SECURE, pero no impide una foto con otro teléfono: decirlo) (§1.9 b).
  (3) Esperas eternas — `ESPERAS_CAMINOS.md` (Orden de trabajo b1). (4) Batería y datos: saludos (376/h) y 87 % de bajadas repetidas en el S24 (Android marca la
  app y la desinstalan). (5) Bienvenida ≤ 40 s ✅ 05-12 (falta probarla en teléfonos) y agregar contacto tan simple como en WhatsApp (§1.9 a). (6) Bloquear y reportar: ver qué
  pide Google Play a una app de mensajes (contenido de usuarios, protección de menores) y que esté (§1.9 h). (7) Prueba cerrada ya.
- **Corto (≤ 1 mes tras la tienda):** (1) **Modo red lenta** (imo): apuntar el tipo de red móvil (2G/3G/4G/5G) en el diagnóstico;
  medir texto, voz, llamada y archivo en 2G/3G (el dueño fuerza la red en el teléfono); con red lenta, texto primero, menos saludos, voz
  y foto más comprimidas, archivos reanudables por trozos. (2) **Listos para la ola:** prueba de carga de relés y buzón (Signal 2021).
  (3) **Sin fallas en cadena:** azar en todos los reintentos (revisar `net_publish`/`net_relays`, BLE y Kotlin) y campo de versión en lo
  que se cuentan dos teléfonos (ya pedido por S2); en la tienda, publicación escalonada (Skype 2010). (4) Medir la app en un teléfono de
  gama baja (memoria, arranque, tamaño de la APK; el dueño ya decidió que la APK puede crecer por AVIF: se mide, no se discute).
- **Mediano (1–3 meses):** (1) Prueba lado a lado con Briar, bitchat y Bridgefy (mismas condiciones, mismos teléfonos: entrega,
  tiempos, batería, primer minuto) antes de decir «mejor que» (§1.9 i). (2) Uso diario (FireChat): lo que hace volver cada día.
  (3) Modo multitud a prueba de cascadas (Skype 2007) — ya 🔴 7. (4) Moderación de grupos grandes o abiertos si llegan.
- **Del estudio de lanzamientos y primeros 60 s (05-12, `ESTANDAR` §1.9 j–n):** urgente: (8) ✅ 05-12 la bienvenida sigue §1.9 l (identidad sin
  escribir, avisos con el 1.er contacto, batería y diagnóstico tras el 1.er chat, lista vacía con enlace/su ID/«Cerca de ti»/chat de prueba;
  `tests/sim/primeros.js`); queda: mensaje claro si dos teléfonos juntos no se ven y por qué; (9) verificar identidad del contacto visible y canal de reporte de fallos de seguridad (decisión del dueño: seguridad); (10) que
  una APK de prueba o filtrada no pueda saturar relés/buzón. Corto: prueba de carga ×100 (ya en «listos para la ola»); APK firmado
  como distribución alternativa. Lo de comunidad semilla, prensa y festival: negocio, en el privado.
- **Largo (3+ meses):** (1) iPhone: **retomado 09-12 en paralelo** (plan por etapas: `nexo-private/negocio/IOS_PLAN.md`; Etapas 1–2 técnicas hechas) (BBM; bitchat salió en iPhone primero). (2) Una función viral con sentido en México
  (WeChat y sus sobres rojos). (3) Buzón y relés sin punto único de falla (KakaoTalk 2022).

Pesos de cada área (hecho / total, 09-12, APK 3248; diagnósticos viejos de §2 → `docs/historial/AREAS_diagnosticos_viejos_hasta_2026-12-04.md`): 1 → 19,4/36 · 2 → 46,2/78 · 3 → 33,8/44 · 4 → 22,8/34 · 5 → 18,4/25 · 6 → 5/22 · 7 → 16,8/31.

## 1. Seguridad — 56 %
Detalle en el repositorio privado (`nexo-private/AREAS_PRIVADAS.md`).

## 2. Conexión y robustez — 58 %
**Hecho**
- Bluetooth LE estable: pings y pong nativo, enlaces repetidos, solo a quien está cerca (3084), Bluetooth apagado/encendido (2995, 3082). ×3
- Internet por relés públicos + Tor + relés de reserva en segundos (3114). ×3
- Wi-Fi local y cambio de camino al instante, también Wi-Fi ↔ datos móviles (3023, 3085). ×2
- Jump (saltos de teléfono en teléfono). ×2
- «Agregar»: todo Nexbeat cercano sale al instante y con su nombre (3012/3014). ×1
- Archivos grandes hasta 1 GB, de a uno, retoman donde iban, trozos en disco (2995–3007). ×3
- Puente a internet a través de un teléfono cercano, en cadena (partes 1–4, 3072; funcionó en el coche el 16-11 con el S23). ×2
- Entrega con la app cerrada y la pantalla encendida (prueba del dueño 14-11: llegan puntuales). ×2
- Archivo a una app dormida: despertar primero y sondear (3124, 3127). ×1
- Aviso al usuario si Nexbeat se quitó de recientes o con «Forzar detención» (deja de recibir; `phone_sleep.js`; visto 03-12). ×1
- Al ABRIR la app en frío (3108, S24 19-11: 4,4 MB repetidos de los relés): lo guardado con la app cerrada ya no sube el margen a 10 min (`net_relays._noteLag`, `margencongelado.js` M4; 03-12, APK 04-12). ×1
- Mensaje atorado durante una videollamada (S23→S24, 19-11: texto de 9 trozos ≥ 17 min, «Buzón no disponible: Abortado»): arreglado, prueba `tests/sim/textoatorado.js` (T1 llega entero ≤ 90 s, T2 ✓✓ ≤ 120 s, T3 sin «Abortado»). ×2

**En prueba del dueño**
- Camino preparado al abrir el chat: saludo por internet al abrir y repaso al empezar a escribir (3147, APK 3075). ×1
- Entrega sin coincidir: despertador FCM por pendientes, buzón de archivos, cita para > 5 MB (fases A–D, 2967–2972; §A.19/A.22/A.24). ×3
- Desatasco del cifrado en los dos lados y aviso si se repite (3067, 3069, 3126). ×2
- Wi-Fi Direct: cuando se intenta funciona (≈22 MB/s); arreglados el Wi-Fi del otro apagado (3196), el montaje medido y el acuse en 8 s (3197); falta la prueba del dueño sin Wi-Fi ni datos (vagón). ×2
- Entrega con la app CERRADA y la pantalla APAGADA: EN VIGILANCIA (23-11 llegó en 1 s; reconector único en el nativo, 29-11). ×3
- Un teléfono cercano con la app dormida o cerrada pasa mensajes y archivos, y la confirmación vuelve por el mismo camino (3127). ×3
- Emparejar con MTU 23 (espera del kx, solicitud al rehacer enlace; 8234e1a + 8b0820f, APK 3261). ×1
- Cambio de camino por calidad medida: E1 medir, E2 aviso entre los dos, E3 preparar en intermedio y cambiar en malo (01-12; `CAMBIO_CAMINOS_PLAN.md`). ×3
- Sincronía que repara al volver (arreglo en el tope), saludo una vez por enlace (M3b) y velocidad por contacto (M4b) (APK siguiente a la 3208). ×2
- Fallos de Bluetooth con causa (M9b: el otro duerme / MTU mínima / no avanza / sin alcance) en el diagnóstico; vagón de 40 que se cortan y vuelven medido (`vagon.js`) (03-12). ×1
- Aviso en Android 8–11 con la ubicación apagada (sin ella no se ve a nadie por Bluetooth) (03-12). ×1
- Ahorro con datos móviles (dueño 17-11 «Ok»): la app y la escucha sin la app oyen 2 relés y suben 2 copias; al volver al Wi-Fi o a la app se pide lo que quedó en los otros (3193, 3204, 3205; APK 3087 y 3090). ×2

**Falta**
- Bluetooth MTU 23 con el protocolo 2 obligatorio (decisión A 08-12, f1d82b3): los 3 acuses de `btcopias.js` pasaron de 6,4 s a 10,2–10,4 s
  (sobre más grande); tope de la prueba subido a 12 s con la causa medida (09-12). Arreglo de raíz: acuses más compactos con el 2. [sin dueño] ×1
- Wi-Fi local «Connection refused» (diag. c283 3248, 08-12 20:48; ya abierto el 09-11 «dirección vieja del vivo, ECONNREFUSED ×3»): hoy
  `LanHub.connect` solo avisa y `lan.js` reintenta la MISMA dirección guardada (`addr[nx]` no se borra) esperando 5 s antes del Bluetooth.
  Rechazada = nadie escucha (app cerrada o puerto/IP cambiados: ServerSocket(0)). Arreglo: evento nativo de fallo con causa; con rechazo,
  borrar `addr[nx]`, barrido (start(true)) y ceder el corte al momento. Prueba sim roja antes. [sin dueño] ×1
- Cambio de camino: gemelo Kotlin (app dormida); el mando a `elegir()` HECHO 07-12 (`CAMBIO_CAMINOS_PLAN.md`). [sin dueño] ×2
- Esperas de los caminos por hechos, el tiempo solo como red (dueño 09-12; `ESPERAS_CAMINOS.md`, 5 paquetes). [sin dueño] ×2
- Coordinación entre dos Nexbeat, escalones P1–P4 (se dicen su estado y eligen juntos; diseño hecho en `COORDINACION_CAMINOS.md`; 03-12: P1 y P2 de la app hechos —estado en el saludo, en el «cq» y al cambiar, con batería; visto en el diagnóstico—; falta el tope de enlaces del nativo y P3–P4). [sin dueño] ×3
- Internet prestado: preferir Jump BT → puente → Wi-Fi local cuando el otro solo tiene internet prestado (🔴 3; hecho en parte 03-12: con quien le presto internet por Bluetooth, va por ese Bluetooth, `net_link.canReach`/`gw.servingBt`; 07-12 el resto en `elegir()`, falta la prueba real). [dueño: prueba real con internet prestado] ×2
- Caminos nuevos: Wi-Fi Aware, punto de acceso local y Bluetooth clásico HECHOS para archivos medianos (07-12, `caminosnuevos.js`; sin probar en teléfono); falta textos/llamadas por Aware, archivos grandes y la prueba real (`CONTRATO_CAMINOS_28-11.md` §B.2.10). [sin dueño] ×3
- Auditoría de caminos F0–F5: cada conexión, reconexión y cambio, instantáneo y sin errores (`docs/CAMINOS.md` §6; estándar en `CALIDAD_CAMINOS.md`). [sin dueño] ×3
- Modo multitud (P5): cientos de Nexbeat cerca, primero los contactos (meta EDC; ESTADO 15-11). Estudio en `docs/EDC_LIMITES.md`; hecho el n.º 1 (3184, «Agregar» con freno: 500 Nexbeat CPU 95 % → 18 %); 07-12: hechos 1–5 y 7–10; falta 6, radio en multitud (Kotlin). [sin dueño; prueba de campo: dueño] ×3
- Comprobación de identidad en la Wi-Fi contestada por el nativo con la app dormida (PENDIENTES 14-11 noche). [dueño: seguridad (identidad)] ×2
- Batería de un día entero: latido del Wi-Fi cada 4 s, medir al final del día (PENDIENTES 15-11 tarde; robustez.json «caminos»). [dueño: medir un día entero en su teléfono] ×2
- Causa raíz del estado de cifrado que vuelve atrás (Nubia; PENDIENTES 13-11, 3067). [sin dueño] ×1
- Cuotas de espacio por contacto (Grok 4; PENDIENTES 15-11 tarde). [sin dueño] ×1
- Videollamada: tras cada cambio de red del otro, errores de decodificación y huecos sin imagen de hasta ~25 s (19-11 21:21). [sin dueño] ×1
- Al ACTUALIZAR la app, los contactos cercanos quedan con un enlace viejo ~1 min (MTU 23 y zombi): el proceso muere sin cortar nada (3251 no lo cubre). Vigilar; con menos actualizaciones pasará poco. [sin dueño] ×1

**En prueba (3254, Bluetooth en el servicio, fases 1–2 en APK 3190; EN VIGILANCIA)**
- Recibir por Bluetooth SIN la app (Nexbeat vuelta sola tras reinicio, actualización, cierre del sistema o toque FCM): anuncio + servidor GATT del servicio, buzón, ✓✓ y aviso (`SinAppCore`/`BleSinApp`). Fases 2–4 pendientes (ver ESTADO). ×3

**Por comprobar (de la 3109)**
- El S24 reabría cada ~60 s el enlace que Austin le cerraba por repetido (19-11, antes de la 3190): desde la fase 2 llama solo el de Nexbeat ID menor y de una en una (`LinkDial`, `vagon.js`); vigilar en los diagnósticos de la última versión.
- Servidor GATT al abrir la app: cortar antes los enlaces entrantes (3251, `gattreabre.js` en ci.js). Subida a NEXOCHAT como APK 3109; la batería la corre el CI y compila el Kotlin (sin SDK aquí). Pendiente: que el dueño pruebe con dos teléfonos (abrir la app con el Bluetooth recibiendo y mandar al momento). ×2

**Espera decisión del dueño**
- Internet rápido para archivos por conexión directa (WebRTC, paso 4; PENDIENTES 14-11 «caminos», PREPARADO). [dueño: aprobar el paso 4]
- Relés propios / servidor TURN: decidido esperar a que Nexbeat dé ingresos (16-11). [dueño: con ingresos]

## 3. Mensajes y chat — 77 %
**Hecho**
- Texto cifrado con ✓ / ✓✓ / leído; responder, reenviar, editar, eliminar, copiar. ×3
- Fotos, vídeos y archivos con miniaturas; guardar en la galería con respuesta (3130). ×2
- Notas de voz como archivo, a 1,5× y 2× (3015, 3132); en Opus a 24 kb/s, 4–5 veces más ligeras (APK 3218). ×2
- Grupos: texto y adjuntos (≤ 5 MB por internet, una sola subida), desatasco también en grupos (2971, 3071). ×3
- Estados v3, me gusta, stickers, reacciones, cobros en el chat. ×2
- Avisos limpios: uno por chat, sin fantasmas ni repetidos, tocar abre el chat (3076–3078). ×2
- Fotos más nítidas: 1600 px y 82 % por Wi-Fi, Wi-Fi Direct o internet; 1280 px por solo Bluetooth (antes 800 px y 65 %) (usuarios 17-11; 3170, va en la APK siguiente a la 3080). ×1
- Fotos con la cámara del propio teléfono (modo noche, su calidad): «Cámara» abre la del teléfono y vuelve a «Antes de enviar» con el ojo; la de Nexbeat queda para vídeo (dueño 17-11, opción A; 3171). ×1
- Sin avisos del chat abierto también por internet (dueño 17-11; 3172). ×1
- «Ver una vez» también para vídeos (3163) y foto del contacto como icono grande en el aviso (`MsgNotifier` setLargeIcon; visto 03-12). ×2
- Abrir el chat tocando el aviso manda el «leído» de lo que ya estaba (3158, prueba en ci.js; visto 03-12). ×1
- Editor de fotos antes de mandar: dibujar, texto, girar, recortar, deshacer (`photo_edit.js`, prueba `fotoeditar.js`; 03-12, APK 04-12). ×1
- Lista de quién ve mis estados («todos excepto» / «solo», `estados.js` statusAllowed/setStatusPrivacy, 3358). ×1
- Sincronía igual para todo: S2 archivos 1 a 1 y S3 chats de grupo con el mismo comparador que los textos (07-12, `ble_sync.js`/`group_sync.js`, prueba `sincro2.js`; en la 3248). ×2
- Adjuntos que se abren por su contenido real: una APK falsa no se instala, un HTML o ejecutable disfrazado no se abre como lo que dice ser (`OpenType.forContent`; APK 3219). ×1

**En prueba del dueño (rama, APK 3072)**
- Nota de voz: mantener y soltar envía; deslizar a la izquierda cancela (3143, 3145). ×1
- Deslizar sobre un mensaje para responder, con la cita en la barra (3143). ×1
- «Ocultar el texto en los avisos» por chat (3144). ×1
- Avisos de Mis estados (3141/3142). ×1
- Foto de perfil al día y sin copias (3028, 3129). ×1
- Visor de fotos: deslizar entre fotos y vídeos del chat, arriba/abajo para cerrar (3159). ×1
- Varias fotos eligiendo cuáles van de «ver una vez» (3160). ×1
- Buscador fijo arriba en Chats, deslizar para quitar un chat, «Archivar» (3196). ×1
- Encuestas y mensajes temporales 24 h / 7 d / 90 d (3167; `poll.js`, `chat_disappear.js`). ×2
- Bloquear contacto (3153). ×1

**Falta**
- Texto del mensaje en el aviso con la app cerrada (llave en el Keystore; aprobado; PENDIENTES 15-11 noche «anti-suplantación»). [sin dueño] ×2
- Punto de encuentro sin señal («¿dónde están?»), para EDC (plan, etapa 4). [dueño: cómo se ve] ×2
- Adjuntos de grupo por Bluetooth de más de ~1 MB (robustez.json «grupos»). [sin dueño] ×1
- Sincronía: adjuntos de grupo de más de 200 KB y «lo mío que perdí yo» en 1 a 1 (S2/S3 hechos 07-12, en la 3248). [sin dueño] ×1
- Notas de vídeo (función nueva; mediana). [dueño: cómo se ve] ×2

**Espera decisión del dueño**
- Vídeos de TikTok/Instagram/Facebook (dueño 16-11): propuesta (1) enlaces tocables con tarjeta del sitio, abre en su app; (2) Nexbeat en el menú «Compartir» de Android (nativo); volver con el gesto de atrás (deslizar desde abajo es «inicio» del sistema). Después: vista previa generada por quien manda. Ver dentro de Nexbeat: no por ahora (inicio de sesión, abrir la seguridad de la app). [dueño: elegir (1) o (2)] ×1

## 4. Llamadas — 67 %
**Hecho**
- Voz 1-a-1 por Bluetooth, Wi-Fi e internet directo (WebRTC). ×3
- Vídeo 1-a-1 por Wi-Fi e internet directo; por relés en imágenes pequeñas (3056). ×3
- Llamada del sistema (Telecom / ConnectionService): con la app cerrada, en el coche (base 2882). ×3
- Llamadas y videollamadas de grupo: malla, agregar, «No contestó», invitados a destiempo (2839–2857, 3100, 3106). ×3
- Foco de audio con otras apps (Spotify se pausa y vuelve; `PluginCalls` AudioFocusRequest) y pantalla apagada al acercar el oído (proximidad; visto 03-12). ×1
- Auricular/altavoz automático: en voz con altavoz, al oído pasa al auricular y al alejarlo vuelve (`proxAuto`, prueba `proximidad.js`; HECHO 03-12, desde la APK 3210). ×1

**En prueba del dueño**
- APK 3075: agregar a una videollamada sin cortar el vídeo (3152), llamada minimizada en una barra y de voz a vídeo sin colgar (3155), aguanta el cambio de Wi-Fi a datos (3156), «Pantalla de …» en la de grupo (3157). ×1
- Dos llamadas a la vez: espera, «Mensaje», pantalla dividida (3101–3104). ×2
- Llamada que cambia de camino sin cortarse por la calidad medida y regresa al Wi-Fi bueno (E4, 07-12, `llamadacamino.js`, en la 3248; falta probarlo al alejarse). ×2
- **Videollamada larga del dueño (19-11, S24↔S23, 3111; ~83 min en dos tramos con un corte de 14 s):** el dueño: «una de las mejores videollamadas que he tenido»;
  el S23 salió de casa, caminó con mala señal, fue a la tienda y volvió; video muy bueno (casi sin pixelado ni trabas), estable todo el rato, y los dos
  teléfonos ni se calentaron ni gastaron batería «como WhatsApp, otro mundo» (PERCEPCIÓN, no medido). Los registros confirman: 83 min, ~10 cambios de red del S23 (Wi-Fi ↔ datos móviles, ~97 MB en 12 min por datos),
  vídeo que se rehace tras cada cambio (hueco máx. ~25 s) y audio sin caídas. NO confirman la batería: el S23 bajó de 67 % a 61 % en ~12 min (ahorro de batería activo). Por medir:
  batería de ambos al empezar/terminar y una de WhatsApp igual de larga; si sale a favor, es material de lanzamiento («gasta menos que WhatsApp»).
  - 20-11 (dueño, prueba real): ha hecho mucho tiempo total de videollamada con el S23 y «me sigue sobrando batería, es alucinante». Es un HECHO; 3114 lo medirá solo para tener la cifra, no para validarlo.
  - 20-11 (dueño, referencia WhatsApp): videollamada de WhatsApp de ~1 h con capturas: 6:43→82 %, 6:45→81, 6:49→80, 6:53→79, 6:56→78, 6:59→77 (el contador de la llamada marcaba 49:04 a las 6:50 y 58:04 a las 6:59) = 5 puntos en 16 min ≈ 19 %/h (15–22 por el redondeo de la batería); el dueño lo estima a ojo en ~25 %/h en la hora. Teléfono: S24 Ultra (el del dueño). Base para comparar con Nexbeat (3116 calcula el %/h solo en cada llamada).
- Compartir pantalla, partes 1–3 (3054–3056). ×2
- Tono «tuuu» del teléfono al llamar (3134, APK 3071). ×1
- Llamada y videollamada con el mismo estilo, también la de grupo (3141, rama). ×1
- Contestar con manos libres Bluetooth en Xiaomi: aviso hecho, falta el diagnóstico de Jhonnatan (3134). ×2

**Falta**
- Eco: la voz propia vuelve, sobre todo en grupo (PENDIENTES #128 punto 7). [dueño: pruebas de a dos y diagnósticos] ×2
- Gasto de datos por relés: escucha nativa doble durante la llamada y cada parte por 3 relés (PENDIENTES 15-11 08:41). [sin dueño] ×2
- Segunda llamada por la llamada del sistema con la app cerrada, «Mensaje» desde la pantalla de bloqueo, una cámara para dos (PENDIENTES 15-11). [sin dueño] ×2
- Compartir pantalla en llamada de voz y en grupo por Bluetooth (PENDIENTES 13-11). [sin dueño] ×1
- Empezar una videollamada solo con Bluetooth (hoy solo voz; PENDIENTES 13-11 07:28). [sin dueño] ×1
- Voz también en los silencios: sin DTX (robustez.json «llamadas»). [sin dueño] ×1

**Espera decisión del dueño**
- «Rechazar» con la app cerrada firmado por el nativo, para que el que llama se entere al momento (§4.7). [dueño: seguridad (firma)]
- Llamadas por internet que caen a relés con datos móviles: sin servidor TURN propio no hay arreglo completo (espera ingresos). [dueño: con ingresos]

## 5. Interfaz — 71 %
**Hecho**
- 5 idiomas (español, italiano, inglés, portugués de Brasil, francés), también en los avisos del teléfono (3121–3123). ×3
- Estilo unificado con la pantalla de Contactos en toda la app (3140, APK 3071). ×2
- Salón de juegos (Conecta 4, tres en raya, Tetris…). ×2
- Textos auditados, todo en «tú», chat aligerado con miniaturas (2979–2990, 2987). ×1
- Nombre «Nexbeat» y logo «E2» (29-11; detalle en el privado). ×1
- Asistente de batería al instalar: pantalla que explica y abre el ajuste, y guía al «inicio automático» del fabricante (`battery_prompt.js`, 2811; visto 03-12). ×1
- Sin ✕ ni «atrás» visibles: se sale con el gesto de atrás (chat, Perfil, Ajustes y Agregar 2875; hojas, barras, editor, reenviar, compartir, destacados, crear grupo, juego, concierto 03-12; cámara 04-12; `nexo_theme.css`). ×1
- Sin avisos de camino en la versión de tienda: el símbolo del camino se ve ~1 s al entrar al chat y se apaga (tocarlo lo explica); la llamada no dice «por Bluetooth/Wi-Fi/internet» (dueño 16-11 y 26-11; `VIA_FADE_MS`, `updater_tienda.js`; 04-12, va en la APK siguiente a la 3219). ×1

**En prueba del dueño**
- Nexbeat Touch: tick, onda y pulso al tocar, ajuste de vibración (2968; §A.21). ×2
- Ajustes en 7 secciones (3142, rama). ×1
- Textos largos de portugués y francés en los botones (plan, etapa 1). ×1
- Estados en su propia pantalla, deslizando ← desde Contactos (3169). ×1
- Modo sol: fondo y textos legibles a pleno sol (APK siguiente a la 3208). ×1
- Bienvenida ≤ 40 s según §1.9 l (identidad sin escribir, avisos con el 1.er contacto, lista vacía con enlace/ID/«Cerca de ti»; `primeros.js`; 05-12): falta probarla en teléfonos. ×2

**Falta**
- Nexbeat Touch parte 2: áreas de toque en hojas, cámara y juegos; diagnóstico del motor de vibración. [sin dueño] ×1
- Juegos: en la estadística falta el Tetris normal y el mejor puntaje del usuario y de sus contactos; 4 botones con símbolo (Tetris Versus: ladrillitos + «VS»; Tetris: ladrillitos; Conecta 4: círculo rojo y amarillo) (dueño 09-12). [sin dueño] ×1
- Tamaño de letra del sistema (auditoría externa 3294, I5; DUEÑO 11-12 «sí»): hoy la app lo ignora (sin `textZoom`) y bloquea el
  zoom (`index.html:5`). `textZoom` del WebView = escala de letra de Android × 100, tope 130 %; el pellizco sigue bloqueado. Prueba:
  capturas a 100/115/130 % en Contactos, chat, Agregar y Ajustes sin cortes ni desbordes. [sin dueño] ×1

**Espera decisión del dueño**
- Sonidos propios (COLA_DE_PULIDO C). [dueño: marca]

## 6. Negocio y dinero — 23 %
Detalle en el repositorio privado (`nexo-private/AREAS_PRIVADAS.md`).

## 7. Publicación — 54 % (60 % sin iPhone)
**Hecho**
- Actualizador automático para probadores, con las novedades de cada versión (2986, 3105, 3107, 3110). ×2
- NOVEDADES en 5 idiomas y flujo de lanzamiento. ×1
- Diagnóstico automático, resumen diario y canal directo a Claude (2974, 2989, 2993). ×2
- Licencia «Todos los derechos reservados» y documentos privados en su repositorio (15-11). ×1
- Cuenta de desarrollador de Google Play y paquete `com.nexbeat.app` (nombre de tienda Nexbeat). ×2
- Política de privacidad y borrado de datos publicados; textos de la ficha e icono (TABLERO del privado). ×2
- Diagnóstico escondido en la versión de Play, vivo por detrás (dueño 16-11): sin «Copiar diagnóstico» en la de tienda; el envío automático sigue (`updater_tienda.js`; 03-12, APK 04-12). ×1
- Página web del enlace de invitación en GitHub Pages (`web/i.html`, rama `gh-pages`; `invite.js` apunta a `maurizio-bot.github.io/nexo-app/i`). ×1

**En prueba del dueño**
- Enlace de invitación desde «Agregar» (WhatsApp, TikTok, «Más»; 3129, 3181). ×2
- targetSdk 36 y borde a borde (23-11); falta probar en Android 15/16. ×2
- Versión de tienda sin actualizador propio (código 01-12, Firebase 03-12; AAB desde la 3261): falta probar el AAB instalado. ×2

**Falta**
- Permisos delicados justificados y quitar los que sobren (03-12: en la versión de tienda ya fuera instalar APK, batería directa, servicio de ubicación y Nearby Connections; 04-12: QUITADOS `READ_MEDIA_IMAGES/VIDEO` del manifiesto (no los usaba nada); FALTA probar en Android 13+ que fotos, vídeos y galería siguen funcionando). [dueño: probar en Android 13+] ×2
- Términos de uso (BORRADOR 04-12 en `nexo-private/negocio/PLAY_FICHA/TERMINOS_DE_USO.md`, espera al dueño; falta publicarlo en `web/terminos.html`) y formularios de Play (seguridad de datos con el diagnóstico, edad, revisor). [dueño: aprobar términos y formularios] ×2
- Prueba cerrada de 14 días con al menos 12 personas, desde mediados de diciembre. [dueño: los 12 probadores] ×2
- Ficha de la tienda: capturas y vídeo (los textos e icono, hechos). [dueño: cómo se ve] ×1
- Firma de publicación con la llave del dueño (secretos de la llave de subida). [dueño: la llave] ×1
- Invitar con un motivo fuerte: propuestas (dueño 16-11). [dueño: elegir propuesta] ×1
- Paso a producción. [dueño: publicar] ×1
- iPhone: espera a que Nexbeat dé ingresos (dueño 16-11). [dueño: con ingresos] ×3

**Espera decisión del dueño**
- Dominio propio para la página de invitación (hoy en su GitHub, gratis; ver «Hecho»): solo si se compra `nexbeat.app/.com`. [dueño: dinero]
- ¿Se acepta sola una invitación que trae un código válido mío? (PENDIENTES 15-11 noche). [dueño: seguridad]

