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
    const val T_CONNECT_MS = 12_000L    // paso 3: un intento de cliente en el aire
    const val T_SETUP_MS = 6_000L       // paso 3: conectado → servicios + MTU + suscripción (= HalfOpenPolicy.GRACE_MS)
    const val T_VERIFY_MS = 6_000L      // paso 2: ida y vuelta del `lp`
    const val T_QUIET_MS = 15_000L      // paso 2: enlace callado → `lp`
    const val LP_FAILS = 2              // paso 2: `lp` seguidos sin respuesta = medio muerto
    const val T_JUMP_MS = 10_000L       // paso 2: un plazo que vence con más retraso que esto = NOSOTROS estuvimos congelados (3340): no cuenta
    const val T_ANON_MS = 400L          // paso 2: un enlace sin identificar espera esto antes de darse por listo (el `lp` firmado del otro llega antes y dice quién es)
    const val T_ID_RETRY_MS = 30_000L   // paso 2: tras fallar la prueba de identidad, no se vuelve a creer esa identidad en este rato (salvo prueba firmada o claves nuevas)
    const val T_CUT_RETRY_MS = 5_000L   // paso 2: si un enlace mandado cortar sigue en las tablas pasado esto, se vuelve a comprobar
    const val T_AWAKE_MS = 15_000L      // paso 2: «app despierta» (`aw`) = a la vista y su JS llamó al nativo hace menos de esto
    const val T_AWAKE_STALE_MS = 60_000L // paso 2: si lo que se sabe de «despierta» es más viejo que esto, se pregunta aunque el enlace no esté callado
    const val LP_RTT_N = 5              // paso 2: la ida y vuelta que se cuenta es la mediana de las últimas
    const val T_STABLE_MS = 120_000L    // paso 3: «listo» estable para olvidar fallos
    const val T_HOLD_MS = 20_000L       // paso 3: tras soltar un enlace nosotros
    const val T_YIELD_MS = 3_000L       // paso 3: el de NEXO ID mayor espera la llamada del menor
    const val T_WANT_TTL_MS = 600_000L  // paso 3: deseos de una app que dejó de llamar
    const val CAP_LINKS = 6             // paso 3: tope de enlaces (dueño 22-11)
    const val CAP_NEAR = 4              // paso 3: de ellos, por simple cercanía
    const val SCAN_PER_30S = 4          // paso 4: arranques de escaneo por ventana de 30 s (el 5.º, del usuario)
}
