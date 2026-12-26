/**
 * F-104: pedí agregar a quien tengo bloqueado. Lo que necesita el núcleo (ble_links, ble_near_req), sin nada de pantalla: el texto, y
 * pedir que se ofrezca desbloquear. La hoja la abre bloqueo_ui.js al oír el evento.
 */
import { t } from './i18n.js';
import { blockedName } from './bloqueo.js';
import { _safeDispatchEvent } from './ble_helpers.js';

export var PIDE_DESBLOQUEAR = 'nexo:bloqueo:ofrece';
export function unblockAskText(nx, name) { var who = String(name || '').trim() || blockedName(nx) || String(nx || '').trim().toUpperCase(); return t('unblock_ask_t', 'Tienes a {name} en tus bloqueados').replace(/\{name\}/g, function() { return who; }); }
export function pideDesbloquear(nx, name) { _safeDispatchEvent(PIDE_DESBLOQUEAR, { nx: nx, name: name || '' }); }
