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
  **REVISIÓN PREVIA OBLIGATORIA antes de cada push que genere APK (dueño 01-12): `node tests/sim/prepush.js`** (`--list` dice qué
  correría y por qué). Elige las pruebas por REGLA FIJA según los archivos cambiados (revisiones baratas siempre; las que usan el
  archivo o sus funciones; todas las de pantalla si algo pinta; las de Bluetooth/internet si se tocó esa zona del envío). En rojo
  NO se sube. PORQUÉ: del 29-11 al 01-12 fallaron 9 de 13 CI (~85 min cada uno) porque lo «cercano» lo decidía el criterio del
  momento y se quedaba corto (3203: la burbuja de pistas tapaba toques en todas las pantallas; 3202: el tope de textos fijos).
  Probado contra esos fallos: los habría atrapado todos. Tarda ~10–40 min según el cambio, no los 90 de la batería completa.
  **EQUIPO ANTES DE PROBAR (dueño 03-12): `node tests/sim/preflight.js [--kotlin]`** antes de CUALQUIER prueba (ci.js y prepush.js ya
  la llaman solos; a mano, antes de correr una prueba suelta o Gradle). Arregla sola lo que puede (`npm ci` de tests/sim, el Chromium que
  pide el Playwright del simulador con su lanzador sin bloqueo de red local, dependencias de webpack) y, si algo falta, PARA antes de
  empezar. PORQUÉ: el 02-12/03-12 se perdieron horas en «rojas» que eran del contenedor (sin navegador, sin jsdom, relés locales
  bloqueados), no de la app. Una roja nueva que huele a equipo (0 s, «Executable doesn't exist», ERR_BLOCKED…) se arregla AQUÍ, no a mano.
- **ARREGLOS EN PAQUETES POR ZONA (dueño 04-12):** los arreglos de una misma zona (p. ej. Bluetooth sin app, Wi-Fi Direct) se juntan:
  un análisis, la prueba «roja antes» de cada uno, el código de todos, y AL FINAL una sola compilación + tipos + `prepush.js` + revisión.
  La base para la «roja antes» se deja lista con `node tests/sim/preflight.js --base` (compila origin/NEXOCHAT en `builds/base`, una vez
  por commit). PORQUÉ: repetir compilar/probar/revisar por cada arreglo chico se comía el límite. Límite: el dueño no quiere ganar tiempo a
  costa de errores de compilación (salen más caros): si un arreglo toca Kotlin, sus tipos se compilan antes de pasar al siguiente de otra zona.
  El CI de la APK corre en 4 partes en paralelo (`build-apk.yml`, `CI_SHARD n/4`; ~30 min en vez de ~55).
- **Límite de noche vs. de día (dueño 30-11):** con el dueño dormido, gastarlo a fondo (al terminar un escalón, seguir con el siguiente);
  despierto, cuidarlo. PORQUÉ: de noche lo que sobra se pierde y él decide al despertar; de día puede cambiar el plan y hay que
  cuidar la semana entera (no hay dinero para más créditos). Antes de lo grande, decir cuánto costará.
- **Al empezar:** leer SOLO `ESTADO.md` (bloque TRASPASO, ≤ 60 líneas) y la lista 🔴 de `docs/AREAS.md`. Para encontrar cualquier otra cosa:
  `docs/INDICE.md` (tabla «si buscas X → abre Y», público y privado; cada doc lleva arriba su línea «Estado del documento»). **Lo que no es código**
  (tienda, lanzamiento, marca, negocio, legal) y las URGENTES de la semana: `TABLERO.md` del privado (§1), una fila por área con estado
  0–5 y prioridad (dueño 03-12; PORQUÉ: sin vista única se perdía el camino crítico). Al cerrar un bloque, su fila y la §1 al día. `PROGRESO.md`, `PENDIENTES.md`,
  `ROBUSTEZ.md`, el privado y `docs/historial/` NO se leen enteros: se busca con grep lo que haga falta. El privado se clona solo si la
  tarea lo necesita (negocio, seguridad).
- **Una sesión = un tema.** Al cerrarlo: TRASPASO al día, subir, y pedir sesión nueva (`/clear`). Nada de sesiones de un día entero.
- **CUÁNDO SUBIR UNA APK: SENTIDO COMÚN, NO REGLA FIJA (dueño 26-11; reemplaza las reglas rígidas del 23-11 y 24-11).**
  El PORQUÉ: cada subida a NEXOCHAT cuesta CI (~85 min hasta el 04-12; ~30 min desde la 3216, en 4 partes); lo que se cuida es no tirar ese tiempo. Se decide con el contexto:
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
  La batería completa la corre el CI; aquí, la revisión previa (`tests/sim/prepush.js`, arriba en GASTO).
  **Dueño 04-12: la PRISA solo existe si los usuarios actuales notan una falla o un faltante** (se les da lo antes posible para que vean
  que se arregló). Sin eso, se sube a criterio de Claude; conviene subir mientras se trabaja en lo siguiente para descubrir fallos en
  teléfonos reales PRONTO. PORQUÉ: evitar retrabajo (el dueño no tiene margen para pagar errores apilados).
- **PATRONES DE LA PLÁTICA (dueño 04-12):** cuando el dueño explica el porqué de una decisión, sacar el patrón y guardarlo (memoria y,
  si es del proyecto, aquí) con su porqué, sin que lo pida. PORQUÉ: que cada sesión trabaje con más criterio propio y no repregunte.
- **RESPUESTAS (dueño 04-12):** contestar SOLO lo preguntado, en pocas líneas; detalle solo si lo pide. PORQUÉ: tokens y su tiempo.
  Lo que se ahorra son tokens y tiempo de Claude, no minutos de CI (gratis en repo público).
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

**`ESTADO.md`** (raíz) es el resumen vivo y el punto de encuentro entre el Claude de la compu y el del teléfono: su bloque
TRASPASO se mantiene al día al terminar cada bloque. Lo vivo por área: `docs/AREAS.md`. Historial de builds: `NOVEDADES.md` y
`docs/PROGRESO.md`; lo viejo en `docs/historial/` (buscar con grep, no leer entero). **Plan maestro, negocio, auditorías y
diagnósticos van en el repositorio PRIVADO `maurizio-bot/nexo-private`** (desde el 15-11; NO deben volver al público): conectarlo con
add_repo y clonarlo en `/home/user/nexo-private` solo si la tarea lo necesita (`negocio/PLAN.md`: etapas, fechas y la meta EDC México
feb 2027; el dueño delega en Claude el orden y el ritmo).

- **NUNCA esperar permiso para seguir (dueño 18-11: «no quiero volver a decirte que le sigas, tú sigue»):** al terminar algo,
  pasar SOLO al siguiente pendiente de la cola sin preguntar «¿sigo?» ni «cuando me digas». Preguntar solo lo que es del dueño
  (dinero, marca, publicar, datos de usuarios, cifrado/seguridad, irreversible) o una decisión de diseño que él debe tomar.
- **Orden (dueño 21-11 noche, sigue vigente): PRIMERO LO FUNCIONAL, sólido**, luego lo estético; auditoría de seguridad al final
  (una). Ayudantes en paralelo (Agent/Workflow, autorizados por el dueño) solo para trabajo que de verdad se reparte.
- **Modo adelanto (dueño 10-11):** con el dueño ocupado o dormido, avanzar solo con la cola sin esperar; preguntar antes solo lo
  grande. Límites: `docs/COMO_TRABAJAMOS.md` §8 y la regla de GASTO de arriba (noche vs. día).
  **Regla de cierre por contexto (dueño 18-11; 26-11 bajada a 20 %):** al llegar a ~20 % de la ventana de contexto (~200 000 de
  1 000 000; el dueño lo ve en la app), al terminar el tema en curso —nunca a la mitad— escribir el resumen en el bloque
  TRASPASO de `ESTADO.md` (lo pendiente, lo decidido, las pruebas en curso y los avisos programados; los diagnósticos largos van aparte,
  en `nexo-private/diagnosticos/diagnosticos.json`), avisar al dueño en una línea y pedirle abrir una sesión nueva. Sin esperar a que lo pida.
  Medirlo EXACTO: `get_session` (sin session_id) → `context_usage.used_tokens` / `max_tokens`. PORQUÉ del 20 %: el 30 % se fijó el
  18-11 con una ventana más chica (~170 000 en total); con la ventana de 1 000 000, 30 % ya eran ~300 000 y el plan semanal se acababa
  a media semana. Cada sesión arranca con ~100 000 fijos (instrucciones y herramientas). (`docs/contexto_estimar.py` queda de respaldo.)
  **Higiene de contexto (§9):** mantener el bloque TRASPASO de `ESTADO.md` y sugerir `/compact` o `/clear` al cerrar un bloque.

- Rutina (dueño, `docs/ROBUSTEZ.md` §5): lo del dueño primero (sus pruebas y diagnósticos); luego lo que toca de la cola
  (TRASPASO de `ESTADO.md` y 🔴 de `docs/AREAS.md`); al subir, dejar al dueño 3–5 pruebas cortas. Cada fallo nuevo entra en
  `tests/sim/robustez.json` con su prueba; la medición de robustez se saca de la salida del CI (`node tests/sim/robustez.js`).

- Rama principal: `NEXOCHAT`; cada push genera una APK (`.github/workflows/build-apk.yml`).
  El dueño autorizó subir cambios directamente a `NEXOCHAT`.
- Base estable (actual): build **2882**, rama `base-estable-2882` (dueño 02-11, nightly-2882 = `7a69bea9`). Para la ENTREGA con app
  cerrada + pantalla apagada: **2823** (`base-estable-2823`, no modificarla). Anteriores y cómo volver: `docs/PROGRESO.md`.
- **Conteo de diagnósticos (dueño 19-11):** cada diagnóstico que manda el dueño se apunta en `nexo-private/diagnosticos/diagnosticos.json` (repo PRIVADO desde 29-11, PORQUÉ: lleva NEXO ID y horas de personas reales; clonarlo para apuntar) (día y hora de México,
  NEXO ID, síntoma, categoría, causa) y `node tests/sim/diag_stats.js` da la estadística por día, categoría y causa (¿bajan?, ¿vuelven?).
- **Tiempos de conexión (dueño 03-12):** cada diagnóstico que llega se pasa también por `node tools/tiempos_conexion.cjs <texto>` (registro en
  `nexo-private/diagnosticos/tiempos_conexion.json`; `--resumen` da por camino la mediana y el peor). PORQUÉ: ver si cada camino tarda
  más o menos con las builds y cazar los lentos (03-12: Wi-Fi local 11,1 s en el S24 frente a 0,8 s en los demás).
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
- Método obligatorio: reproducir el fallo en `tests/sim`, corregir, confirmar con la prueba nueva y las cercanas (la batería
  completa la corre el CI) y solo entonces subir. No afirmar nada no comprobado. Respetar la estructura existente (NEXO ID, vault).
- No usar `npm run build:web` en el repo: borra `dist/`, que tiene archivos versionados.
  Para comprobar que compila, construir en una copia aparte.
