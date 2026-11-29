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
    const val FREEZE_BASE_MS = 600_000L         // 10 min; si recae: 20, 40…
    const val FREEZE_MAX_MS = 3_600_000L        // …y como mucho 60 min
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
