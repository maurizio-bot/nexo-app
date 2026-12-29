// I3 E1 (diseño docs/diseños_grandes/I3.md): lista blanca de los nombres de archivo que la web puede pasar al almacenamiento nativo
// (saveToFile / loadFromFile / deleteFile). Gemelo de plugins/nexo-ble/.../NombresWeb.kt: los dos prueban los MISMOS vectores
// (tests/vectores/nombres_web.json) y que su tabla sea idéntica a la del JSON. En esta etapa el nativo solo MIDE (sombra): no niega.
// Orden: lista negra durable (no depende de la tabla) > solo nativo (la web nunca los toca) > fuera de la tabla.
// motivo(name) = null si se permite; si no, 'lista_negra' | 'nativo' | 'fuera_tabla' (el tipo, nunca el nombre: puede llevar un NEXO ID).

export const MAX_LARGO = 160;

// UNA regex por plantilla; ninguna regla general se aplica como segunda comprobación.
export const TABLA = [
  ["fijos", /^nexo_(advertising_id|apariencia|av_hist|av_sent|big_state|bigsend_guard|bigx_in|bigx_out|ble_pinned|blocked|copia|device_uuid|display_name|e2e_identity|early_acts|eliminados|fenix|fenix_aviso|fenix_close|fenix_entorno|fenix_llaves|fenix_msgs|fenix_oprf|fenix_pin|fenix_pinlock|fenix_store|game_c4|game_stats|game_tetvs|game_ttt|groups|gw_help|heard|hide_preview|leidos|listview|muted|my_adorno|my_avatar|my_avatar_big|my_profile|my_status|my_stickers|name_fix|net|notify_seen|notify_unread|ocultos|pend_idx|pend_ptr|pins|presencia|prof_sent|programados|ratchet|ratchet_hw|ratchet_pq|relay_copias|retenidos|relay_queue|relayed_out|rx_atendidos|security|senal|seq_counter|sol|status_seen|status_sent|sync_tombs|tetris_save|topes|vault_contacts|vault_contacts_copia|wp_chat|wp_list)(\.bak)?\.json$/],
  ["diag_log", /^nexo_diag_log2?\.txt$/],
  ["vault_msgs_v2", /^nexo_vault_msgs_v2_[A-Za-z0-9_-]{1,80}(\.(idx|pend|tail)|\.b[0-9]{1,6})?\.json$/],
  ["vault_msgs_v2_roto", /^nexo_vault_msgs_v2_[A-Za-z0-9_-]{1,80}\.pend\.json\.roto$/],
  ["vault_transfers_v2", /^nexo_vault_transfers_v2_[A-Za-z0-9_-]{1,80}(\.bak)?\.json$/],
  ["vault_outgoing_v2", /^nexo_vault_outgoing_v2_[A-Za-z0-9_-]{1,80}(\.bak)?\.json$/],
  ["historico_roto", /^nexo_(advertising_id|apariencia|av_hist|av_sent|big_state|bigsend_guard|bigx_in|bigx_out|ble_pinned|blocked|copia|device_uuid|display_name|e2e_identity|early_acts|eliminados|fenix|fenix_aviso|fenix_close|fenix_entorno|fenix_llaves|fenix_msgs|fenix_oprf|fenix_pin|fenix_pinlock|fenix_store|game_c4|game_stats|game_tetvs|game_ttt|groups|gw_help|heard|hide_preview|leidos|listview|muted|my_adorno|my_avatar|my_avatar_big|my_profile|my_status|my_stickers|name_fix|net|notify_seen|notify_unread|ocultos|pend_idx|pend_ptr|pins|presencia|prof_sent|programados|ratchet|ratchet_hw|ratchet_pq|relay_copias|retenidos|relay_queue|relayed_out|rx_atendidos|security|senal|seq_counter|sol|status_seen|status_sent|sync_tombs|tetris_save|topes|vault_contacts|vault_contacts_copia|wp_chat|wp_list|vault_(msgs|transfers|outgoing)_v2_[A-Za-z0-9_-]{1,80})\.roto\.[0-9]{1,16}\.json$/],
  ["att", /^nexo_att_[A-Za-z0-9_-]{1,120}\.b64$/],
  ["att_bigx", /^nexo_att_bigx[oi]_[0-9a-zA-Z_-]{0,80}_[0-9]+\.dat$/],
  ["thumb", /^nexo_thumb_[A-Za-z0-9_-]{1,120}\.b64$/],
  ["relay", /^nexo_relay_[A-Za-z0-9_]*_[0-9a-f]{12}\.dat$/],
  ["fenix_copia", /^nexo_fenix(_[a-z]{1,12})?_(copia|roto)\.json$/],
  ["fenix_d", /^nexo_fenix_d_[A-Za-z0-9_-]{1,120}\.b64$/],
  ["fenix_n", /^nexo_fenix_n_[a-z0-9]{1,40}_[A-Za-z0-9_-]{1,120}\.b64$/],
  ["perfil_nx", /^nexo_(prof|psi|av|avb|status|mios)_[A-Za-z0-9_-]{1,80}\.json$/],
  ["stm", /^nexo_stm_[a-z0-9]{4,24}\.json$/],
  ["stc", /^nexo_stc_[a-z0-9]{1,40}_[a-z0-9]{4,24}\.json$/],
  ["wp", /^nexo_wp_[cos]_[A-Za-z0-9_-]{1,80}\.json$/],
  ["gavb", /^nexo_gavb_gr[0-9a-z]{8}\.json$/],
  ["grpav", /^nexo_grpav_gr[0-9a-z]{8}\.json$/],
  ["grpw", /^nexo_grpw_[0-9A-Za-z_.-]{0,130}\.json$/],
  ["segunda", /^nexo_segunda(_[0-9a-f]{12,16}_[0-9a-z]{1,12})?\.json$/],
  ["evid", /^nexo_evid(_nx[0-9a-z]{8})?(\.roto\.[0-9]{1,16})?\.json$/],
  ["evida", /^nexo_evida_nx[0-9a-z]{8}_[0-9a-f]{16}\.b64$/],
];

// Archivos y carpetas que solo toca el código nativo; ganan sobre la tabla (p. ej. nexo_netbg_cfg.json encaja en la regex de fijos).
export const NATIVO_EXACTOS = ["nexo_native_log.txt", "nexo_netbg_forapp.jsonl", "nexo_bg_inbox.jsonl", "nexo_bg_inbox_evid.jsonl", "nexo_last_crash.txt", "nexo_tor_key.json", "nexo_nxid_mac_map.json", "nexo_ble_sinapp.json", "nexo_big", "nexo_netbg_chunks"];
export const NATIVO_PREFIJOS = ["nexo_netbg_", "nexo_big/", "nexo_netbg_chunks/"];

function listaNegra(n) {
  if (n.length === 0 || n.length > MAX_LARGO) return true;
  if (n.indexOf('/') >= 0 || n.indexOf('\\') >= 0 || n.indexOf('..') >= 0) return true;
  for (let i = 0; i < n.length; i++) { const c = n.charCodeAt(i); if (c < 0x20 || c === 0x7f) return true; }
  if (/^[A-Za-z]:/.test(n)) return true; // ruta absoluta de unidad (el «/» inicial ya cayó arriba)
  return false;
}

export function motivo(name) {
  if (typeof name !== 'string' || listaNegra(name)) return 'lista_negra';
  if (NATIVO_EXACTOS.indexOf(name) >= 0 || NATIVO_PREFIJOS.some(function(p) { return name.indexOf(p) === 0; })) return 'nativo';
  for (let i = 0; i < TABLA.length; i++) if (TABLA[i][1].test(name)) return null;
  return 'fuera_tabla';
}
