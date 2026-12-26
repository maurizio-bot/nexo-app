package com.nexo.ble

/**
 * Fase 2 de Bluetooth (docs/PLAN_BLUETOOTH_28-11.md §5.8): TODAS las constantes de la capa del enlace en un solo sitio.
 * Espejo para el simulador: tests/vectores/link_fsm.json («conf»); LinkFsmTest comprueba que los dos dicen lo mismo.
 * Las que todavía no usa nadie (pasos 2–4) están ya aquí para que cada paso no invente las suyas.
 */
object LinkConf {
    const val MTU_MIN = 23              // MTU «explícito» cuando el otro no contestó el intercambio: se apunta, nunca se adivina 185
    const val NEAR_SEEN_MS = 120_000L   // «cerca» = anuncio visto hace menos de 2 min…
    const val NEAR_DROP_MS = 60_000L    // …o enlace caído hace menos de 1 min (B15)
    const val CODED_NEAR_MS = 20_000L   // paso 3: visto por la dirección normal hace menos de esto = está cerca: su copia de largo alcance (LE Coded) no se usa para llamarlo (3009)
    const val T_CONNECT_MS = 12_000L    // paso 3: un intento de cliente en el aire
    const val T_ECO_MS = 10_000L        // F-189: lo que tiene el otro para terminar una llamada suya por una conexión que abrí yo (T_SETUP y lo que tarde su corte)
    const val T_ECO_VIVO_MS = 1_000L    // F-189: la que se queda acaba de contestar (hace menos de esto)
    const val ECO_MAX = 3               // F-189: preguntas sin respuesta a tiempo, y cortes sin efecto: después se dejan las dos
    const val T_SETUP_MS = 6_000L       // paso 3: conectado → servicios + MTU + suscripción (= HalfOpenPolicy.GRACE_MS)
    const val T_VERIFY_MS = 6_000L      // paso 2: ida y vuelta del `lp`
    const val T_VERIFY_SLOW_MS = 18_000L // 03-12: …con MTU 23 confirmado (la respuesta puede esperar detrás de un mensaje entero en cada lado, ~9 s)
    const val T_QUIET_MS = 15_000L      // paso 2: enlace callado → `lp`
    const val T_DUP_QUIET_MS = 3_000L   // S8: callado con OTRO enlace del mismo contacto ya montado → `lp` ya
    const val LP_FAILS = 2              // paso 2: `lp` seguidos sin respuesta = medio muerto
    const val DUP_RSSI_DB = 6           // S8: el repetido no cuenta si su señal es más de esto peor que la del callado (vaivén 13-12)
    const val T_JUMP_MS = 10_000L       // paso 2: un plazo que vence con más retraso que esto = NOSOTROS estuvimos congelados (3340): no cuenta
    const val JUMP_MAX = 3              // #48 (F1 E2): gracias SEGUIDAS por salto sin oír nada; agotadas, el plazo tarde cuenta (en Doze el tick llega siempre tarde)
    const val T_ANON_MS = 400L          // paso 2: un enlace sin identificar espera esto antes de darse por listo (el `lp` firmado del otro llega antes y dice quién es)
    const val T_ID_RETRY_MS = 30_000L   // paso 2: tras fallar la prueba de identidad, no se vuelve a creer esa identidad en este rato (salvo prueba firmada o claves nuevas)
    const val T_CUT_RETRY_MS = 5_000L   // paso 2: si un enlace mandado cortar sigue en las tablas pasado esto, se vuelve a comprobar
    const val T_AWAKE_MS = 15_000L      // paso 2: «app despierta» (`aw`) = a la vista y su JS llamó al nativo hace menos de esto
    const val T_AWAKE_STALE_MS = 60_000L // paso 2: si lo que se sabe de «despierta» es más viejo que esto, se pregunta aunque el enlace no esté callado
    const val LP_RTT_N = 5              // paso 2: la ida y vuelta que se cuenta es la mediana de las últimas
    const val T_STABLE_MS = 120_000L    // paso 3: «listo» estable para olvidar fallos
    const val T_HOLD_MS = 20_000L       // paso 3: tras soltar un enlace nosotros
    const val T_YIELD_MS = 3_000L       // paso 3: el de NEXO ID mayor espera la llamada del menor
    const val T_YIELD_JITTER_MS = 1_000L // paso 3: …más un azar de hasta 1 s
    const val YIELD_CALM_X = 3L         // paso 3: sin prisa (solo «por estar cerca») espera el triple; después llama él (no se cierra ese camino)
    const val T_CEDE_MIN_MS = 1_500L    // paso 3: un intento sin prisa más joven que esto aún puede salir bien: no cede el paso (3284)
    const val T_CEDE_HOLD_MS = 20_000L  // paso 3: quien cedió el paso no lo reintenta sin prisa en este rato (3284)
    const val T_REDIAL_MS = 2_000L      // paso 3: tras una caída, el primer reintento sale con un azar de hasta 2 s (un vagón que se corta a la vez no vuelve a llamar a la vez)
    const val T_TRIM_MS = 6_000L        // paso 3: repaso del tope, solo con los enlaces casi llenos
    const val T_BACK_MS = 20_000L       // paso 3: «volvió» = se le ve otra vez tras este rato sin verle: si lo que fallaba era la conexión (lejos), se le llama ya
    const val T_DIAL_START_MS = 2_000L  // paso 3: una llamada mandada que no aparece en las tablas en este rato no arrancó: fallo de conexión
    const val T_WANT_TTL_MS = 600_000L  // paso 3: deseos de una app que dejó de llamar
    const val PASO_BASE_MS = 60_000L    // conexión de paso que falla (los números de la app, PASS_FAIL_*): 1 min, 2, 4…
    const val PASO_MAX_MS = 900_000L    // …hasta 15 min
    const val PASO_SIRVIO_MS = 600_000L // el que quedó listo hace menos de esto y cae: su vuelta, y la primera llamada de vuelta que falla…
    const val PASO_VUELTA_MS = 3_000L   // …espera solo esto (F-160, F-164)
    const val PASO_VUELTAS = 3          // …hasta estos cortes cortos en ese rato: el que sube y cae sin parar también espera
    const val CAP_LINKS = 6             // paso 3: tope de enlaces (dueño 22-11)
    const val CAP_NEAR = 4              // paso 3: de ellos, por simple cercanía
    const val SCAN_PER_30S = 4          // paso 4: arranques de escaneo por ventana de 30 s (el 5.º, del usuario)
    // Paso 4 (ScanPlan.kt; espejo tests/vectores/scan_plan.json «conf»): el escáner único
    const val SCAN_USER_EXTRA = 1               // el hueco reservado a lo que pide el usuario (4 + 1 = los 5 de Android; nunca un 6.º)
    const val SCAN_WINDOW_MS = 30_000L          // la ventana de Android: 5 `startScan` por 30 s y por app
    const val SCAN_WINDOW_SLACK_MS = 60L        // margen al contarla (hoy +60 ms en `_scanWindowWaitMs`): nuestro reloj va un pelo antes que el de Android
    const val SCAN_USER_MS = 15_000L            // «Agregar» si no dice cuánto (hoy `SCAN_TIMEOUT_MS`)
    const val SCAN_MAX_MS = 600_000L            // lo más que dura un escaneo pedido: «Buscar a…», 10 min
    const val SCAN_PRESENCE_MS = 6_000L         // vuelta a la app: una vez
    const val SCAN_WANT_MS = 5_000L             // contacto deseado sin enlace, app a la vista
    const val SCAN_HIDDEN_MS = 4_000L           // lo mismo con la app oculta o cerrada (= OutboxDial.SCAN_MS)
    const val SCAN_JUMP_MS = 4_000L             // el puente Jump busca camino
    const val SCAN_JUMP_EVERY_MS = 30_000L      // …como mucho una vez cada 30 s (hoy `SCAN_FRESH_MS`)
    const val SCAN_WANT_BASE_MS = 10_000L       // espera del deseo con Full Jitter: azar × 10 s, 20 s, 40 s…
    const val SCAN_WANT_CAP_MS = 60_000L        // …con tope de 60 s
    const val SCAN_XFER_EVERY_MS = 60_000L      // con una transferencia Bluetooth en curso: un escaneo cada 60 s como mucho
    const val SCAN_FAIL_QUOTA_MS = 31_000L      // `onScanFailed` 6 o 2: esperar a que se vacíe la ventana de Android
    const val SCAN_FAIL_BASE_MS = 1_500L        // `onScanFailed` 3 o 5: 1,5 s doblando…
    const val SCAN_FAIL_CAP_MS = 12_000L        // …hasta 12 s
    const val SCAN_FAIL_OTHER_MS = 2_000L       // otro código: un reintento suave (hoy 2 s)

    // ── paso 3: memoria del reconector (LinkMemory, plan §5.3). Espejo: tests/vectores/link_memory.json («conf») ──
    const val BACKOFF_BASE_MS = 1_000L          // espera Full Jitter tras un fallo: azar(0, min(tope, 1 s · 2^fallos))…
    const val BACKOFF_CAP_HURRY_MS = 60_000L    // …tope con prisa (prioridad ≥ PENDIENTE): el mensaje manda sobre el ahorro
    const val BACKOFF_CAP_CALM_MS = 300_000L    // …tope sin prisa
    const val NS_THRESHOLD = 4                  // «sin servicio» (B16, #87): al 4.º seguido, pausa…
    const val NS_BASE_MS = 30_000L              // …de 30 s, que se dobla…
    const val NS_MAX_MS = 600_000L              // …hasta 10 min
    const val NS_DECAY_MS = 600_000L            // la racha caduca 10 min después del FIN de la pausa (3063)
    const val FREEZE_COUNT = 3                  // congelado (P2 = A): 3 «medio muerto» o 3 «vida corta»…
    const val FREEZE_WINDOW_MS = 600_000L       // …en 10 min
    const val FREEZE_BASE_MS = 120_000L         // 2 min (decisión del dueño 28-11: «pausas de 2 a 10 min»); si recae: 5…
    const val FREEZE_MID_MS = 300_000L          // …5 min…
    const val FREEZE_MAX_MS = 600_000L          // …y como mucho 10 min (antes 10 → 20 → 40 → 60 min)
    const val FREEZE_RELAPSE_MS = 1_800_000L    // recaída = vuelve a pasar antes de 30 min de haber salido
    const val FREEZE_JITTER_PCT = 20            // cada congelación, con azar ±20 % (dos teléfonos no despiertan a la vez)
    const val SHORT_LIFE_MS = 60_000L           // «vida corta»: un enlace listo que cae antes de 1 min
    const val MEM_TTL_MS = 3_600_000L           // lo que se recuerda de un contacto caduca a 1 h sin novedad
    const val MEM_MAX = 300                     // contactos recordados como mucho (una multitud de anónimos no la hace crecer sin fin)

    // ── paso 3: tope de enlaces (LinkCap = linkPlan / linkTrim de ble_linkmgr.js). Espejo: tests/vectores/link_cap.json («conf») ──
    const val LINK_IDLE_MS = 120_000L           // un contacto «por estar cerca» de sobra suelta su enlace tras 2 min callado
    const val LINK_FRESH_MS = 15_000L           // un enlace recién abierto aún se está identificando: no se toca
    const val LINK_WAIT_MS = 30_000L            // un contacto con prisa se quedó sin sitio: nadie «de paso» entra en este rato
}
