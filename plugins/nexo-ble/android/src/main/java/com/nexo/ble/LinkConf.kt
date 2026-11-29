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
    const val T_STABLE_MS = 120_000L    // paso 3: «listo» estable para olvidar fallos
    const val T_HOLD_MS = 20_000L       // paso 3: tras soltar un enlace nosotros
    const val T_YIELD_MS = 3_000L       // paso 3: el de NEXO ID mayor espera la llamada del menor
    const val T_WANT_TTL_MS = 600_000L  // paso 3: deseos de una app que dejó de llamar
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
}
