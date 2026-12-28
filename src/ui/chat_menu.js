/**
 * 27-11: la cabecera ya no abre esta hoja (chat_info.js: foto = ver; nombre = «Información» con estas mismas opciones).
 * 3219 (dueño 17-11, funciones de WhatsApp dentro del chat): las OPCIONES DEL CHAT, como al tocar la cabecera en WhatsApp. Se abren al
 * tocar el círculo del contacto (o del grupo) en la cabecera del chat (#chat-contact-avatar; sin un botón más en la cabecera: el dueño
 * la quiere despejada, 05-11). Hoja con el estilo del menú de un mensaje: «Buscar en el chat», «Mensajes destacados» y «Silenciar
 * notificaciones» / «Activar sonido» (con «Silenciado hasta …» debajo). Pinta también el altavoz tachado de la cabecera.
 */
import { t } from './i18n.js'; import { esNotas } from './notas.js'; import { latigoCallado, ponLatigoCallado } from './latigo.js'; // D-2, D-9
import { _getCurrentContactId, _normId } from './chat_format.js';
import { openSheet } from './chat_sheet.js';
import { isMuted, mutedLabel, muteMenuLabel, openMuteSheet, paintHeaderMute } from './chat_mute.js';
import { openStarredSheet } from './chat_star.js';
import { alTocar } from './ui_bits.js';
import { capturasBloqueadas } from './app_lock.js'; import { startCaptura } from './msg_select.js'; // D-18
import { blockMenuLabel, openBlockSheet, paintBlockedBar } from './bloqueo_ui.js';
import { paintSinMiBar } from './sin_mi.js'; // F-90
import { ccOn } from './concierto.js';
import { openCcAll } from './concierto_ui.js';
import { topeFila } from './tope_chat.js'; // D-13
import { disappearOf, disappearLabel, openDisappearSheet, installDisappear } from './chat_disappear.js';

function _name() { var n = document.getElementById('chat-contact-name'); return (n && n.value) || ''; }

// Las opciones del chat (sin «Cancelar»): la página «Información» (chat_info.js, dueño 27-11) las pinta como filas
// F-237: la búsqueda del chat se lee al pedirla; si mientras tanto se salió del chat, no sale
export function buscaEnChat() {
  var cid = _getCurrentContactId();
  return alTocar('search_ui', function() { return import('./search_ui.js'); }, function(m) { m.installSearchUi(); if (cid && _getCurrentContactId() === cid) m.openChatSearch(); });
}
export function chatOptionItems(cid, name) {
  cid = _normId(cid);
  if (!cid) return [];
  name = name || _name();
  var busca = { label: t('misc_search_in_chat', 'Buscar en el chat'), cls: 'chat-search', fn: buscaEnChat }, dest = { label: t('star_title', 'Mensajes destacados'), cls: 'chat-starred', fn: function() { openStarredSheet(cid); } };
  var capl = !capturasBloqueadas() ? [{ label: t('capl_title', 'Captura larga'), cls: 'chat-capl', fn: function() { startCaptura(cid); } }] : []; // D-18
  if (esNotas(cid)) return [busca, dest].concat(capl); // D-2: aquí no hay a quién silenciar ni bloquear
  var muted = isMuted(cid);
  // Modo concierto (dueño 25-11, docs/MODO_CONCIERTO.md): buscarse entre la gente solo dentro de un grupo con el modo encendido
  var bg = window.bleInterface && window.bleInterface.groups, grp = bg && bg.isGroup && bg.isGroup(cid) ? bg.get(cid) : null;
  var find = grp && ccOn(cid) ? [{ label: t('cc_all', '¿Dónde están todos?'), cls: 'chat-find', fn: function() { openCcAll(cid); } }] : [];
  return find.concat([
    busca, dest
  ], capl, [
    { label: t('dsp_title', 'Mensajes temporales'), sub: disappearOf(cid) ? disappearLabel(disappearOf(cid).ttl) : '', cls: 'chat-disappear', fn: function() { setTimeout(function() { openDisappearSheet(cid, openSheet); }, 0); } }, // 3360
    topeFila(cid),
    { label: muteMenuLabel(cid), sub: muted ? mutedLabel(cid) : '', cls: muted ? 'chat-unmute' : 'chat-mute', fn: function() { openMuteSheet(cid); } }
  ].concat(/^nx[0-9a-z]{8}$/.test(cid) ? [{ label: latigoCallado(cid) ? t('lat_on', 'Sacudida: volver a sentirla') : t('lat_off', 'Sacudida: sin movimiento ni sonido'), cls: 'chat-latigo', fn: function() { ponLatigoCallado(cid, !latigoCallado(cid)); } }, { label: blockMenuLabel(cid), cls: 'chat-block', danger: true, fn: function() { openBlockSheet(cid, name); } }] : [])); // bloqueo (24-11): solo de un contacto
}

// La hoja de antes (ya no se abre desde la cabecera; queda para quien la llame)
export function openChatMenu() {
  var cid = _normId(_getCurrentContactId());
  if (!cid) return null;
  return openSheet('nexo-chat-menu', _name(), '', chatOptionItems(cid).concat([
    { label: t('chat_cancel', 'Cancelar'), cls: 'mm-cancel', fn: function() {} }
  ]));
}

function _paintMute() { paintHeaderMute(_normId(_getCurrentContactId())); }
function _paintBlock() { paintBlockedBar(_normId(_getCurrentContactId()), _name()); paintSinMiBar(_normId(_getCurrentContactId()), _name()); }

export function installChatMenu() {
  installDisappear(); // 3360: mensajes temporales (barrido de lo caducado)
  // Dueño 27-11 (propuesta B): tocar el círculo ya NO abre esta hoja: abre la foto, y el nombre abre «Información» (chat_info.js)
  window.addEventListener('nexo:ble:openChat', function() { setTimeout(_paintMute, 0); setTimeout(_paintBlock, 0); });
  window.addEventListener('nexo:ble:closeChat', function() { paintHeaderMute(''); paintBlockedBar(''); paintSinMiBar(''); });
  window.addEventListener('nexo:mute', _paintMute);
  window.addEventListener('nexo:block', _paintBlock); // bloqueo (24-11)
  window.addEventListener('nexo:sinmi', _paintBlock); // F-90
}
