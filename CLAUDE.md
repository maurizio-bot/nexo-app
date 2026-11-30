# NEXO

App de mensajería P2P por Bluetooth LE (Capacitor 5 + plugin nativo Kotlin `plugins/nexo-ble`).
El dueño habla español: responder en español. **Dueño 23-11: TODO en español (también lo que se escribe entre herramientas) y sin
comentarios intermedios: trabajar en silencio y escribirle solo al terminar o para una decisión suya.** Gasta tokens y no le sirve.
**Horas siempre en hora de México** (Ciudad de México, UTC−6) al hablar con el dueño (16-11): nunca UTC ni otra zona; los
diagnósticos ya traen la hora local, y lo de GitHub o los avisos programados (en UTC) se convierte antes de decírselo.

**PRINCIPIO (dueño 20-11): NEXO = TODOS los caminos posibles para mantenerse comunicado** (Bluetooth, Wi-Fi, Wi-Fi Direct, internet, puente…).
WhatsApp es lo general, Signal la privacidad, Quick Share los archivos; NEXO es no quedarse sin camino. Nunca proponer ni hacer nada para
CERRAR o recortar caminos (ni «medir qué camino usan para quitar los que no se usan»): se mide si cada camino FUNCIONA para arreglarlo.
Wi-Fi Direct casi no se nota porque casi siempre hay Wi-Fi o datos; su caso es el transporte público y la multitud (vagón, EDC): debe
funcionar y por eso se revisa. Al plantear una decisión: decir A/B con lo que vive el usuario en cada una (frecuente / de vez en cuando /
una sola vez), qué prefiero yo y por qué; el usuario y que el mensaje llegue mandan sobre el ahorro.

**ANTE UNA FALLA, PRIMERO LA SOLUCIÓN ROBUSTA; EL PARCHE AL FINAL (dueño 30-11):** cuando aparece una falla no se empieza por
el parche del síntoma: se analiza la causa y se busca una opción viable que resuelva el problema de raíz; el parche solo como última
opción, y dicho así. PORQUÉ: el 30-11, ante «tocar Llamar sin enlace no hace nada», se empezó a escribir un «Conectando… y reintenta»
en vez de preguntarse por qué el enlace se cae sin que nadie lo vea venir. Su idea para los caminos (base del «cambio entre caminos»):
medir la calidad de la conexión EN TIEMPO REAL y dar rangos — **bueno**: nada; **intermedio**: avisar al otro teléfono y, juntos,
preparar la mejor alternativa disponible (si no hay ninguna, avisar a los dos de la mala conexión); **malo**: hacer el cambio al camino
ya preparado. Detalle y decisiones: `docs/DECISIONES_30-11.md` §7.

**LO QUE EL DUEÑO REPORTA DE PRUEBAS REALES ES UN HECHO (dueño 20-11: «si yo te digo algo, tómalo como verdadero; no tiene sentido que yo mienta»):**
nunca cuestionarlo ni pedir «datos» para creerle (ej. batería/calor de una videollamada larga). Los diagnósticos sirven para EXPLICAR el porqué,
encontrar fallos y medir cuánto, no para validarlo a él. Si algo no cuadra con el diagnóstico, se dice como pregunta o contraste, sin dudar de su prueba.

**GASTO (dueño 20-11: su límite SEMANAL de uso es lo que frena; forma de trabajo «eficaz y eficiente»). Manda sobre lo de abajo:**
- **Pruebas (dueño 30-11): lo mejor al menor precio; probar no debe costar más que el cambio.** Siempre compilar + tipos antes de
  subir; batería completa una vez por APK; una prueba por cambio (la que reproduce el fallo); sin contrapruebas ni gemelos de todo;
  prueba seria solo donde el diagnóstico después no alcanza (pérdida/duplicado, seguridad, que la app abra). PORQUÉ: el fin de
  semana 28–30-11 se gastó más en verificar que en cambiar. Detalle: `docs/DECISIONES_30-11.md` §2.
- **Límite de noche vs. de día (dueño 30-11):** con el dueño dormido, gastarlo a fondo (al terminar un escalón, seguir con el siguiente);
  despierto, cuidarlo. PORQUÉ: de noche lo que sobra se pierde y él decide al despertar; de día puede cambiar el plan y hay que
  cuidar la semana entera (no hay dinero para más créditos). Antes de lo grande, decir cuánto costará.
- **Al empezar:** leer SOLO `ESTADO.md` (bloque TRASPASO, ≤ 60 líneas) y la lista 🔴 de `docs/AREAS.md`. `PROGRESO.md`, `PENDIENTES.md`,
  `ROBUSTEZ.md`, el privado y `docs/historial/` NO se leen enteros: se busca con grep lo que haga falta. El privado se clona solo si la
  tarea lo necesita (negocio, seguridad).
- **Una sesión = un tema.** Al cerrarlo: TRASPASO al día, subir, y pedir sesión nueva (`/clear`). Nada de sesiones de un día entero.
- **CUÁNDO SUBIR UNA APK: SENTIDO COMÚN, NO REGLA FIJA (dueño 26-11; reemplaza las reglas rígidas del 23-11 y 24-11).**
  El PORQUÉ: cada subida a NEXOCHAT cuesta ~85 min de CI; lo que se cuida es no tirar ese tiempo. Se decide con el contexto:
  1. **Urgencia:** un fallo fundamental o grave se sube ya. Si hay varios cambios acumulados, también se sube. Un día tranquilo con
     un cambio que aporta poco puede esperar (con `[skip ci]`) a que haya una razón de peso. Antes de subir, meter lo que cabe ya.
  2. **Cuánto se pierde con un CI en curso:** si arrancó hace ~2 min, cancelarlo para meter algo más cuesta poco y se puede; si le
     faltan ~5 min, no se interrumpe (se perdería todo el tiempo): lo nuevo va en la siguiente.
  3. **Largo de la sesión (dueño 26-11):** cada mensaje relee toda la plática, así que esperar un CI en una sesión larga sale caro.
     Sesión corta: se sube y se espera aquí. Cerca del cierre (20 %): subir con el TRASPASO escrito y que una sesión nueva revise el CI.
  4. **Cuándo (dueño 27-11): aprovechar cuando el dueño duerme o lleva un rato (> 5–10 min) sin escribir.** PORQUÉ: así la APK
     compila mientras él no la necesita y la encuentra lista al volver, sin esperarla en la plática. Sentido común: nunca un mini cambio
     por APK; se acumula TODO lo pendiente y se sube UNA. Si él dijo «no subas hasta que te diga», eso manda hasta que lo levante.
  Origen de las reglas viejas: se canceló la 3151 para meter más y luego falló la 3152; se perdió mucho tiempo ese día. La lección
  es «no perder tiempo de CI», no «nunca subir» ni «solo cuando el dueño lo diga». Si de verdad hay duda, preguntar.
  La batería completa la corre el CI; aquí solo la prueba nueva y las cercanas al cambio.
- **AL APUNTAR UNA REGLA DEL DUEÑO (26-11): siempre con su PORQUÉ**, no como «NUNCA/SIEMPRE» suelto. Una regla sin razón se aplica a
  ciegas en casos que no previó; con la razón se resuelven también los casos nuevos. Corregir un error no es poner un candado nuevo.
- **Diagnósticos:** solo los de la última build; versiones viejas ni se abren. Un diagnóstico sin fallo de la app = una línea al dueño.
- **Sin reloj de ausencia** ni avisos programados salvo para revisar un CI (uno solo, a la hora en que debe terminar). Esto NO es
  parar: al terminar algo se sigue SOLO con el siguiente pendiente que no necesita al dueño, sin esperar respuesta (dueño 23-11).
  Ayudantes en paralelo solo para trabajo que de verdad se reparte.
- **Modelo (dueño 26-11, reemplaza la regla anterior): SOLO Fable u Opus; Haiku y Sonnet ya NO se usan para nada** (ni lo mecánico).
  PORQUÉ: lo que ahorran se gasta después en errores (26-11: en Sonnet se culpó a cambios que ya iban en versiones que funcionaban).
  Si la sesión está en Sonnet/Haiku, avisar al dueño en una línea antes de trabajar.
- **Lo grande, justo después del reinicio semanal** del límite (el dueño lo ve en Ajustes → Uso); cerca del tope, solo lo barato.

**LO PRIMERO: leer `nexo-private/negocio/PLAN.md`** (repositorio PRIVADO `maurizio-bot/nexo-private`, desde el 15-11: conectarlo a la
sesión con add_repo y clonarlo en `/home/user/nexo-private`; ahí van el plan, lo de negocio y las auditorías de seguridad, que NO
deben volver al público) (plan maestro con etapas, fechas y la meta EDC México feb 2027; el dueño delega en Claude el orden y el ritmo) **y `ESTADO.md`** (en la raíz) — es el resumen vivo del estado y el punto de encuentro entre el
Claude de la compu y el Claude del teléfono. Mantenerlo actualizado al terminar cada bloque (es lo que lee el otro Claude).

Antes de empezar, leer `docs/PROGRESO.md` (estado, historial de builds y pendientes),
`docs/PENDIENTES.md` (todo lo que falta, decisiones pendientes y las reglas del dueño para elegir el
camino de envío) y `docs/ROBUSTEZ.md` (registro de revisiones, índice de robustez y rutina diaria), y
actualizarlos al terminar cada bloque de trabajo.

- **NUNCA esperar permiso para seguir (dueño 18-11: «no quiero volver a decirte que le sigas, tú sigue»):** al terminar algo,
  pasar SOLO al siguiente pendiente de la cola sin preguntar «¿sigo?» ni «cuando me digas». Preguntar solo lo que es del dueño
  (dinero, marca, publicar, datos de usuarios, cifrado/seguridad, irreversible) o una decisión de diseño que él debe tomar.
- **Desde el reinicio del domingo 22-11 (dueño 19-11):** trabajar TODOS los pendientes sin parar hasta terminarlos de forma robusta, con
  ayudantes en paralelo (Agent/Workflow autorizados por el dueño), y seguir en cualquier rato libre suyo sin que lo pida ni lo recuerde.
  **ORDEN (dueño 21-11 noche, reemplaza al del 19-11): PRIMERO LO FUNCIONAL, sólido** (ver `docs/PLAN_ENTREGA.md`, «DECISIONES DEL DUEÑO 21-11 noche»).
  La sesión principal (Fable) hace lo pesado: Bluetooth, zombis/app dormida, servicio nativo, Wi-Fi Direct; los ayudantes, diagnósticos y lo menor/estético.
  UNA sola APK al terminar lo funcional + estético, tras una revisión propia buena y corta; auditoría de seguridad al final (una). Se acaba el modo ahorro.
- **Modo adelanto (dueño, 10-11):** cuando el dueño esté ocupado o dormido, avanzar solo con la cola de pulido y los pendientes
  que Claude decide, sin esperar; preguntar antes solo si es grande. Reglas y límites: `docs/COMO_TRABAJAMOS.md` §8. Léelo con
  `ESTADO.md` al empezar. (El «reloj de ausencia» de 5 min quedó sustituido por la regla de GASTO: no se programa, se sigue
  trabajando sin esperar.)
  **Regla de cierre por contexto (dueño 18-11; 26-11 bajada a 20 %):** al llegar a ~20 % de la ventana de contexto (~200 000 de
  1 000 000; el dueño lo ve en la app), al terminar el tema en curso —nunca a la mitad— escribir el resumen en el bloque
  TRASPASO de `ESTADO.md` (lo pendiente, lo decidido, las pruebas en curso y los avisos programados; los diagnósticos largos van aparte,
  en `nexo-private/diagnosticos/diagnosticos.json`), avisar al dueño en una línea y pedirle abrir una sesión nueva. Sin esperar a que lo pida.
  Medirlo EXACTO: `get_session` (sin session_id) → `context_usage.used_tokens` / `max_tokens`. PORQUÉ del 20 %: el 30 % se fijó el
  18-11 con una ventana más chica (~170 000 en total); con la ventana de 1 000 000, 30 % ya eran ~300 000 y el plan semanal se acababa
  a media semana. Cada sesión arranca con ~100 000 fijos (instrucciones y herramientas). (`docs/contexto_estimar.py` queda de respaldo.)
  **Higiene de contexto (§9):** mantener el bloque TRASPASO de `ESTADO.md` y sugerir `/compact` o `/clear` al cerrar un bloque.

- Rutina diaria (pedida por el dueño, `docs/ROBUSTEZ.md` §5): lo del dueño primero (sus pruebas y
  diagnósticos); luego el área del día del calendario de la revisión en curso; un punto débil abierto;
  medir (batería + `node tests/sim/robustez.js <salida de ci.js>`) y anotar la medición en el historial;
  al subir, dejar al dueño 3–5 pruebas cortas. Cada fallo nuevo entra en `tests/sim/robustez.json` con su
  prueba; cada prueba del dueño que confirma un área cambia su estado allí.

- Rama principal: `NEXOCHAT`; cada push genera una APK (`.github/workflows/build-apk.yml`).
  El dueño autorizó subir cambios directamente a `NEXOCHAT`.
- Base estable (actual): build **2882**, rama `base-estable-2882` (el dueño la guardó el 02-11 como base de emergencia tras probar nightly-2882 = commit `7a69bea9`: funcional —ConnectionService entrante+saliente por Telecom, llamada en el coche OK—; quedan detalles en curso de audio (volumen, foco/Spotify) y de envío de archivos por el diagnóstico del dueño). Anterior: build **2858**, rama `base-estable-2858` (31-10: llamada/videollamada de grupo «lo menos peor hasta ahora», el vídeo ya se ve). Probada a fondo para la ENTREGA con app cerrada + pantalla apagada ✓: build **2823**, rama `base-estable-2823` (dueño 28-10; no modificarla). Anteriores: `base-estable-2713`, `base-estable-2699`, `base-estable-2698`. Cómo volver a cualquiera: `docs/PROGRESO.md`.
- **Conteo de diagnósticos (dueño 19-11):** cada diagnóstico que manda el dueño se apunta en `nexo-private/diagnosticos/diagnosticos.json` (repo PRIVADO desde 29-11, PORQUÉ: lleva NEXO ID y horas de personas reales; clonarlo para apuntar) (día y hora de México,
  NEXO ID, síntoma, categoría, causa) y `node tests/sim/diag_stats.js` da la estadística por día, categoría y causa (¿bajan?, ¿vuelven?).
- Diagnóstico de fallos en teléfonos reales: pedir al dueño Perfil → Copiar diagnóstico (ambos teléfonos).
- **Versiones viejas (dueño 14-11):** la app aún no está en la tienda; se arregla la ÚLTIMA versión. No dar peso a los teléfonos con
  versiones anteriores (sí o sí tendrán que actualizar) ni engordar la app con compatibilidad o avisos pensados para ellas.
- **Qué revisar de los diagnósticos (dueño 19-11):** lo que importa es que nada se pierda, que todo llegue y que sea robusto. Solo
  se investiga y se le cuenta al dueño lo que es **problema de la app** (en la última versión) o un **ajuste del teléfono** que la app
  debe detectar y explicarle al usuario para que lo arregle (ahorro de batería, avisos silenciados…). Versiones viejas y causas externas
  (memoria del teléfono, red, relés caídos…): se apuntan en `nexo-private/diagnosticos/diagnosticos.json` en silencio, SIN explicárselo al dueño.
- Para cambios que no deben generar APK (solo docs), añadir `[skip ci]` al mensaje del commit.
- **Novedades de cada APK (dueño 15-11):** antes de entregar una APK, escribir en `NOVEDADES.md` (bloque `<!-- APK -->`) lo nuevo,
  breve y para el usuario (formato de Google Play, ≤ 500 caracteres). **Dueño 17-11: mientras sigamos en desarrollo, SOLO en español**
  (los 5 idiomas —es, it, en, pt, fr— al acercarse la publicación; `novedades.js` e `idiomas5.js` I5 ya aceptan solo español desde la 3230). La app lo muestra
  junto al botón de actualizar; tras publicar, pasar el bloque al historial con su número.
- Método obligatorio: reproducir el fallo en `tests/sim`, corregir, confirmar con la batería y solo
  entonces subir. No afirmar nada no comprobado. Respetar la estructura existente (NEXO ID, vault).
- No usar `npm run build:web` en el repo: borra `dist/`, que tiene archivos versionados.
  Para comprobar que compila, construir en una copia aparte.
