# Estándar de trabajo de Nexbeat (único; creado 04-12-2026)

> **Estado del documento:** VIGENTE · tipo: reglas · índice: `docs/INDICE.md`. Junta en un solo lugar lo que antes estaba repartido en
> `CLAUDE.md`, `docs/historial/COMO_TRABAJAMOS.md`, `docs/DECISIONES_30-11.md` §2, `docs/ROBUSTEZ.md` §5 y las notas de memoria de Claude.

## 0. Cómo usar este documento
- `CLAUDE.md` tiene solo lo indispensable de cada sesión; **aquí está el detalle de cada regla con su PORQUÉ**. Se lee por secciones
  (grep o la sección que toque), no entero cada vez.
- Cada regla lleva su porqué (dueño 26-11: «una regla sin razón se aplica a ciegas en casos que no previó; con la razón se resuelven
  también los casos nuevos»). Corregir un error no es poner un candado nuevo.
- Si dos reglas chocan, **gana la más reciente** y se anota aquí (marca «⚖»). Una regla nueva del dueño se agrega en su sección, con fecha
  y porqué, y si es de una sola sesión, también en memoria.

## 1. Principios del producto
1. **Todos los caminos (dueño 20-11).** Nexbeat = todos los caminos posibles para mantenerse comunicado (Bluetooth, Wi-Fi, Wi-Fi Direct,
   internet, puente…). WhatsApp es lo general, Signal la privacidad, Quick Share los archivos; Nexbeat es no quedarse sin camino.
   Nunca proponer ni hacer nada para CERRAR o recortar caminos (ni «medir qué camino usan para quitar los que no se usan»): se mide si
   cada camino FUNCIONA, para arreglarlo. Wi-Fi Direct casi no se nota porque casi siempre hay Wi-Fi o datos; su caso es el transporte
   público y la multitud (vagón, EDC): debe funcionar y por eso se revisa.
2. **Caminos nuevos sin esperar la demanda (dueño 03-12, Wi-Fi Aware):** se ponen las bases ya (detección en el diagnóstico, diseño,
   esqueleto nativo); medir el soporte sirve para saber a quién le funciona, no como condición para empezar. PORQUÉ: el soporte en los
   teléfonos solo crece; esperar deja a Nexbeat atrás. Lo grande entra por orden y por límite semanal (§3).
3. **Cambiar de camino solo con causa medida (dueño 27-11)** —sin ✓✓ en el tiempo esperado para ESE camino, enlace caído, contacto fuera
   de alcance— y con un orden según dónde está el otro (cerca: lo local; lejos: las variantes de internet). Tampoco autolimitarse (p. ej.
   escuchar solo 2 relés con datos móviles). PORQUÉ: cambiar sin causa gasta y no mejora la entrega; autolimitarse deja mensajes sin
   llegar. Manda que el mensaje llegue por el camino de mejor rendimiento disponible. Detalle técnico: `docs/CAMINOS.md`.
4. **La malla es abierta (dueño 02-12):** Jump, puente, internet prestado y las banderas del anuncio están disponibles para cualquier
   Nexbeat cercano, no solo contactos (sin datos que identifiquen). No se le pregunta al dueño si limitarlo. PORQUÉ: «si nosotros mismos
   creamos barreras para que se cree esa malla, ¿cómo la vamos a armar?».
5. **Lo que el dueño reporta de pruebas reales es un hecho (20-11):** nunca cuestionarlo ni pedir «datos» para creerle. Los diagnósticos
   sirven para EXPLICAR el porqué, encontrar fallos y medir cuánto, no para validarlo a él. Si algo no cuadra con el diagnóstico, se dice
   como pregunta o contraste. PORQUÉ: «si yo te digo algo, tómalo como verdadero; no tiene sentido que yo mienta».
6. **Ante una falla, primero la solución robusta; el parche al final (30-11):** se analiza la causa y se busca la opción que lo resuelva de
   raíz; el parche solo como último recurso, y dicho así. PORQUÉ: el 30-11, ante «tocar Llamar sin enlace no hace nada», se empezó un
   «Conectando… y reintenta» en vez de preguntar por qué el enlace se cae sin que nadie lo vea venir. De ahí salió el cambio de camino
   por rangos bueno / intermedio / malo (`docs/DECISIONES_30-11.md` §7, `docs/CAMINOS.md`).
7. **Funcional y sólido primero, luego lo estético; auditoría de seguridad al final, una (21-11; ESTADO.md):** el error que aparece se
   resuelve en el momento, sin cabos sueltos; no se pregunta «¿qué priorizo?» cuando algo está roto. Monetización y entretenimiento,
   después. **Regla de alcance (P4, 10-11):** mientras la robustez no esté firme, cada función nueva grande se discute antes con una
   frase: ¿para quién es y qué problema resuelve? Lo que no la tenga, espera. PORQUÉ: abarcar demasiado dejaba la entrega a medias.
8. **El usuario y que el mensaje llegue mandan sobre el ahorro** (20-11). Versiones viejas: la app aún no está en la tienda; se arregla
   la ÚLTIMA versión, sin compatibilidad ni avisos para las viejas (14-11). PORQUÉ: sí o sí tendrán que actualizar; no engordar la app.
9. **Lecciones de la competencia (dueño 05-12; historias en `nexo-private/negocio/LECCIONES_COMPETENCIA.md`).** Al diseñar, revisar o
   subir algo se comprueba contra estas reglas; los objetivos de código que salen de ellas están en `docs/AREAS.md`.
   a. **Simple como WhatsApp** al agregar contacto y en el primer minuto. PORQUÉ: WhatsApp ganó por cero fricción; Briar, sólida pero
      difícil, se quedó en el nicho.
   b. **Prometer solo lo que se garantiza** (privacidad, «ver una vez», temporales, «sin internet»); cada texto de la app y de la ficha
      se revisa con eso. PORQUÉ: Snapchat (FTC 2014), LINE (2021) y Telegram pagaron promesas que no cumplían; Bridgefy y bitchat
      quedaron como «inseguras» por fallas halladas después de la fama.
   c. **Útil todos los días**, no solo en la emergencia. PORQUÉ: FireChat explotó en protestas y murió porque nadie la abría después.
   d. **Listos para la ola:** relés, buzón y versión publicada aguantan una llegada masiva (cae WhatsApp o internet). PORQUÉ: Telegram
      ganó millones en cada caída de WhatsApp; Signal se cayó con su ola de 2021.
   e. **Ninguna falla en cadena:** todo reintento lleva azar y tope; una versión mala no puede tumbar la red; versiones distintas se
      toleran (campo de versión en lo que se cuentan dos teléfonos). PORQUÉ: la red P2P de Skype colapsó en todo el mundo en 2007 y 2010.
   f. **Funciona en lo peor:** gama baja, 2G/3G, señal mala, poca batería; se mide, no se supone. PORQUÉ: imo ganó donde la cobertura es
      mala porque su llamada no se caía; Snapchat perdió mercados Android por una app mala en gama baja.
   g. **Constancia:** un nombre, sin rediseños que nadie pidió. PORQUÉ: Google cambió de chat cinco veces y nadie confió; Snapchat 2018.
   h. **Seguridad y menores desde el diseño** (bloquear y reportar, auditoría antes de publicar). PORQUÉ: Kik casi cierra por abuso
      infantil; Telegram por moderación.
   i. **Pies en la tierra:** «mejor que Briar/bitchat/Bridgefy» solo con prueba medida lado a lado; antes es hipótesis. PORQUÉ (dueño
      05-12): no autosabotearnos ni creernos mejores antes de tiempo.
   Del estudio de lanzamientos (`nexo-private/negocio/LECCIONES_LANZAMIENTOS.md`, con fuentes, 05-12):
   j. **Listos para el pico:** el empujón llega de fuera (caída de WhatsApp, sismo, apagón, protesta) y de golpe; alta sin SMS ni servidor
      central y relés/buzón probados para un pico ×100; una APK de prueba nunca puede saturar lo de producción. PORQUÉ: Signal (SMS
      atascados y caída, 2021), Telegram (2014) y BBM (APK filtrado, lanzamiento pausado un mes) se cayeron en su mejor momento.
   k. **Seguridad verificable antes de anunciarla:** auditoría → beta → 1.0 (orden de Briar); verificar la identidad del contacto (huella/QR);
      canal de reporte de fallos con respuesta en días; nada de concursos «rómpelo». PORQUÉ: Bridgefy, FireChat y bitchat despegaron con
      crisis y la reputación se les cayó cuando los investigadores llegaron con el pico; Snapchat ignoró un aviso durante meses.
   l. **Bienvenida ≤ 40 s:** identidad automática sin escribir nada; una pantalla de valor antes de pedir; permisos en contexto (al inicio
      solo «Dispositivos cercanos»; notificaciones al primer contacto o mensaje; batería después del primer chat; cámara al escanear); si
      niega, aviso suave, nunca muro; sin internet obligatorio en el primer arranque; pantalla vacía con acción (invitar por enlace/QR,
      «Cerca de ti» en positivo, chat de prueba). PORQUÉ: bitchat llega al primer mensaje en 10–20 s; Bridgefy se atasca pidiendo internet
      y número; el PIN de Signal y la contraseña de Briar son lo más criticado; «0 usuarios cerca» deja la app vacía.
   m. **La agenda no sale del teléfono sin permiso claro.** PORQUÉ: Viber fue criticada por copiarla entera a sus servidores.
   n. **No depender de una sola tienda:** APK firmado listo fuera de Play. PORQUÉ: RIM sacó a Kik de su tienda y la demandó.

## 2. Sesión y contexto
1. **Una sesión = un tema.** Al cerrarlo: TRASPASO al día, subir, y pedir sesión nueva (`/clear`). Nada de sesiones de un día entero.
   PORQUÉ: cada mensaje relee toda la plática; una sesión larga encarece cada respuesta.
2. **Cierre al 20 % (18-11; bajado a 20 % el 26-11):** al llegar a ~20 % de la ventana (~200 000 de 1 000 000), al terminar el tema en
   curso —nunca a la mitad— reescribir `TRASPASO.md` (punto 4; diagnósticos largos en `nexo-private/diagnosticos/diagnosticos.json`),
   soltar el candado y crear la sesión siguiente (`docs/REVISION.md` «Trabajo sin el dueño» 3); avisar al dueño en una línea.
   **Medirlo exacto:** `get_session` (sin session_id) → `context_usage.used_tokens / max_tokens` (respaldo: `docs/contexto_estimar.py`).
   Cada sesión arranca con ~100 000 fijos. PORQUÉ del 20 %: el 30 % se fijó con una ventana de ~170 000; con 1 000 000 eran ~300 000 y el
   plan semanal se acababa a media semana. ⚖ Reemplaza la medida por bytes del transcript de COMO_TRABAJAMOS §9 (10-11).
3. **Higiene de contexto (10-11):** Claude no puede compactar ni reiniciar solo; lo hace el dueño con `/compact` o `/clear`. Claude
   mantiene el TRASPASO al día y, al cerrar un bloque con todo guardado y subido, lo dice en una línea («buen momento para /clear, todo
   está guardado»). Lo que importa (decisiones, reglas, estilo) se escribe en el repo antes de limpiar. PORQUÉ: al limpiar se pierde el tono.
4. ⚖ **(09-12) El traspaso vive en `TRASPASO.md` (raíz, ≤ 40 líneas, se reescribe entero al cerrar, solo en NEXOCHAT con `[skip ci]`);
   reglas en CLAUDE.md «Al empezar».** PORQUÉ: el bloque de ESTADO.md creció a ~170 líneas, chocaba entre ramas y se repetía en memoria y
   mensajes; cada sesión nueva gastaba decenas de miles de tokens en ponerse al día. **Es el traspaso único:** ni bloque en `ESTADO.md`,
   ni memoria, ni mensajes entre sesiones (la memoria guarda reglas, no el estado del trabajo). Lo viejo queda en `git log -p TRASPASO.md`.
   ⚖ Reemplaza al bloque TRASPASO de `ESTADO.md` (≤ 60 líneas, 10-11 → 08-12; historia en `docs/historial/ESTADO_traspaso_hasta_*`).
5. **Registro en el momento:** cada acuerdo de una plática de análisis se escribe en un documento del repo en ese momento (21-11), y
   cuando el dueño explica el porqué de una decisión, Claude saca el patrón y lo guarda con su porqué (memoria y, si es del proyecto,
   aquí) sin que lo pida ni anunciarlo largo (04-12). PORQUÉ: que la sesión siguiente no lo vuelva a discutir y trabaje con criterio propio.
6. **Mientras corre una revisión o un CI se avanza la «teoría»** (diseño en `docs/CALIDAD_CAMINOS.md`, `docs/COORDINACION_CAMINOS.md`…);
   al quedar libre la máquina se implementa un escalón. No se empieza código de un escalón nuevo con la revisión corriendo (02-12).
   ⚖ Con la v2 de `docs/REVISION.md` (09-12) la revisión corre en el CI sobre `rev/<n>`, que no se mueve: el paquete siguiente SÍ
   se trabaja mientras tanto («tren»). Hasta H1 (revisión local) sigue valiendo lo de arriba para la carpeta que se revisa.
   **Sesiones (09-12, v2):** sin coordinadoras ni sesiones de «revisión de sesiones»; una sesión de trabajo por vez; reglas en `docs/REVISION.md`.
   PORQUÉ: que la espera no se pierda sin mezclar versiones.
7. **Sin reloj de ausencia ni avisos programados**, salvo uno para revisar un CI (a la hora en que debe terminar) (23-11). ⚖ Reemplaza el
   «reloj de ausencia» de COMO_TRABAJAMOS §8 (10-11). PORQUÉ: cada aviso que despierta la sesión gasta tokens aunque no haga nada.

## 3. Gasto, tokens y modelo
1. **El límite SEMANAL de uso de Claude es lo que frena (20-11)**; forma de trabajo «eficaz y eficiente». Lo que se ahorra son **tokens y
   tiempo de Claude, no minutos de CI** (04-12: el CI del repo público es gratis). Al mejorar la forma de trabajar, priorizar lo que
   reduce tokens: leer menos, TRASPASO corto, paquetes por zona, sesiones cortas, menos corridas repetidas.
2. **Noche vs. día (30-11):** con el dueño dormido, gastar el límite a fondo: al terminar un escalón (verificado y subido) seguir con el
   siguiente, sin dejar nada a medias sin APK. Despierto, cuidarlo: tareas acotadas y avisar antes de lo grande. PORQUÉ: lo que sobra de
   noche se pierde y él decide al despertar; de día puede cambiar el plan y hay que cuidar la semana (no hay dinero para más créditos).
3. **Lo chico ahora, lo grande tras el reinicio semanal (03-12):** con los documentos al día, Claude elige solo lo más urgente y prioriza
   tareas CHICAS de pocos tokens; lo grande (P2–P5, auditoría de caminos, E4, caminos nuevos…) se anota para justo después del reinicio
   (el dueño lo ve en Ajustes → Uso; hoy domingo ~2:00 México) y no se empieza antes. Cerca del tope, solo lo barato. Antes de lo grande,
   decir cuánto costará. ⚖ Manda sobre «de noche, lo grande por escalones» (30-11) y sobre el «modo adelanto: solo pequeñas o medianas;
   las grandes se preguntan» (10-11).
4. **Respuestas cortas (04-12):** contestar SOLO lo preguntado, en 1–3 frases; detalle solo si lo pide. Al revisar un informe o análisis
   ajeno, devolver solo lo aprovechable, punto por punto, sin explicar lo que no sirve (la honestidad se mantiene en lo que sí se dice).
   PORQUÉ: cada línea de más gasta tokens y su tiempo de lectura.
5. **Todo en español y en silencio (23-11):** también lo que se escribe entre herramientas; sin comentarios intermedios; escribirle solo
   al terminar o para una decisión suya. **Horas siempre en hora de México** (UTC−6) (16-11): lo de GitHub y los avisos (UTC) se convierte.
6. **Modelo: SOLO Fable u Opus (26-11)**; Haiku y Sonnet ya no se usan para nada, ni lo mecánico. Si la sesión está en Sonnet/Haiku, avisar
   al dueño en una línea antes de trabajar. PORQUÉ: lo que ahorran se gasta en errores (26-11: en Sonnet se culpó a cambios que iban en
   versiones que funcionaban). ⚖ Reemplaza «modelo por tarea» (21-11) y «modelo liviano en modo adelanto» (10-11). El modelo de la sesión
   lo elige el dueño con `/model`.
7. **Ayudantes en paralelo** (Agent/Workflow, autorizados por el dueño) solo para trabajo que de verdad se reparte.
8. **Tiempos (21-11):** estimar en horas de trabajo activo, no de espera; dar el rango y corregirlo con lo que tarda de verdad.

## 4. Cómo decidir
0. **ORDEN AL DECIDIR (dueño 10-12, tras recomendar agregar a la fuerza como contactos a los miembros de un grupo «porque así funciona
   hoy»). Todo se mide por el USUARIO, en este orden:** (1) **el usuario**: lo que él elige y espera; nada se le impone (contactos,
   avisos, datos). (2) **su seguridad**, que es parte de cuidarlo. (3) **robustez**: sin fallas, que se repita siempre igual sin
   problemas. (4) **funcionalidad**: ágil, intuitiva, dinámica. **«Fácil» o «así funciona hoy» NO son criterio:** solo desempatan entre
   opciones que YA cumplen las cuatro. Antes de recomendar, cada opción se pasa por las cuatro y se dice cómo queda en cada una.
1. **Claude es SOCIO, no ayudante (02-12):** las decisiones técnicas y de sentido común (formatos, umbrales, cuánto detalle, orden de
   trabajo, protocolo) las toma Claude, las apunta con su porqué y dice «decidí X porque Y». **Se le pregunta al dueño solo lo suyo:**
   dirección del producto y del negocio, dinero y precios, nombre y marca, país, publicar, datos de usuarios y cómo se avisa,
   cifrado/seguridad, aceptar un riesgo, lo público o irreversible, abrir salida de red del entorno de Claude, y una decisión de diseño
   visible para el usuario (lista vieja de decisiones suyas: `docs/historial/PLAN_ENTREGA.md`). Límite honesto (10-11): lo delegado se
   comprueba con las pruebas, con las pruebas cortas del dueño y, para seguridad, con una auditoría humana externa.
   ⚖ Manda sobre la tabla de COMO_TRABAJAMOS §4 (10-11), donde funciones nuevas y cambios de protocolo eran «Claude propone y el dueño
   aprueba»: hoy lo técnico lo decide Claude; lo que el usuario nota mucho sigue siendo del dueño.
2. **Nunca esperar permiso para seguir (18-11):** al terminar algo, pasar solo al siguiente pendiente de la cola (Cola de `TRASPASO.md`
   y, al vaciarse, el «Orden de trabajo» de `docs/AREAS.md`) sin «¿sigo?». Con el dueño ocupado o dormido (modo adelanto, 10-11): avanzar con lo que no lo necesita y
   preparar, sin decidir, lo que es suyo (opciones con recomendación para que decida con una letra). Si algo se complica, se detiene, se
   anota en «Esperando al dueño» de `TRASPASO.md` y no se fuerza. Al volver, informe de cinco líneas: qué se hizo, qué quedó, qué necesita su decisión, qué probar.
   ⚖ La cola ya no es `historial/COLA_DE_PULIDO.md` §A sino TRASPASO + «Orden de trabajo» de AREAS (09-12; cada pendiente lleva
   [sin dueño] o [dueño: qué decide]) y TABLERO §1 del privado para lo que no es código.
3. **Opinión no es arrancar (02-12):** si el dueño plantea una idea o pregunta «¿qué opinas?», se responde con la opinión y la pregunta
   concreta, y se espera un «sí / hazlo / adelante». PORQUÉ: el 02-12 se arrancó un arreglo mientras él aún explicaba su idea.
4. **Opinión honesta (28-11):** evaluar de verdad cada propuesta suya: qué está bien, qué está mal con evidencia (diagnósticos, código,
   medidas) y la recomendación; no cambiar de postura sin una razón nueva. PORQUÉ: «no necesito a alguien que me dé la razón»; el bucle
   propone–acepta–corrige cuesta tiempo y CI.
5. **Formato de una decisión para el dueño:** una línea de qué hay que decidir, A/B (2–3 opciones) con lo que vive el usuario en cada
   una (frecuente / de vez en cuando / una sola vez), qué prefiere Claude y por qué, y qué pasa si se espera. El dueño contesta con una letra.
6. **Buscar en los docs antes de proponer (04-12; ya regla propia del 10-11):** grep en `docs/` (también `docs/historial/`, `PLAN_*`,
   `EDC_LIMITES.md`) y en el privado si es negocio; si ya está planeado, decir «ya está en X» y seguir ese plan. PORQUÉ: el 04-12 se propuso
   como nuevo algo aprobado el 27-11 (`PLAN_CAPACIDAD_27-11.md` §1).
7. **Decir siempre qué está construido y probado, construido sin probar, o solo idea; no llamar «automático» a algo sin decir qué tramo
   sigue siendo manual; no afirmar nada no comprobado** (10-11). Ante una frase del dueño que parezca floja, preguntar antes de corregirla.
8. **Ideas que llegan de repente (10-11):** no se descartan ni se construyen al momento: se anotan en `nexo-private/negocio/IDEAS.md` con
   ¿para quién?, ¿qué problema resuelve?, ¿cómo sabremos que funcionó?; Claude opina con un tamaño y el dueño decide. «Urgente» = sin trámite.
9. **Ideas de Claude (16-11):** al cerrar un bloque grande, proponer 2–3 ideas propias (riesgos que nadie mira, fallos que veríamos antes,
   lo que diría «wow» un usuario, qué pasará en EDC, qué se hace a mano y se puede automatizar), cortas, con porqué y costo. PORQUÉ: «¿por
   qué el de las ideas brillantes siempre soy yo?». ⚖ Con «respuestas cortas» (04-12): pocas líneas y solo al cerrar un bloque.
10. **Lanzamiento y estrategia con datos reales (30-11):** apoyarse en lanzamientos reales de la competencia con fuentes; lo que no las
    tenga se marca como hipótesis. PORQUÉ: una propuesta sin datos se aplica a ciegas.
11. **«Sube todo» (27-11)** = terminar todo lo pendiente acordado (arreglos incluidos), probarlo y subir UNA APK; si algo no cabe, decir
    antes qué va y qué no. PORQUÉ: el 27-11 se subió solo lo hecho (3162) y la canceló.
12. **Correos de los probadores (01-12):** no pedírselos; en los resúmenes, solo una línea «recuerda los correos».
13. **Lo aburrido lo carga Claude (P2/P3, 10-11):** limpiezas, textos y documentación son de Claude; al dueño solo probar 2–3 cosas cortas.
    Al cerrar el tema de la sesión, si cabe, una tarea chica de la cola. PORQUÉ: lo aplazado nunca se veía.
14. **Recorrido antes de cada cambio o pregunta (dueño 07-12).** Antes de modificar la app o de pedirle una decisión al dueño, Claude
    se contesta: ¿qué implica (para el usuario, la seguridad, los caminos, la batería)? ¿vale la pena o no, y por qué? ¿ya está decidido
    o documentado (grep en `docs/` y el privado)? Si toca **seguridad o cifrado**, revisar además `nexo-private/negocio/
    LECCIONES_COMPETENCIA.md` (Bridgefy, bitchat, FireChat cayeron por seguridad) y decir qué lección aplica. Con eso decide Claude lo
    técnico; al dueño solo le llega lo suyo, y **siempre explicado:** por qué se le pregunta (qué problema concreto hay que él quizá no
    ve), qué ya está resuelto, las opciones en palabras de usuario y qué recomienda Claude y por qué. Nada de preguntas en jerga.
    PORQUÉ: el 07-12 se le preguntó «✓✓ de grupo con la app cerrada» y «texto en avisos» sin contexto; él no entendió qué se decidía
    (la regla por chat ya existía; el caso real era que el nativo no tiene la llave del grupo). «Explícame tu punto de vista y por qué me
    lo preguntas: así tengo el panorama».

## 5. Pruebas
> **08-12: la revisión paso por paso y sus bloqueos están en `docs/REVISION.md` y mandan sobre esta sección y la §6.**

1. **Método obligatorio:** reproducir el fallo en `tests/sim` (la prueba «roja antes»), corregir, confirmar con esa prueba y la revisión
   previa, y solo entonces subir. Respetar la estructura existente (NEXO ID, vault). Cada fallo nuevo entra en `tests/sim/robustez.json`
   con su prueba; la medición de robustez sale del CI (`node tests/sim/robustez.js`).
2. **Lo mejor al menor precio (30-11): probar no debe costar más que el cambio.** Siempre compilar web + tipos de Android antes de subir
   (un error ahí tira el CI). UNA prueba por cambio: la que reproduce el fallo; sin contrapruebas ni gemelos de todo (gemelos JS↔Kotlin con
   vectores solo para las máquinas de estado centrales; segunda lectura del Kotlin solo de lo arriesgado; diseño en media página). Prueba
   seria solo donde el diagnóstico después no alcanza: mensajes perdidos/duplicados, cifrado/seguridad, que la app abra. Tiempos y
   reconexiones: con las pruebas reales del dueño y el diagnóstico. PORQUÉ: el 28–30-11 se gastó más en verificar que en cambiar.
   ⚖ Reemplaza «revisión cruzada de un segundo ayudante antes de cada build» (21-11).
2b. **Revisión previa SIN atajos (07-12):** `prepush.js` siempre contra la última versión verde del CI (sin `--base`), y si la base
   nunca pasó el CI completo, además las pruebas que el CI no llegó a correr. PORQUÉ: el 06-12 se acotó con `--base` para ganar
   tiempo, la base (17c9747) traía 3 rojas que el CI 3234 no llegó a correr, y el CI 3235 falló sin APK.
3. **Equipo antes de probar (03-12): `node tests/sim/preflight.js [--kotlin]`** antes de CUALQUIER prueba (`ci.js` y `prepush.js` ya la
   llaman). Arregla sola lo que puede (`npm ci` de tests/sim, Chromium del Playwright con lanzador sin bloqueo de red local, dependencias
   de webpack) y, si algo falta, PARA antes de empezar. Una roja nueva que huele a equipo (0 s, «Executable doesn't exist», ERR_BLOCKED…)
   se arregla en preflight, no a mano. PORQUÉ: el 02/03-12 se perdieron horas en «rojas» del contenedor, no de la app.
4. **Revisión previa obligatoria antes de cada push que genere APK (01-12): `node tests/sim/prepush.js`** (`--list` dice qué correría y
   por qué). Elige por REGLA FIJA según los archivos cambiados (revisiones baratas siempre; las que usan el archivo o sus funciones;
   todas las de pantalla si algo pinta; Bluetooth/internet si se tocó esa zona del envío). **En rojo NO se sube.** Tarda ~10–40 min.
   **A prueba de reinicios (07-12):** cada resultado se guarda al momento en `tests/sim/builds/` con la llave del código; si el contenedor
   se reinicia, el gancho SessionStart (`tests/sim/reanudar.js`) la relanza sola y retoma donde iba; correrla de nuevo con el mismo
   código también retoma. PORQUÉ: varios reinicios del contenedor mataban la revisión a medias y se repetía entera (dueño 07-12).
   PORQUÉ: del 29-11 al 01-12 fallaron 9 de 13 CI porque lo «cercano» lo decidía el criterio del momento (3203: la burbuja de pistas
   tapaba toques; 3202: el tope de textos fijos). ⚖ Reemplaza «la batería completa aquí antes de subir» (28-11) y «las pruebas cercanas
   a criterio» (30-11). **La batería completa la corre el CI**, una vez por APK (en 4 partes paralelas, `build-apk.yml`, `CI_SHARD n/4`).
5. **Arreglos en paquetes por zona (04-12):** los de una misma zona (p. ej. Bluetooth sin app, Wi-Fi Direct) se juntan: un análisis, la
   «roja antes» de cada uno, el código de todos y AL FINAL una sola compilación + tipos + `prepush.js` + revisión. La base para la «roja
   antes» se deja con `node tests/sim/preflight.js --base` (compila origin/NEXOCHAT en `builds/base`, una vez por commit). Límite: si un
   arreglo toca Kotlin, sus tipos se compilan antes de pasar a otra zona. PORQUÉ: repetir compilar/probar por cada arreglo se comía el
   límite, pero el dueño no quiere ganar tiempo a costa de errores de compilación (salen más caros).
6. **Pantallas al frente (29-11):** toda pantalla u hoja nueva debe quedar al frente (z-index ≥ lo visible y al final de `body`); la
   revisión global es `tests/sim/capas_guard.js` (en jsdom y en `pw_harness.bootPhone`; una prueba con Chromium sin `pw_harness` debe
   llamar `capas_guard.installPage(page)`). PORQUÉ: «Agradecimientos» se abría DETRÁS de Ajustes y ninguna prueba lo vio.
7. **Al cambiar un texto o una clave, grep de las pruebas que dependen de él** (28-11). PORQUÉ: el cambio NEXO→Nexbeat tiró 2 CI seguidos.
8. **Comprobar que compila sin `npm run build:web` en el repo:** borra `dist/`, que tiene archivos versionados; se construye en una copia aparte.

## 6. Cuándo y cómo subir una APK
1. **Rama `NEXOCHAT`; cada push genera una APK** (`.github/workflows/build-apk.yml`). El dueño autorizó subir directo a `NEXOCHAT`.
   Cambios que no deben generar APK (solo docs): `[skip ci]` en el commit (un push solo de `[skip ci]` no dispara el CI).
2. **Cuándo: sentido común, no regla fija (26-11):**
   - **Urgencia:** un fallo fundamental o grave se sube ya; varios cambios acumulados, también. Un cambio que aporta poco puede esperar
     con `[skip ci]`. Antes de subir, meter lo que cabe ya. **La prisa solo existe si los usuarios actuales notan una falla o un faltante
     (04-12)**: se les da lo antes posible. Sin eso, se sube a criterio de Claude, y conviene subir mientras se trabaja en lo siguiente para
     descubrir fallos en teléfonos reales PRONTO. PORQUÉ: evitar retrabajo (no hay margen para pagar errores apilados).
   - **CI en curso:** si arrancó hace ~2 min, cancelarlo para meter algo más cuesta poco; si le faltan ~5 min, no se interrumpe.
   - **Largo de la sesión:** sesión corta: se sube y se espera aquí. Cerca del cierre (20 %): subir con el TRASPASO escrito y que una
     sesión nueva revise el CI.
   - **Cadencia (09-12, v2; manda sobre lo demás de este punto): una APK verde cada 1–2 h, tope 3 h** con código listo; un paquete
     = una zona y ≤ ~1 h de trabajo; CI rojo sin arreglo en ~30 min → se revierte y sale sin él. Reglas completas: `docs/REVISION.md`
     («Cadencia»). PORQUÉ: desde el 06-12 pasaban 8–22 h entre APK verdes (antes 1–5 h).
   - **Momento (27-11):** aprovechar cuando el dueño duerme o lleva > 5–10 min sin escribir. Si él dijo «no subas hasta que te diga»,
     eso manda hasta que lo levante (la orden del 03-12 se levantó el 04-12). ⚖ «Acumular TODO lo pendiente en UNA APK, nunca un mini
     cambio por APK» (27-11) queda **reemplazado** por la cadencia (09-12): un paquete chico por zona sí es una APK.
   - **Piezas delicadas en su propia APK (21-11):** servicio nativo, auditoría y servidor, cada uno en su build, para saber qué rompió qué.
   - Origen: se canceló la 3151 para meter más y luego falló la 3152. La lección es «no perder tiempo de CI», no «nunca subir». Con duda, preguntar.
3. **Antes de subir:** preflight + compilar + tipos + `prepush.js` en verde (§5) y **`NOVEDADES.md`** (bloque `<!-- APK -->`): lo nuevo,
   breve y para el usuario (formato Google Play, ≤ 500 caracteres) (15-11). Mientras sigamos en desarrollo, **solo en español** (17-11;
   los 5 idiomas es/it/en/pt/fr al acercarse la publicación; `novedades.js` e `idiomas5.js` I5 aceptan solo español desde la 3230). La app
   lo muestra junto a «actualizar»; tras publicar, el bloque pasa al historial con su número.
4. **Al subir:** dejar al dueño **3–5 pruebas cortas** para sus teléfonos, empezando por las que confirman un área en «falla» (ROBUSTEZ §5).
5. **Bases estables:** actual **2882** (rama `base-estable-2882`, nightly-2882 = `7a69bea9`, dueño 02-11); para la entrega con app cerrada
   y pantalla apagada, **2823** (`base-estable-2823`, no modificarla). Anteriores y cómo volver: `docs/PROGRESO.md`.
6. ⚖ Lo de ROBUSTEZ §5 «normalmente una APK al día» y «medir con batería completa aquí» quedó reemplazado por §5.4 y §6.2.

## 7. Diagnósticos
1. **Rutina (ROBUSTEZ §5, 25-10):** lo del dueño primero (sus pruebas y diagnósticos); luego la cola (TRASPASO y «Orden de trabajo» de AREAS); un punto
   débil abierto si sobra. Para fallos en teléfonos reales se le pide Perfil → Copiar diagnóstico de **ambos** teléfonos.
2. **Solo los de la última build**; versiones viejas ni se abren. Un diagnóstico sin fallo de la app = una línea al dueño.
3. **Qué se revisa (19-11):** que nada se pierda, que todo llegue y que sea robusto. Se investiga y se le cuenta solo lo que es **problema
   de la app** (última versión) o un **ajuste del teléfono** que la app debe detectar y explicarle al usuario (ahorro de batería, avisos
   silenciados…). Versiones viejas y causas externas (memoria, red, relés caídos…): se apuntan en silencio.
4. **Diagnóstico completo (28-11):** si para explicar un fallo falta un dato (destinatario, hora, tipo de red, señal…), se anota como
   pendiente de agregar al diagnóstico, no solo se pide otro. PORQUÉ: «no debes tener dudas sobre un diagnóstico».
5. **Conteo (19-11):** cada diagnóstico se apunta en `nexo-private/diagnosticos/diagnosticos.json` (privado desde 29-11: lleva NEXO ID y
   horas de personas reales; se clona para apuntar): día y hora de México, NEXO ID, síntoma, categoría, causa. `node tests/sim/diag_stats.js`
   da la estadística por día, categoría y causa (¿bajan?, ¿vuelven?).
6. **Tiempos de conexión (03-12):** cada diagnóstico pasa también por `node tools/tiempos_conexion.cjs <texto>` (registro en
   `nexo-private/diagnosticos/tiempos_conexion.json`; `--resumen` da mediana y peor por camino). PORQUÉ: ver si cada camino tarda más o
   menos con las builds (03-12: Wi-Fi local 11,1 s en el S24 frente a 0,8 s en los demás).
7. **Estadística (dueño 08-12):** después de apuntar cada diagnóstico, `python3 diagnosticos/estadistica/generar.py` en el privado regenera
   `ESTADISTICA.md` (mejora primera/última semana, entrega y <1 s solo de la app) y `estadistica.html` (gráficas). Se commitea con el
   diagnóstico. PORQUÉ: el dueño quiere ver si vamos mejorando contra la meta (100 % y ~1 s) sin pedirlo cada vez. Datos privados: no publicar.
8. Canal automático de diagnósticos y qué trae cada uno: `docs/DIAGNOSTICO.md`.

## 8. Documentos
1. **Al empezar:** leer SOLO `TRASPASO.md` de origin/NEXOCHAT (≤ 40 líneas, §2.4); AREAS («Orden de trabajo» y 🔴) solo si la cola está
   vacía; de este estándar, la sección que toque. Lo que no es código (tienda, lanzamiento, marca, negocio, legal) y las URGENTES de la semana: `TABLERO.md` del
   privado (§1), una fila por área con estado 0–5 y prioridad (03-12; PORQUÉ: sin vista única se perdía el camino crítico). Al cerrar un
   bloque, su fila y la §1 al día.
2. **No se leen enteros** (se busca con grep): `docs/PROGRESO.md`, `docs/PENDIENTES.md`, `docs/ROBUSTEZ.md`, `NOVEDADES.md`, el privado y
   `docs/historial/`. PORQUÉ: tokens.
3. **Dónde va cada cosa:** mapa en `docs/INDICE.md` (un documento vivo por área: `docs/CAMINOS.md`, `docs/DIAGNOSTICO.md`, `docs/TIENDA.md`,
   …). Lo vivo por área: `docs/AREAS.md`. Lo de cada APK: `NOVEDADES.md`; historial de builds: `docs/PROGRESO.md`; lo cumplido o superado:
   `docs/historial/`. Al crear, cerrar o pasar a historia un documento, se cambia su fila en el índice.
4. **Público vs. privado (15-11):** plan maestro, negocio, auditorías y diagnósticos van en el repositorio PRIVADO `maurizio-bot/nexo-private`
   y NO deben volver al público (nada de NEXO ID, correos ni nombres de probadores en este repo). Se conecta con `add_repo` y se clona en
   `/home/user/nexo-private` solo si la tarea lo necesita (`negocio/PLAN.md`: etapas, fechas, meta EDC México feb 2027; el dueño delega en
   Claude el orden y el ritmo).
5. **Reglas con su porqué** (26-11) y sin duplicados: una regla vive aquí; `CLAUDE.md` solo la nombra si es de cada sesión.

## 9. Fuentes y contradicciones resueltas
Fuentes integradas: `CLAUDE.md` (hasta el 04-12), `docs/historial/COMO_TRABAJAMOS.md` (10-11 a 21-11), `docs/DECISIONES_30-11.md` §2,
`docs/ROBUSTEZ.md` §5, `ESTADO.md` (regla del dueño) y las notas de memoria de Claude (feedback y proyecto, hasta el 04-12).
Lo que no pasó por estar superado (queda en el historial): propuestas P1, P5–P7 nunca aceptadas; rama `pulido` para lo «Claude propone»
(10-11, sin uso desde que el dueño autorizó subir a NEXOCHAT); reloj de ausencia; modelo por tarea y modelo liviano.
Choques (gana el más reciente): §2.2 medida del contexto · §2.7 reloj de ausencia · §3.3 lo grande · §3.6 modelo · §4.1 quién decide ·
§4.2 la cola · §4.9 ideas vs respuestas cortas · §5.2 revisión cruzada · §5.4 batería aquí y pruebas cercanas · §6.6 una APK al día.
