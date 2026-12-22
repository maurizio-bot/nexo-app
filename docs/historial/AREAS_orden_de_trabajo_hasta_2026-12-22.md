# «Orden de trabajo» de AREAS hasta el 22-12-2026 (HISTÓRICO; lo vigente: docs/AREAS.md y las colas)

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

