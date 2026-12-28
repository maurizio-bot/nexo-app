package com.nexo.ble

import java.io.File

/**
 * I3 E1 (diseño docs/diseños_grandes/I3.md): lista blanca de los nombres de archivo que la web puede pasar a saveToFile / loadFromFile /
 * deleteFile. Gemelo de src/core/nombres_archivo.js: los dos prueban los MISMOS vectores (tests/vectores/nombres_web.json) y que su
 * tabla sea idéntica a la del JSON. En esta etapa solo MIDE (sombra en PluginStorage): no niega nada.
 * Orden: lista negra durable (no depende de la tabla) > solo nativo (la web nunca los toca) > fuera de la tabla.
 * motivo() = null si se permite; si no, "lista_negra" | "nativo" | "fuera_tabla" (el tipo, nunca el nombre: puede llevar un NEXO ID).
 * Sin dependencias de Android: se prueba en JVM (NombresWebTest).
 */
object NombresWeb {
    const val MAX_LARGO = 160

    /** Sombra (I3 E1): tipos de operación que la lista blanca habría negado, y su total «tipo=n tipo=n …» (se guarda y sale en el diagnóstico;
     *  solo estos tipos, nunca un nombre de archivo). */
    val TIPOS: List<String> = listOf("lista_negra", "nativo", "fuera_tabla", "enlace", "fuera_dir", "sin_comprobar")
    fun totales(guardado: String?): String {
        val m = HashMap<String, Long>()
        (guardado ?: "").split(' ').forEach { p -> val i = p.indexOf('='); if (i > 0) p.substring(i + 1).toLongOrNull()?.let { if (it >= 0) m[p.substring(0, i)] = it } }
        return TIPOS.joinToString(" ") { it + "=" + (m[it] ?: 0L) }
    }
    fun suma(guardado: String?, tipo: String): String =
        totales(guardado).split(' ').joinToString(" ") { p -> if (p.startsWith("$tipo=")) tipo + "=" + (p.substring(tipo.length + 1).toLong() + 1) else p }

    /** UNA regex por plantilla; ninguna regla general se aplica como segunda comprobación. */
    val TABLA: List<Pair<String, String>> = listOf(
        "fijos" to """^nexo_(advertising_id|apariencia|av_hist|av_sent|big_state|bigsend_guard|bigx_in|bigx_out|ble_pinned|blocked|copia|device_uuid|display_name|e2e_identity|early_acts|eliminados|fenix|fenix_aviso|fenix_close|fenix_entorno|fenix_llaves|fenix_msgs|fenix_oprf|fenix_pin|fenix_pinlock|fenix_store|game_c4|game_stats|game_tetvs|game_ttt|groups|gw_help|heard|hide_preview|leidos|listview|muted|my_adorno|my_avatar|my_avatar_big|my_profile|my_status|my_stickers|name_fix|net|notify_seen|notify_unread|ocultos|pend_idx|pend_ptr|pins|presencia|prof_sent|programados|ratchet|ratchet_hw|ratchet_pq|relay_copias|retenidos|relay_queue|relayed_out|rx_atendidos|security|senal|seq_counter|sol|status_seen|status_sent|sync_tombs|tetris_save|topes|vault_contacts|vault_contacts_copia|wp_chat|wp_list)(\.bak)?\.json$""",
        "diag_log" to """^nexo_diag_log2?\.txt$""",
        "vault_msgs_v2" to """^nexo_vault_msgs_v2_[A-Za-z0-9_-]{1,80}(\.(idx|pend|tail)|\.b[0-9]{1,6})?\.json$""",
        "vault_msgs_v2_roto" to """^nexo_vault_msgs_v2_[A-Za-z0-9_-]{1,80}\.pend\.json\.roto$""",
        "vault_transfers_v2" to """^nexo_vault_transfers_v2_[A-Za-z0-9_-]{1,80}(\.bak)?\.json$""",
        "vault_outgoing_v2" to """^nexo_vault_outgoing_v2_[A-Za-z0-9_-]{1,80}(\.bak)?\.json$""",
        "historico_roto" to """^nexo_(advertising_id|apariencia|av_hist|av_sent|big_state|bigsend_guard|bigx_in|bigx_out|ble_pinned|blocked|copia|device_uuid|display_name|e2e_identity|early_acts|eliminados|fenix|fenix_aviso|fenix_close|fenix_entorno|fenix_llaves|fenix_msgs|fenix_oprf|fenix_pin|fenix_pinlock|fenix_store|game_c4|game_stats|game_tetvs|game_ttt|groups|gw_help|heard|hide_preview|leidos|listview|muted|my_adorno|my_avatar|my_avatar_big|my_profile|my_status|my_stickers|name_fix|net|notify_seen|notify_unread|ocultos|pend_idx|pend_ptr|pins|presencia|prof_sent|programados|ratchet|ratchet_hw|ratchet_pq|relay_copias|retenidos|relay_queue|relayed_out|rx_atendidos|security|senal|seq_counter|sol|status_seen|status_sent|sync_tombs|tetris_save|topes|vault_contacts|vault_contacts_copia|wp_chat|wp_list|vault_(msgs|transfers|outgoing)_v2_[A-Za-z0-9_-]{1,80})\.roto\.[0-9]{1,16}\.json$""",
        "att" to """^nexo_att_[A-Za-z0-9_-]{1,120}\.b64$""",
        "att_bigx" to """^nexo_att_bigx[oi]_[0-9a-zA-Z_-]{0,80}_[0-9]+\.dat$""",
        "thumb" to """^nexo_thumb_[A-Za-z0-9_-]{1,120}\.b64$""",
        "relay" to """^nexo_relay_[A-Za-z0-9_]*_[0-9a-f]{12}\.dat$""",
        "fenix_copia" to """^nexo_fenix(_[a-z]{1,12})?_(copia|roto)\.json$""",
        "fenix_d" to """^nexo_fenix_d_[A-Za-z0-9_-]{1,120}\.b64$""",
        "fenix_n" to """^nexo_fenix_n_[a-z0-9]{1,40}_[A-Za-z0-9_-]{1,120}\.b64$""",
        "perfil_nx" to """^nexo_(prof|psi|av|avb|status|mios)_[A-Za-z0-9_-]{1,80}\.json$""",
        "stm" to """^nexo_stm_[a-z0-9]{4,24}\.json$""",
        "stc" to """^nexo_stc_[a-z0-9]{1,40}_[a-z0-9]{4,24}\.json$""",
        "wp" to """^nexo_wp_[cos]_[A-Za-z0-9_-]{1,80}\.json$""",
        "gavb" to """^nexo_gavb_gr[0-9a-z]{8}\.json$""",
        "grpav" to """^nexo_grpav_gr[0-9a-z]{8}\.json$""",
        "grpw" to """^nexo_grpw_[0-9A-Za-z_.-]{0,130}\.json$""",
        "segunda" to """^nexo_segunda(_[0-9a-f]{12,16}_[0-9a-z]{1,12})?\.json$""",
        "evid" to """^nexo_evid(_nx[0-9a-z]{8})?(\.roto\.[0-9]{1,16})?\.json$""",
        "evida" to """^nexo_evida_nx[0-9a-z]{8}_[0-9a-f]{16}\.b64$"""
    )
    private val TABLA_RE: List<Regex> = TABLA.map { Regex(it.second) }

    /** Archivos y carpetas que solo toca el código nativo; ganan sobre la tabla (p. ej. nexo_netbg_cfg.json encaja en la regex de fijos). */
    val NATIVO_EXACTOS: Set<String> = setOf("nexo_native_log.txt", "nexo_netbg_forapp.jsonl", "nexo_bg_inbox.jsonl", "nexo_bg_inbox_evid.jsonl", "nexo_last_crash.txt", "nexo_tor_key.json", "nexo_nxid_mac_map.json", "nexo_ble_sinapp.json", "nexo_big", "nexo_netbg_chunks")
    val NATIVO_PREFIJOS: List<String> = listOf("nexo_netbg_", "nexo_big/", "nexo_netbg_chunks/")

    private fun listaNegra(n: String): Boolean {
        if (n.isEmpty() || n.length > MAX_LARGO) return true
        if (n.contains('/') || n.contains('\\') || n.contains("..")) return true
        if (n.any { it.code < 0x20 || it.code == 0x7f }) return true
        if (Regex("^[A-Za-z]:").containsMatchIn(n)) return true // ruta absoluta de unidad (el «/» inicial ya cayó arriba)
        return false
    }

    /** SEG-A 1b: de qué familia es (para el registro): una de estas palabras fijas o «otra»; nunca un trozo del nombre, que puede llevar un NEXO ID. */
    private val FAMILIAS = setOf("att", "av", "avb", "evid", "evida", "fenix", "game", "gavb", "groups", "grpav", "grpw", "mios", "my", "prof", "psi", "ratchet", "relay", "segunda", "stc", "stm", "status", "thumb", "vault", "wp")
    fun clase(name: String): String = (Regex("^nexo_([a-z]{1,12})(?![a-z0-9])").find(name)?.groupValues?.get(1)?.takeIf { it in FAMILIAS } ?: "otra") + (if (name.endsWith("_copia.json")) "+copia" else if (name.contains("roto")) "+roto" else "")

    /** SEG-A etapa 2, APAGADA: se enciende solo con la sombra en 0 en diagnósticos reales de varios teléfonos y días. */
    const val NIEGA = false
    /** El error de una operación con un nombre que no pasa ([tipo] de la sombra), o null si sigue. Error y nunca «no existe»: la app empezaría
     *  de cero encima del archivo de verdad. */
    fun negado(tipo: String?, niega: Boolean = NIEGA): String? = if (niega && tipo != null) "nombre no permitido ($tipo)" else null

    fun motivo(name: String): String? {
        if (listaNegra(name)) return "lista_negra"
        if (name in NATIVO_EXACTOS || NATIVO_PREFIJOS.any { name.startsWith(it) }) return "nativo"
        if (TABLA_RE.any { it.matches(name) }) return null
        return "fuera_tabla"
    }

    /** El archivo es un enlace simbólico (no se sigue: podría apuntar fuera de filesDir). */
    fun esEnlace(f: File): Boolean = java.nio.file.Files.isSymbolicLink(f.toPath())

    /** El archivo cuelga DIRECTO de [dir] (ruta canónica del padre = la de [dir]): sin subcarpetas ni «..» que se cuelen. */
    fun enDirectorio(f: File, dir: File): Boolean = f.parentFile?.canonicalPath == dir.canonicalPath
}
