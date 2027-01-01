/**
 * NEXO — Dibujar los mensajes del chat (sacado de main.js en la ronda 2752, sin cambios en su código): burbuja de cada
 * mensaje (texto, foto, vídeo, audio, ubicación, archivo, contacto), estados ✓/✓✓, historial por páginas, progreso
 * de archivos que llegan y guardar el estado de cada mensaje. Lo que usa del resto de la app se lo da main.js.
 */
import { corta } from './corta.js'; // F-167
import { internoRecibido } from '../core/interno.js'; import { rndId } from '../core/rnd_id.js'; // 3247: ids con crypto.getRandomValues
import { bigTickCap, bigTicksSetApply } from './big_ticks.js';
import { _b64ToBlob, _vidNoDisp } from './video_tools.js';
import { _buildFileCard, _ensureVideoThumb, _openFullscreenMedia } from './file_card.js';
import { registerViewerSource } from './media_swipe.js';   // 3159: deslizar entre las fotos y vídeos del chat en el visor
import { _canUpgradeStatus, _chatKind, _getCurrentContactId, _getDomMessageStatus, _normId } from './chat_format.js';
import { _clearMessageContainer } from './chat_nav.js';
import { idEnPantalla, anotaDibujado } from '../core/id_autor.js'; import { rxGuarda, rxFallo } from './rx_disco.js'; import { _editedMark, _lateMark, _fillTextBubble, _renderReactions, _renderedMessageIds, _replyQuoteEl, _validRp } from './chat_actions.js';
import { starMark } from './chat_star.js'; // 3219: la estrellita de un mensaje destacado
import { _fmtTime } from './file_tools.js';
import { _msgContactMap } from './chat_state.js';
import { _objectURLRegistry } from './media_limits.js';
import { _renderContactCard } from './share_contacts.js';
import { _renderCobroCard } from './cobro.js';
import { renderPollCard } from './poll.js';
import { haptic } from './haptics.js'; // 3131: tick al cambiar la velocidad de una nota de voz
import { _renderE2EBanner } from './e2e_banner.js';
import { _setHdBadge } from './video_send.js';
import { isGroupId } from './groups.js';
import { personAvatar } from './person_avatar.js';
import { _renderOnceBubble } from './once_bubble.js';   // #94 «ver una vez» (foto y, desde la 3163, vídeo)
import { vaultAppendMessage, vaultChatUnreadable, vaultHydrateAttachments, vaultLoadFile, vaultLoadMessages, vaultLoadRecent, vaultUpdateMessageStatus } from '../vault/vault_manager.js';
import { _showInfoToast } from './ui_bits.js';
import { t } from './i18n.js';
import { dudaDe, dudaFuera } from './hist_duda.js'; // SEG-F
import { pintaQuitado } from './tope_chat.js'; import { reparaLeidos } from './leidos_repite.js'; import { alVerlo, vigilaVisto } from './visto_archivo.js'; import { isUnheard, loadHeard, markHeard } from './voice_heard.js'; // dueño 23-11: notas de voz recibidas sin escuchar
import { chatLayoutNow, chatLayoutSchedule, chatLayoutHold } from './chat_layout.js'; // 28-11 (dueño): separadores de día y burbujas juntas (solo pantalla)
import { armEnvio, envioProgress, setEnvioLayout } from './envio_estado.js'; // dueño 07-12: el envio en vez de «Reintentar»
import { paintRejected } from './group_reject.js'; // dueño 05-12: «No se entregó» en grupos de solo administradores
import { _locMapOk } from '../vault/vault_shared.js'; // 3201: la miniatura del mapa de una ubicación (solo imagen en base64)
import { horaBurbuja } from './cita_audio.js'; // F-198


export var _renderedMessageCount = 0;

// Ronda 2781 (informe del dueño): una sola nota de voz suena a la vez, y el audio que está sonando se PARA al empezar a
// grabar otra o al entrar/empezar una llamada o videollamada. _curVoiceStop guarda la función de pausa del reproductor
// que suena ahora; _stopVoicePlayback la llama. voice.js la usa por window.__nexoStopVoice; las llamadas, por el evento
// 'nexo:call' (calls.js lo emite en 'calling'/'ringing'/'active').
var _curVoiceStop = null;
export function oyendoNota() { return !!_curVoiceStop; }
// 2977 (pedido del dueño 09-11): notas de voz SEGUIDAS se reproducen una tras otra (como WhatsApp). Al terminar una, si la
// burbuja siguiente del chat también es una nota de voz, arranca sola (un toque en ⏸ la para, como siempre). Un texto, una
// foto o cualquier otra cosa en medio corta la cadena.

// 3131 (dueño 15-11): velocidad de las notas de voz (1×, 1.5×, 2×), una para todas y recordada (como WhatsApp)
var VOICE_RATES = [1, 1.5, 2], VOICE_RATE_KEY = 'nexo_voice_rate';
function _voiceRate() { try { var v = Number(localStorage.getItem(VOICE_RATE_KEY)); return VOICE_RATES.indexOf(v) >= 0 ? v : 1; } catch (e) { return 1; } }
function _rateLabel(v) { return String(v) + '×'; }
function _setVoiceRate(v) {
  try { localStorage.setItem(VOICE_RATE_KEY, String(v)); } catch (e) {}
  try { Array.prototype.forEach.call(document.querySelectorAll('.vn-rate'), function(b) { b.textContent = _rateLabel(v); }); } catch (e) {}
  try { window.dispatchEvent(new CustomEvent('nexo:voiceRate', { detail: { rate: v } })); } catch (e) {}
}

export function _nextVoiceButton(fromEl) {
  var m = (fromEl && typeof fromEl.closest === 'function') ? fromEl.closest('.message') : null;
  var el = m ? m.nextElementSibling : null;
  while (el && !(el.classList && el.classList.contains('message'))) el = el.nextElementSibling;
  return el ? el.querySelector('button[id^="audio"][id$="_play"]') : null;
}
function _playNextVoice(fromEl) {
  var btn = _nextVoiceButton(fromEl);
  if (!btn) return false;
  setTimeout(function() { try { if (btn.isConnected !== false) btn.click(); } catch (e) {} }, 350);
  return true;
}
export function _stopVoicePlayback() {
  try { if (typeof window !== 'undefined') window.__nexoVoiceStops = (window.__nexoVoiceStops || 0) + 1; } catch (e) {} // observable para pruebas
  var f = _curVoiceStop; _curVoiceStop = null;
  if (typeof f === 'function') { try { f(); } catch (e) {} }
}
if (typeof window !== 'undefined') {
  window.__nexoStopVoice = _stopVoicePlayback;
  window.addEventListener('nexo:call', function (e) {
    var st = e && e.detail;
    if (st && (st.state === 'calling' || st.state === 'ringing' || st.state === 'active')) _stopVoicePlayback();
  });
}

export function _getContactStorageKey() {
  var contactId = 'default';
  try {
    if (window.NEXO.app && window.NEXO.app.activeContact) {
      contactId = window.NEXO.app.activeContact.nexoId || window.NEXO.app.activeContact.id;
    } else if (window.NEXO.app && window.NEXO.app.bleInterface && window.NEXO.app.bleInterface.activeChatDeviceId) {
      contactId = window.NEXO.app.bleInterface.activeChatDeviceId;
    }
  } catch (e) {}
  return 'nexo_messages' + contactId;
}

export function _saveMessageToStorage(msg, contactId) {
  try {
    if (!msg) return;
    var msgId = msg.msgId || msg.messageId || msg.id || ('msg' + Date.now() + '' + rndId(5));
    msg.msgId = msgId;
    msg.messageId = msgId;
    if (!contactId) {
      if (msg._own) {
        contactId = msg.contactNexoId || msg.contactId || null;
      } else {
        contactId = msg.groupId || msg.senderNexoId || msg.from || msg.sender || null;
      }
    }
    if (contactId) {
      rxGuarda(contactId, msg, vaultAppendMessage(contactId, msg)); // S-29: quien confirma (✓✓) espera al disco
    }
  } catch (e) {
    console.warn('[MAIN] _saveMessageToStorage error:', e);
  }
}

export function _updateMessageStorageStatus(messageId, status, contactId) {
  try {
    if (!messageId || !status) return;
    if (!contactId) {
      contactId = _msgContactMap[messageId] || _getCurrentContactId();
    }
    // FIX v9.9.26: sin contacto (chat cerrado o app reiniciada) vaultUpdateMessageStatus busca el
    // mensaje en todos los contactos; antes se descartaba el 'entregado'/'leído'.
    vaultUpdateMessageStatus(contactId || null, messageId, status).catch(function(e) {});
  } catch (e) {
    console.warn('[MAIN] _updateMessageStorageStatus error:', e);
  }
}

export var HISTORY_PAGE = 60;
function _layoutSoltar() { try { chatLayoutHold(false); } catch (e) {} }

var _bulkOlder = false;
export var _olderMessages = [], _olderContactId = null, _loadingOlder = false, _suppressAutoScroll = false, _olderArmed = false;

// Al acercarse arriba del todo se dibujan los 60 anteriores sin que la vista salte
export function _bindOlderMessagesScroll() {
  var mc = document.getElementById('messages-container');
  if (!mc || mc._olderBound) return;
  mc._olderBound = true;
  mc.addEventListener('scroll', function() {
    // 02-12 (dueño: «al deslizar rápido hacia atrás a veces regresa al último mensaje»): si el usuario se alejó del final, lo que
    // llega o termina de cargar (un mensaje, una foto que acaba de dibujarse, lo de arriba al subir) ya no lo baja de golpe.
    mc._nxAway = (mc.scrollHeight - mc.scrollTop - mc.clientHeight) > 300;
    // Solo cuando el usuario sube (no por el scroll inicial, con el chat aún arriba del todo)
    if (_olderArmed && mc.scrollTop < 150 && _olderMessages.length && !_loadingOlder) _loadOlderMessages();
  }, { passive: true });
}

// PLAN_CAPACIDAD §1 (06-12): para SALTAR a un mensaje muy viejo (destacado, fijado, búsqueda) se pinta de una vez todo lo anterior
// hasta él (más media página de contexto) en lugar de tanda a tanda: con miles de mensajes, cada tanda volvía a recorrer el chat entero
// (maquetación y separadores) y el salto tardaba minutos. Devuelve true si el mensaje estaba entre los anteriores.
export async function _loadOlderUntil(msgId) {
  var idx = -1;
  for (var i = _olderMessages.length - 1; i >= 0; i--) { var m = _olderMessages[i]; if (m && (m.msgId || m.messageId) === msgId) { idx = i; break; } }
  if (idx < 0) return false;
  await _loadOlderMessages(_olderMessages.length - Math.max(0, idx - (HISTORY_PAGE >> 1)));
  return true;
}

export async function _loadOlderMessages(count) {
  var mc = document.getElementById('messages-container');
  var cid = _getCurrentContactId();
  if (!mc || !cid || cid !== _olderContactId) return;
  _loadingOlder = true;
  try {
    var batch = _olderMessages.splice(Math.max(0, _olderMessages.length - (count > 0 ? count : HISTORY_PAGE)));
    var h0 = mc.scrollHeight, t0 = mc.scrollTop, end = batch.length, tandas = end > HISTORY_PAGE;
    // L6 F30 / P-32b (16-12): un salto a un mensaje muy viejo ya no pinta miles de burbujas en un solo bloqueo: tandas de HISTORY_PAGE
    // (de la más nueva a la más vieja), cediendo el hilo entre una y otra; el recorrido del chat (separadores/bloques) se hace UNA vez al final
    if (tandas) chatLayoutHold(true);
    try {
      while (end > 0) {
        var from = Math.max(0, end - HISTORY_PAGE);
        var part = await vaultHydrateAttachments(batch.slice(from, end), { preferHd: true, thumbs: true });
        if (_getCurrentContactId() !== cid) return;
        _suppressAutoScroll = true; _bulkOlder = true;
        try { for (var i = part.length - 1; i >= 0; i--) { if (isGroupId(cid)) part[i].groupId = cid; _renderMessage(part[i], true); } } finally { _bulkOlder = false; }
        _suppressAutoScroll = false;
        end = from;
        if (end > 0) { mc.scrollTop = t0 + (mc.scrollHeight - h0); await new Promise(function(res) { setTimeout(res, 0); }); if (_getCurrentContactId() !== cid) return; }
      }
    } finally { if (tandas) _layoutSoltar(); }
    if (!tandas) chatLayoutNow(); // 28-11: los separadores de día de lo que se agregó arriba, ANTES de medir (si no, la vista salta); con tandas ya lo hizo el soltar
    mc.scrollTop = t0 + (mc.scrollHeight - h0);
  } catch (e) {
    _suppressAutoScroll = false;
    console.warn('[MAIN] Error cargando mensajes anteriores:', e && e.message);
  } finally { _loadingOlder = false; }
}

// Pintar una tanda ya hidratada (normaliza id y, en grupo, el groupId). _renderMessage deduplica por msgId.
async function _paintHydrated(contactId, list) {
  var hydrated = await vaultHydrateAttachments(list, { preferHd: true, thumbs: true });
  if (_normId(_getCurrentContactId()) !== _normId(contactId)) return false;
  hydrated.forEach(function(msg) {
    var mid = msg.msgId || msg.messageId || msg.id || ('msg' + (msg.timestamp || Date.now()));
    msg.msgId = mid; msg.messageId = mid;
    if (isGroupId(contactId)) msg.groupId = contactId; // ronda 2758: historial de un grupo
    _renderMessage(msg, true);
  });
  return true;
}
export async function _loadPersistedMessages() {
  try {
    _clearMessageContainer();
    var contactId = _getCurrentContactId();
    if (!contactId) return;
    _olderArmed = false;
    var mcA = document.getElementById('messages-container'); if (mcA) mcA._nxAway = false; // 02-12: al abrir, se empieza por el final
    _olderMessages = [];
    _olderContactId = contactId;
    // #dueño 02-11 (fluidez «los chats tardan más al crecer»): pintar al INSTANTE con la COLA pequeña (archivo
    // de cola, rápido), y cargar el historial completo PEREZOSAMENTE (para subir a ver anteriores) sin bloquear
    // la apertura. v9.9.34: la interfaz ya solo dibuja los últimos HISTORY_PAGE; esto evita además leer+parsear el
    // archivo entero (hasta 2000 msg) en frío.
    var recent = await vaultLoadRecent(contactId, HISTORY_PAGE);
    if (_normId(_getCurrentContactId()) !== _normId(contactId)) return;
    var painted = false;
    if (recent && recent.length) {
      painted = await _paintHydrated(contactId, recent.slice(-HISTORY_PAGE));
      if (painted) _renderE2EBanner();
    }
    // Historial completo en segundo plano: arma los «anteriores» y, si no había cola (historial viejo), pinta ahora.
    _loadFullHistory(contactId, painted);
  } catch (e) {
    console.warn('[MAIN] _loadPersistedMessages error:', e);
  }
}
// Carga perezosa del historial completo: el archivo completo es la fuente de verdad (lo usa subir-a-ver-anteriores,
// buscar y el envío). Se repinta la última página (deduplicada por msgId → no duplica) por si la cola iba algo atrás.
async function _loadFullHistory(contactId, alreadyPainted) {
  try {
    var all = await reparaLeidos(contactId, await vaultLoadMessages(contactId)); // F-223
    if (_normId(_getCurrentContactId()) !== _normId(contactId)) return;
    // A2 (07-12): historial que aún no se pudo leer del teléfono: se dice (no es un chat vacío); al poder leerlo se repinta solo
    if (vaultChatUnreadable(contactId)) _showInfoToast(t('chat_unreadable', 'Aún no se pudo leer el historial de este chat. No se borró nada: se vuelve a intentar solo.'), 5000);
    _olderMessages = all.slice(0, Math.max(0, all.length - HISTORY_PAGE));
    _olderContactId = contactId;
    var ok = await _paintHydrated(contactId, all.slice(-HISTORY_PAGE)); // deduplicado si ya se pintó la cola
    if (!ok) return;
    if (!alreadyPainted) _renderE2EBanner();
    _bindOlderMessagesScroll();
    // Armar la carga de anteriores cuando el chat ya está abajo (tras el scroll inicial)
    setTimeout(function() { _olderArmed = true; }, 600);
    window.dispatchEvent(new CustomEvent('nexo:chat:historial', { detail: { contactId: contactId } })); // F-105
  } catch (e) {
    console.warn('[MAIN] _loadFullHistory error:', e);
  }
}

// v9.9.34: un solo ajuste de scroll por fotograma (leer scrollHeight recalcula la maquetación de todo
// el chat; antes se hacía una vez por mensaje dibujado)
export var _scrollPending = false;

export function _scheduleScrollToBottom(force) {
  var mc0 = document.getElementById('messages-container');
  if (mc0 && mc0._nxAway && !force) return; // 02-12: el usuario está leyendo más arriba
  if (mc0 && force) mc0._nxAway = false;
  if (_scrollPending) return;
  _scrollPending = true;
  requestAnimationFrame(function() {
    _scrollPending = false;
    var mc = document.getElementById('messages-container');
    if (mc) mc.scrollTop = mc.scrollHeight;
  });
}

// Prueba destructiva 3247 (zona 2): un vídeo-archivo o un audio con base64 roto lanzaba en atob DENTRO del pintado; el id ya estaba
// marcado como dibujado → la burbuja no salía nunca (ni al reintentar). Ahora: blob URL o null, y en su lugar un aviso en la burbuja.
function _b64BlobUrl(payload, mime) {
  try {
    var chars = atob(String(payload || ''));
    var bytes = new Uint8Array(chars.length);
    for (var i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
    var u = URL.createObjectURL(new Blob([bytes], { type: mime }));
    _objectURLRegistry.push(u);
    return u;
  } catch (e) { console.warn('[MAIN] adjunto con datos dañados:', (e && e.message) || e); return null; }
}
function _brokenMediaNote(el) {
  var d = document.createElement('div');
  d.className = 'nx-media-broken';
  d.style.cssText = 'padding:8px 12px;opacity:0.8;font-size:13px;';
  d.textContent = '⚠️ ' + t('media_file_open_fail_a', 'Archivo: no se pudo abrir (') + 'base64)';
  el.appendChild(d);
}
export function _renderMessage(msg, skipSave) {
  try {
    if (!msg) return;
    var msgIdDedup = msg.msgId || msg.messageId || msg.id || '';
    if (msg.hidden || internoRecibido(msg)) return; // F-209: tampoco lo interno ya guardado; v9.9.45: acciones del chat (eliminar para todos) guardadas para reenviarse
    // Ronda 2758: las copias propias de acciones y de mensajes de grupo tampoco (guardadas antes sin la marca)
    if (msg._own && typeof msg.content === 'string' && /^\{"type":"nexo_(act|grp)"/.test(msg.content)) return;
    // SEG-M5b: lo de otro chat se guarda sin marcar su id como dibujado en este; y si en este el id ya es de otro, va con el suyo de aquí
    var rCid = msg._own ? '' : _normId(msg.groupId || msg.senderNexoId || msg.from || msg.sender || ''), rAct = _normId(_getCurrentContactId() || '');
    if (!rCid && !msg._own && !skipSave) return; // F-209: recibido sin autor: se pintaba en el chat abierto, fuera de quien fuera
    if (rCid && rCid !== rAct) { if (!skipSave) _saveMessageToStorage(msg); return; }
    if (msgIdDedup && !msg._own && !skipSave) msgIdDedup = idEnPantalla(msg, msgIdDedup, rCid);
    if (msgIdDedup && _renderedMessageIds.has(msgIdDedup)) {
      // Fase D (2972): la burbuja de un marcador de cita («esperando el archivo») se reemplaza cuando llega el archivo de verdad
      var citaCard = (msg.attachmentPayload || (typeof msg.content === 'string' && msg.content.indexOf('"cita"') < 0)) ? document.querySelector('.message[data-msg-id="' + msgIdDedup + '"] .file-attachment[data-cita="1"]') : null;
      if (!citaCard && dudaFuera(msg, msgIdDedup, skipSave)) _renderedMessageIds.delete(msgIdDedup); // SEG-F
      else if (citaCard) { var oldBubble = citaCard.closest('.message'); if (oldBubble) oldBubble.remove(); _renderedMessageIds.delete(msgIdDedup); }
      else {
        if (msg.status) _updateMessageStatus(msgIdDedup, msg.status);
        // S1 (ble_sync.js): la sincronía lo pidió porque NO está guardado (se perdió con la app abierta): se guarda aunque ya se dibujó
        try { var saS = window.bleInterface && window.bleInterface.ackSystem; if (!skipSave && !msg._own && (rxFallo(msgIdDedup, null, msg.senderNexoId || rCid) || (saS && saS.syncPlaceIncoming && saS.syncPlaceIncoming(msgIdDedup)))) _saveMessageToStorage(msg); } catch (e) {}
        return;
      }
    }
    if (msgIdDedup) { _renderedMessageIds.add(msgIdDedup); anotaDibujado(msg, msgIdDedup); }

    if (msg.type === 'ack' || msg.ackType || (msg.content && typeof msg.content === 'string' && msg.content.indexOf('"type":"ack"') !== -1)) {
      console.warn('[MAIN] ACK filtrado en renderMessage:', msg.msgId || msg.messageId || msg.id || '');
      return;
    }
    if (!msg._own && !rAct) { if (!skipSave) _saveMessageToStorage(msg); return; } // (lo de otro chat, arriba)
    var container = document.getElementById('messages-container');
    if (!container) { if (!skipSave) _saveMessageToStorage(msg); return; } // 02-12: sin contenedor tampoco se pierde
    var msgId = msg.msgId || msg.messageId || msg.id || '';
    if (!msgId) {
      msgId = 'msg' + (msg.timestamp || Date.now()) + '' + rndId(5);
      msg.msgId = msgId;
      msg.messageId = msgId;
    }
    // PLAN_CAPACIDAD §1 (06-12): al pintar una tanda de ANTERIORES (del almacén, sin repetidos y ya filtrados por _renderedMessageIds)
    // no se busca la burbuja en todo el documento: con miles pintadas, esa búsqueda por cada mensaje hacía el salto cuadrático
    var existing = msgIdDedup && _bulkOlder ? null : document.querySelector('[data-msg-id="' + msgId + '"]');
    if (existing) {
      if (msg.status) {
        _updateMessageStatus(msgId, msg.status);
        if (!skipSave) _updateMessageStorageStatus(msgId, msg.status);
      }
      return;
    }
    // 02-12 (dueño: «aparece en la lista de chats pero al abrir el chat no está»): se GUARDA ANTES de pintar. Antes se guardaba al
    // final; un error al dibujar la burbuja (atrapado abajo) dejaba el mensaje sin guardar, con su vista previa en la lista, y su id
    // ya marcado como dibujado hacía descartar cualquier reenvío. Lo que llega no puede depender de que se pinte bien (chatpinta.js).
    if (!skipSave) _saveMessageToStorage(msg);
    var attachment = null;
    if (msg.attachmentType && msg.attachmentPayload) {
      attachment = {
        type: msg.attachmentType,
        payload: msg.attachmentPayload,
        meta: msg.attachmentMeta || {}
      };
    } else if (msg.content && msg.content.indexOf('"attachmentType"') > -1) {
      try {
        var parsed = JSON.parse(msg.content);
        if (parsed && parsed.type === 'attachment' && parsed.attachmentType) {
          attachment = {
            type: parsed.attachmentType,
            payload: parsed.payload,
            meta: parsed.meta || {}
          };
        }
      } catch (e) {}
    }
    // #94: un «ver una vez» ya abierto (onceSeen) perdió payload y content; se reconstruye el adjunto desde el tipo +
    // meta.once para que la burbuja muestre «Abierta» al reabrir el chat (y nunca vuelva a mostrar el medio).
    if (!attachment && msg.attachmentType && msg.attachmentMeta && msg.attachmentMeta.once) {
      attachment = { type: msg.attachmentType, payload: msg.attachmentPayload || null, meta: msg.attachmentMeta };
    }
    if (!attachment && msg.attQuitado) attachment = { type: msg.attachmentType || 'file', payload: null, meta: msg.attachmentMeta || {} }; // D-13
    if (msg.deleted) attachment = null;
    // FIX v9.9.28: antes se descartaba un mensaje recibido si su texto era igual a uno de los 5 últimos
    // ("ok", "si", "hola"...): no se veía aunque el otro recibía ✓✓. Los duplicados reales ya se
    // filtran por id (_renderedMessageIds y data-msg-id).
    var div = document.createElement('div');
    var isOwn = !!msg._own;
    div.className = 'message ' + (isOwn ? 'own' : 'other');
    if (isOwn) div.classList.add('status-' + (msg.status || 'pending'));
    div.dataset.msgId = msgId;
    if (!isOwn && dudaDe(msg)) div.dataset.nxUnv = dudaDe(msg); // SEG-F: del historial y sin comprobar: los avisos de serie los pone chat_layout.js
    div.dataset.timestamp = msg.timestamp || Date.now();
    div.dataset.seq = (typeof msg.seq === 'number') ? msg.seq : 0;
    // 28-11 (dueño, burbujas juntas): de quién es (en un grupo, cada miembro; en 1-a-1 basta propio/del otro)
    div.dataset.nxFrom = isOwn ? 'me' : (isGroupId(_getCurrentContactId()) ? _normId(msg.senderNexoId || '') : 'peer');
    var contentDiv = document.createElement('div');
    contentDiv.className = 'msg-content';
    contentDiv.style.borderRadius = '12px';
    contentDiv.style.overflow = 'hidden';
    if (attachment) {
      if (msg.attQuitado) pintaQuitado(contentDiv, msg);
      else if (attachment.meta && attachment.meta.once) {
        _renderOnceBubble(contentDiv, msg, attachment, isOwn);
      } else if (attachment.type === 'video' && attachment.meta && (attachment.meta.gifv || /;\s*gifv/i.test(String(attachment.meta.mime || ''))) && typeof attachment.payload === 'string' && attachment.payload.length > 100) {
        // M3 (paquete multimedia): el GIF del teclado hecho vídeo se ve como un GIF: en bucle, mudo, sin controles ni miniatura. La marca va
        // en el tipo («video/webm;gifv»): los trozos por Bluetooth solo llevan algunos campos de meta y el tipo es uno de ellos
        var gv = document.createElement('video');
        gv.className = 'gifv';
        gv.muted = true; gv.defaultMuted = true; gv.loop = true; gv.autoplay = true; gv.playsInline = true;
        gv.setAttribute('muted', ''); gv.setAttribute('playsinline', ''); gv.setAttribute('loop', ''); gv.setAttribute('autoplay', '');
        gv.style.cssText = 'max-width:220px;max-height:280px;display:block;border-radius:8px;';
        var gvMime = (attachment.meta.mime && String(attachment.meta.mime).indexOf('video/') === 0) ? String(attachment.meta.mime).split(';')[0] : 'video/' + (attachment.meta.format || 'webm');
        try { var gvUrl = URL.createObjectURL(_b64ToBlob(attachment.payload, gvMime)); _objectURLRegistry.push(gvUrl); gv.src = gvUrl; } catch (gvErr) { console.warn('[VIDEO] GIF hecho vídeo: ' + (gvErr && gvErr.message)); }
        try { var gvP = gv.play(); if (gvP && gvP.catch) gvP.catch(function() {}); } catch (e) {}
        contentDiv.appendChild(gv); vigilaVisto(gv, msg);
      } else if (attachment.type === 'image') {
        var img = document.createElement('img');
        var _thumbOnly = !!(attachment.meta && attachment.meta.thumbOnly && attachment.meta.fullRef);
        // 2987: con miniatura (chat recién abierto) la burbuja muestra la miniatura y el original se baja al tocarla
        img.src = 'data:image/' + (_thumbOnly ? 'jpeg' : (attachment.meta.format || 'jpeg')) + ';base64,' + attachment.payload;
        img.style.maxWidth = '220px';
        img.style.maxHeight = '280px';
        img.style.display = 'block';
        img.style.cursor = 'pointer'; img.alt = t('photo_see', 'Ver foto'); img.setAttribute('role', 'button'); img.setAttribute('aria-label', img.alt);
        img.dataset.fullscreenSrc = img.src;
        img.dataset.fullscreenType = 'image';
        if (_thumbOnly) img.dataset.fullRef = attachment.meta.fullRef;
        // 3159: la foto para el visor, la MISMA para el toque y para deslizar entre fotos dentro del visor (media_swipe.js): con
        // solo la miniatura, el original se lee al pedirlo (una vez; quien la pida mientras se lee espera a esa lectura)
        var imgWait = null;
        var imgSrc = function(cb) {
          if (!img.dataset.fullRef || img.dataset.fullLoaded) { cb(img.dataset.fullscreenSrc); return; }
          if (imgWait) { imgWait.push(cb); return; }
          imgWait = [cb]; img.dataset.fullLoading = '1'; img.style.opacity = '0.6';
          var fin = function() {
            img.style.opacity = ''; delete img.dataset.fullLoading;
            var w = imgWait || []; imgWait = null;
            w.forEach(function(f) { f(img.dataset.fullscreenSrc); });   // sin el original (borrado) queda la miniatura
          };
          vaultLoadFile(img.dataset.fullRef).then(function(b64) {
            if (b64) { img.dataset.fullscreenSrc = 'data:image/' + (attachment.meta.format || 'jpeg') + ';base64,' + b64; img.dataset.fullLoaded = '1'; }
            fin();
          }).catch(fin);
        };
        registerViewerSource(img, 'image', imgSrc);
        img.onclick = function(e) {
          e.stopPropagation();
          if (img.dataset.fullLoading) return;
          imgSrc(function(s) { _openFullscreenMedia(s, 'image', false, img); });
        };
        img.onload = function() { _scheduleScrollToBottom(); }; // 02-12: antes bajaba siempre (también al subir y cargar fotos de arriba)
        contentDiv.appendChild(img); vigilaVisto(img, msg); // D-13
      } else if (attachment.type === 'video') {
        // v9.9.32: la burbuja NO crea un reproductor <video> (en Android cada uno retiene un
        // decodificador de hardware y tras el primero el visor ya no podía reproducir). Muestra la
        // miniatura; el reproductor solo existe en el visor y se libera al cerrarlo.
        var videoWrapper = document.createElement('div');
        videoWrapper.className = 'video-attachment';
        videoWrapper.style.cssText = 'position:relative;width:220px;min-height:124px;max-height:280px;overflow:hidden;background:#111;cursor:pointer;';
        var vFmt = attachment.meta.format || 'webm';
        var vMime = (attachment.meta.mime && attachment.meta.mime.indexOf('video/') === 0) ? attachment.meta.mime.split(';')[0] : 'video/' + vFmt;
        var vSrc = msg.attachmentDisplayUrl || '';
        var _lazyVid = !!(attachment.meta && attachment.meta.lazyRef);   // 2988: el vídeo no se leyó al abrir el chat; se carga al tocar
        if (!vSrc && !_lazyVid) {
          try { vSrc = URL.createObjectURL(_b64ToBlob(attachment.payload, vMime)); _objectURLRegistry.push(vSrc); } catch (vErr) { console.warn('[VIDEO] No se pudo preparar el vídeo:', vErr && vErr.message); }
        }
        videoWrapper.dataset.src = vSrc;
        videoWrapper.dataset.fullscreenSrc = vSrc;
        videoWrapper.dataset.fullscreenType = 'video';
        var thumbImg = document.createElement('img');
        thumbImg.className = 'video-thumb';
        thumbImg.alt = '';
        thumbImg.style.cssText = 'width:100%;height:auto;max-height:280px;display:block;';
        if (attachment.meta.thumb) thumbImg.src = 'data:image/jpeg;base64,' + attachment.meta.thumb;
        else {
          thumbImg.style.display = 'none';
          // Sin miniatura (vídeo antiguo o previa fallida): se saca una aquí, una sola vez, y se guarda
          _ensureVideoThumb(msg, attachment, vSrc, thumbImg);
        }
        var playOverlay = document.createElement('div');
        playOverlay.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.25);pointer-events:none;';
        playOverlay.innerHTML = '<svg viewBox="0 0 24 24" width="44" height="44" fill="#fff" style="opacity:0.95;"><path d="M8 5v14l11-7z"/></svg>';
        videoWrapper.appendChild(thumbImg);
        videoWrapper.appendChild(playOverlay);
        // v9.9.30: estado del HD (propio: hdStatus; recibido: previa o HD)
        var hdText = msg._own
          ? (msg.hdStatus === 'sent' ? 'HD ✓' : (msg.hdStatus ? t('chat_hd_waiting', 'HD en espera') : ''))
          : (attachment.meta.hd ? 'HD' : (attachment.meta.preview ? t('chat_hd_preview', 'Previa · HD en camino') : ''));
        if (hdText) {
          var hdBadge = document.createElement('span');
          hdBadge.className = 'hd-badge';
          hdBadge.style.cssText = 'position:absolute;top:6px;left:6px;padding:2px 6px;border-radius:8px;background:rgba(0,0,0,0.6);color:#fff;font-size:11px;pointer-events:none;';
          hdBadge.textContent = hdText;
          videoWrapper.appendChild(hdBadge);
        }
        if (_lazyVid) videoWrapper.dataset.lazyRef = attachment.meta.lazyRef;
        // 3159: el vídeo para el visor, el MISMO para el toque y para deslizar dentro del visor: uno perezoso se lee al pedirlo
        // (una vez); dataset.src se lee al pedirlo porque el HD lo cambia (video_send.js)
        var vidWait = null;
        var vidSrc = function(cb) {
          if (!videoWrapper.dataset.lazyRef || videoWrapper.dataset.src) { cb(videoWrapper.dataset.src); return; }
          if (vidWait) { vidWait.push(cb); return; }
          vidWait = [cb]; videoWrapper.dataset.loading = '1'; videoWrapper.style.opacity = '0.6';
          var malV = videoWrapper.querySelector('.video-unavail'); if (malV) malV.remove(); // reintento: fuera el aviso de la vez anterior
          var fin = function() {
            videoWrapper.style.opacity = ''; delete videoWrapper.dataset.loading;
            var w = vidWait || []; vidWait = null;
            w.forEach(function(f) { f(videoWrapper.dataset.src || ''); });
          };
          vaultLoadFile(videoWrapper.dataset.lazyRef).then(function(b64) {
            if (!b64) { console.warn('[VIDEO] el vídeo ya no está en el teléfono'); _vidNoDisp(videoWrapper); }
            else {
              try {
                var u = URL.createObjectURL(_b64ToBlob(b64, vMime)); _objectURLRegistry.push(u);
                videoWrapper.dataset.src = u; videoWrapper.dataset.fullscreenSrc = u;
              } catch (vErr2) { console.warn('[VIDEO] No se pudo preparar el vídeo:', vErr2 && vErr2.message); }
            }
            fin();
          }).catch(function() { _vidNoDisp(videoWrapper); fin(); });
        };
        registerViewerSource(videoWrapper, 'video', vidSrc);
        videoWrapper.onclick = function(e) {
          e.stopPropagation();
          if (videoWrapper.dataset.loading) return;
          vidSrc(function(s) { if (s || !videoWrapper.dataset.lazyRef) _openFullscreenMedia(s, 'video', false, videoWrapper); });
        };
        contentDiv.appendChild(videoWrapper);
      } else if (attachment.type === 'file') {
        var fileMime = attachment.meta.mime || (String(attachment.meta.type || '').indexOf('/') > 0 ? attachment.meta.type : '');
        var fileType = fileMime.toLowerCase();
        var isImageFile = fileType.indexOf('image') === 0;
        var isVideoFile = fileType.indexOf('video') === 0;
        // Ronda 2756: un archivo grande (meta.big) no viene en el mensaje: siempre tarjeta
        if ((isImageFile || isVideoFile) && !attachment.meta.big && !attachment.meta.cita) {
          var mediaWrapper = document.createElement('div');
          mediaWrapper.style.cssText = 'position:relative;max-width:220px;max-height:280px;overflow:hidden;background:#000;cursor:pointer;';
          if (isImageFile) {
            var fimg = document.createElement('img');
            fimg.src = 'data:' + fileMime + ';base64,' + attachment.payload;
            fimg.style.cssText = 'width:100%;height:auto;max-height:280px;display:block;';
            fimg.dataset.fullscreenSrc = fimg.src;
            fimg.dataset.fullscreenType = 'image';
            mediaWrapper.appendChild(fimg); vigilaVisto(fimg, msg);
          } else {
            var fvideo = document.createElement('video');
            var fvSrc = _b64BlobUrl(attachment.payload, fileMime);
            if (!fvSrc) { _brokenMediaNote(mediaWrapper); fvSrc = ''; }
            fvideo.src = fvSrc;
            fvideo.style.cssText = 'width:100%;height:auto;max-height:280px;display:block;';
            fvideo.playsInline = true;
            fvideo.muted = true;
            fvideo.preload = 'metadata';
            fvideo.dataset.fullscreenSrc = fvSrc;
            fvideo.dataset.fullscreenType = 'video';
            var fplayOverlay = document.createElement('div');
            fplayOverlay.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.3);pointer-events:none;';
            fplayOverlay.innerHTML = '<svg viewBox="0 0 24 24" width="40" height="40" fill="#fff" style="opacity:0.9;"><path d="M8 5v14l11-7z"/></svg>';
            mediaWrapper.appendChild(fvideo);
            mediaWrapper.appendChild(fplayOverlay);
          }
          var fEl = isImageFile ? fimg : fvideo, fType = isImageFile ? 'image' : 'video';
          registerViewerSource(fEl, fType, function(cb) { cb(fEl.dataset.fullscreenSrc); });   // 3159: también al deslizar en el visor
          mediaWrapper.onclick = function(e) {
            e.stopPropagation();
            _openFullscreenMedia(fEl.dataset.fullscreenSrc, fType, false, fEl);
          };
          contentDiv.appendChild(mediaWrapper);
        } else {
          contentDiv.appendChild(_buildFileCard(msg, attachment, fileMime));
        }
      } else if (attachment.type === 'location') {
        var loc = attachment.meta;
        // Números siempre (vienen de otro teléfono y van dentro del HTML)
        var lat = Number(loc && loc.lat) || 0;
        var lng = Number(loc && loc.lng) || 0;
        var mapsUrl = 'https://www.google.com/maps/search/?api=1&query=' + lat + ',' + lng;
        var wazeUrl = 'https://waze.com/ul?ll=' + lat + ',' + lng + '&navigate=yes';
        // PRIVACIDAD (auditoría 03-11): NO cargar un mapa de un tercero al pintar la burbuja. El `<img>` a
        // static-maps.openstreetmap.de filtraba la ubicación recibida Y la IP del que mira a un servidor ajeno en
        // CADA render (sin tocar nada). Se muestra una previa LOCAL (degradado + pin + coords); el mapa real se abre
        // solo si el usuario toca Maps/Waze (decisión suya, a un servicio que él elige).
        // 3201 (dueño 17-11: miniatura del mapa al mandar la ubicación; eligió la opción A): si el mensaje trae la miniatura del mapa
        // (meta.map: la bajó UNA vez quien la mandó y viaja dentro del mensaje cifrado), se muestra en lugar del degradado, con el pin
        // y el crédito ya dibujados. Solo una imagen en base64 (_locMapOk: ni URL, ni SVG, ni HTML, ni gigante): pintar no pide nada
        // a ningún servidor. Va en un marco 16:9 fijo (contain): una imagen con otra forma no estira la burbuja.
        var locMap = (loc && _locMapOk(loc.map)) ? loc.map : '';
        var locHtml = '<div style="border-radius:12px;overflow:hidden;background:rgba(0,0,0,0.3);max-width:260px;' + (locMap ? 'width:260px;max-width:100%;' : '') + '">';
        if (locMap) {
          locHtml += '<div class="nx-loc-map-box" style="position:relative;width:100%;height:auto;aspect-ratio:16/9;background:#e9e5dc;overflow:hidden;"></div>';
        } else {
          locHtml += '<div style="position:relative;width:100%;height:120px;background:linear-gradient(135deg,#1a1a2e,#0f3460);overflow:hidden;">';
          locHtml += '<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;z-index:0;">';
          locHtml += '<svg viewBox="0 0 24 24" width="32" height="32" fill="#FF3B30"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>';
          locHtml += '<span style="font-size:11px;color:#aaa;">' + lat.toFixed(4) + ', ' + lng.toFixed(4) + '</span>';
          locHtml += '</div></div>';
        }
        locHtml += '<div style="padding:8px 12px;"><b>' + t('chat_location', 'Ubicación') + '</b> <span style="font-size:12px;opacity:0.7;">' + lat.toFixed(4) + ', ' + lng.toFixed(4) + '</span></div>';
        locHtml += '<div style="display:flex;gap:8px;padding:0 12px 10px;">';
        locHtml += '<a href="' + mapsUrl + '" target="_blank" style="flex:1;text-align:center;padding:6px;background:rgba(0,130,252,0.3);border-radius:6px;color:#fff;text-decoration:none;font-size:12px;">Maps</a>';
        locHtml += '<a href="' + wazeUrl + '" target="_blank" style="flex:1;text-align:center;padding:6px;background:rgba(107,78,255,0.3);border-radius:6px;color:#fff;text-decoration:none;font-size:12px;">Waze</a>';
        locHtml += '</div></div>';
        contentDiv.innerHTML = locHtml;
        var locBox = locMap ? contentDiv.querySelector('.nx-loc-map-box') : null;
        if (locBox) {
          var locImg = document.createElement('img');
          locImg.className = 'nx-loc-map';
          locImg.alt = t('chat_location', 'Ubicación');
          locImg.draggable = false;
          locImg.decoding = 'async';
          locImg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;max-width:none;max-height:none;border-radius:0;object-fit:contain;display:block;pointer-events:none;'; // (sin el tope de 220 px de las fotos)
          locImg.src = locMap;
          locBox.appendChild(locImg);
        }
      } else if (attachment.type === 'contact') {
        _renderContactCard(contentDiv, attachment.meta || {}, msg);
      } else if (attachment.type === 'poll') {
        renderPollCard(contentDiv, attachment.meta || {}, msg); // 3361: encuesta (poll.js)
      } else if (attachment.type === 'cobro') {
        _renderCobroCard(contentDiv, attachment.meta || {}, msg, msg._own ? '' : (msg.senderNexoId || (msg.groupId ? '' : _getCurrentContactId()) || '')); // 3135: quién lo pide (aviso si no está verificado)
      } else if (attachment.type === 'audio') {
        var dur = (attachment.meta && attachment.meta.duration) ? attachment.meta.duration : 0;
        var durStr = _fmtTime(dur);
        var audioId = 'audio' + String(msgId).replace(/[^A-Za-z0-9_.:-]/g, '_'); // auditoría 23-11 (I-X1): va en atributos id
        var fmt = (attachment.meta && attachment.meta.format) ? attachment.meta.format : 'webm';
        var mime = (attachment.meta && attachment.meta.mimeType) ? attachment.meta.mimeType : ('audio/' + fmt);
        // #dueño 06-11 (micrófono "dejó de funcionar"): en Android el <audio> suele rechazar un Blob tipado con el codec
        // completo («audio/webm;codecs=opus» → "no supported sources") aunque pueda reproducir el contenedor. Se usa solo
        // el CONTENEDOR (audio/webm, audio/mp4…) para el Blob, que es lo que el elemento sabe interpretar.
        var playMime = String(mime).split(';')[0].trim() || ('audio/' + fmt);
        var audioSrc = _b64BlobUrl(attachment.payload, playMime);
        var audioBroken = !audioSrc; if (audioBroken) audioSrc = '';
        // Dueño 23-11: (1) una BARRA con bolita para adelantar o regresar el audio arrastrando o tocando donde se quiera; la onda se pinta
        // hasta donde va (las barras ya no saltan al azar: su alto sale del id, igual siempre). (2) Las RECIBIDAS sin escuchar llevan el
        // botón y la bolita en cian y un punto junto al tiempo; al darle a reproducir pasan a escuchadas (voice_heard.js, solo aquí).
        var NBARS = 28, seed = 0;
        for (var si = 0; si < String(msgId).length; si++) seed = (seed * 31 + String(msgId).charCodeAt(si)) >>> 0;
        var audioHtml = '<div class="vn-wrap' + (isOwn ? ' vn-own' : '') + '" style="display:flex;align-items:center;gap:8px;padding:5px 4px 1px;box-sizing:border-box;width:284px;max-width:100%;" id="' + audioId + '_wrap">';
        audioHtml += '<button id="' + audioId + '_play" class="vn-play" style="width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,0.15);border:none;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0;">▶</button>';
        audioHtml += '<div style="flex:1;min-width:0;">';
        audioHtml += '<div id="' + audioId + '_seek" class="vn-seek" role="slider" style="position:relative;height:26px;display:flex;align-items:center;justify-content:space-between;gap:1px;touch-action:none;cursor:ew-resize;">';
        for (var w = 0; w < NBARS; w++) {
          seed = (seed * 1103515245 + 12345) >>> 0;
          var h = 4 + (seed % 17);
          audioHtml += '<div class="wave-bar" data-idx="' + w + '" style="flex:0 1 3px;min-width:1px;height:' + h + 'px;background:rgba(255,255,255,0.45);border-radius:1px;"></div>';
        }
        audioHtml += '<div class="vn-thumb" style="position:absolute;top:50%;left:0;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;pointer-events:none;"></div>';
        audioHtml += '</div>';
        audioHtml += '<div style="display:flex;align-items:center;gap:6px;margin-top:3px;"><span id="' + audioId + '_time" style="font-size:11px;color:rgba(255,255,255,0.7);white-space:nowrap;">00:00 / ' + durStr + '</span><span class="vn-dot" style="display:none;width:7px;height:7px;border-radius:50%;background:#00c8ff;"></span></div>';
        audioHtml += '</div>';
        // 3131 (dueño 15-11: «el botón de ×1.5 y ×2 para acelerar al escuchar un audio»): velocidad de las notas de voz
        audioHtml += '<button id="' + audioId + '_rate" class="vn-rate" style="position:relative;overflow:hidden;flex-shrink:0;min-width:44px;height:26px;padding:0 8px;border-radius:13px;background:rgba(255,255,255,0.18);border:none;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">' + _rateLabel(_voiceRate()) + '</button>';
        audioHtml += '</div>';
        contentDiv.innerHTML = audioHtml;
        if (audioBroken) _brokenMediaNote(contentDiv);
        var rxTs = msg.rxTs || msg.timestamp || msg.ts || Date.now();
        setTimeout(function() {
          var btn = document.getElementById(audioId + '_play');
          var timeEl = document.getElementById(audioId + '_time');
          var seekEl = document.getElementById(audioId + '_seek');
          var wrapEl = document.getElementById(audioId + '_wrap');
          if (!btn) return;
          var thumbEl = seekEl ? seekEl.querySelector('.vn-thumb') : null;
          var bars = seekEl ? seekEl.querySelectorAll('.wave-bar') : [];
          var audioEl = new Audio(audioSrc);
          var playing = false, dragging = false, dragPct = 0;
          // sin escuchar (solo lo recibido)
          var paintHeard = function(unheard) {
            if (!wrapEl) return;
            wrapEl.classList.toggle('vn-unheard', !!unheard);
            btn.style.background = unheard ? '#00c8ff' : 'rgba(255,255,255,0.15)';
            if (thumbEl) thumbEl.style.background = unheard ? '#00c8ff' : ''; // vacío = el de la burbuja (CSS .vn-thumb)
            var dot = wrapEl.querySelector('.vn-dot'); if (dot) dot.style.display = unheard ? 'inline-block' : 'none';
          };
          if (!isOwn) loadHeard().then(function() { paintHeard(isUnheard(msgId, rxTs)); });
          var totalSecs = function() { var d = audioEl.duration; return (isFinite(d) && d > 0) ? d : (Number(dur) || 0); };
          var setPct = function(p) {
            p = Math.max(0, Math.min(1, p || 0));
            if (thumbEl) thumbEl.style.left = (p * 100) + '%';
            var lim = p * bars.length;
            for (var b = 0; b < bars.length; b++) bars[b].style.background = b < lim ? 'var(--vn-played)' : 'rgba(255,255,255,0.45)';
          };
          function _updateTime() {
            if (!timeEl || !audioEl) return;
            var tot = totalSecs(), cur = dragging ? dragPct * tot : (audioEl.currentTime || 0);
            timeEl.textContent = _fmtTime(Math.floor(cur)) + ' / ' + durStr;
            if (!dragging) setPct(tot > 0 ? cur / tot : 0);
          }
          audioEl.addEventListener('timeupdate', _updateTime);
          function _pausePlayback() {
            playing = false;
            btn.innerHTML = '▶';
            if (audioEl) audioEl.pause();
            if (_curVoiceStop === _pausePlayback) _curVoiceStop = null;
          }
          function _stopPlayback() {
            _pausePlayback();
            if (audioEl) { try { audioEl.currentTime = 0; } catch (e0) {} }
            setPct(0);
            _updateTime();
          }
          // arrastrar o tocar la barra: la bolita va adonde está el dedo y, al soltar, el audio sigue desde ahí
          if (seekEl) {
            var pctAt = function(x) { var r = seekEl.getBoundingClientRect(); return r.width > 0 ? (x - r.left) / r.width : 0; };
            seekEl.addEventListener('pointerdown', function(e) {
              e.stopPropagation(); // no es deslizar para responder ni mantener pulsado
              dragging = true; dragPct = Math.max(0, Math.min(1, pctAt(e.clientX)));
              try { seekEl.setPointerCapture(e.pointerId); } catch (ec) {}
              setPct(dragPct); _updateTime();
            });
            seekEl.addEventListener('pointermove', function(e) {
              if (!dragging) return;
              e.stopPropagation();
              dragPct = Math.max(0, Math.min(1, pctAt(e.clientX)));
              setPct(dragPct); _updateTime();
            });
            var endDrag = function(e) {
              if (!dragging) return;
              if (e) e.stopPropagation();
              dragging = false;
              var tot = totalSecs();
              if (tot > 0) { try { audioEl.currentTime = Math.min(tot - 0.05, dragPct * tot); } catch (es) {} }
              setPct(dragPct); _updateTime();
            };
            seekEl.addEventListener('pointerup', endDrag);
            seekEl.addEventListener('pointercancel', endDrag);
            seekEl.addEventListener('click', function(e) { e.stopPropagation(); });
          }
          audioEl.onended = function() { _stopPlayback(); _playNextVoice(btn); }; // 2977: la siguiente nota de voz arranca sola
          audioEl.onerror = function(e) {
            console.log('[AUDIO] Error reproduciendo:', e);
            _stopPlayback();
            if (timeEl) timeEl.textContent = t('chat_error', 'Error');
          };
          var rateBtn = document.getElementById(audioId + '_rate');
          if (rateBtn) rateBtn.onclick = function(e) {
            e.stopPropagation();
            var next = VOICE_RATES[(VOICE_RATES.indexOf(_voiceRate()) + 1) % VOICE_RATES.length];
            _setVoiceRate(next);
            try { haptic('tick'); } catch (eh) {}
          };
          // Arreglos 3247 (zona 6): la escucha se quita sola cuando la nota de voz ya no está en pantalla (antes se acumulaba una por cada
          // nota pintada en toda la sesión)
          var onRate = function() {
            if (!audioEl.isConnected && !(btn && btn.isConnected)) { window.removeEventListener('nexo:voiceRate', onRate); return; }
            try { audioEl.playbackRate = _voiceRate(); } catch (er) {}
          };
          window.addEventListener('nexo:voiceRate', onRate);
          btn.onclick = function(e) {
            e.stopPropagation();
            if (!playing) {
              _stopVoicePlayback(); // para cualquier otra nota de voz que esté sonando
              onRate(); // 3131: a la velocidad elegida
              if (!isOwn) { markHeard(msgId); paintHeard(false); } // dueño 23-11: ya escuchada
              var oido = alVerlo(btn);
              audioEl.play().then(function() { oido();
                btn.innerHTML = '⏸';
                playing = true;
                _curVoiceStop = _pausePlayback;
              }).catch(function(err) {
                console.log('[AUDIO] Play error:', err.message);
                _stopPlayback();
              });
            } else {
              _pausePlayback();
            }
          };
        }, 0);
      }
    } else {
      _fillTextBubble(contentDiv, msg, isOwn);
      // 28-11 (dueño): un TEXTO simple se puede juntar con los de al lado (chat_layout.js); un eliminado, una respuesta citada, un
      // reenviado, un sticker, un emoji grande o una tarjeta de enlace, no
      var kTx = _chatKind(msg.content || msg.text || '');
      if (!msg.deleted && (!kTx || (kTx.type === 'nexo_txt' && !kTx.fw && !(kTx.rp && kTx.rp.id))) &&
          !contentDiv.querySelector('.msg-quote, .msg-forwarded, .emoji-jumbo, .msg-sticker, .nx-link-card, img, video, audio')) div.dataset.nxTxt = '1';
    }
    // Ronda 2758: en un grupo, quién lo escribió
    if (!isOwn && isGroupId(_getCurrentContactId())) {
      var who = document.createElement('div');
      who.className = 'msg-group-sender';
      who.style.cssText = 'font-size:12px;font-weight:600;color:#00c8ff;margin:0 0 2px 4px;';
      var gs = window.bleInterface && window.bleInterface.groups;
      who.textContent = gs ? gs.memberName(msg.senderNexoId) : (msg.senderName || '');
      // 3140 (dueño 16-11: «como mi pantalla de Contactos»): el círculo de color de quien escribió, a la izquierda de su nombre
      // (fuera de .msg-group-sender y de .msg-content, que las pruebas leen por su texto)
      var from = document.createElement('div');
      from.className = 'msg-group-from';
      if (msg.senderNexoId) { from.dataset.nx = String(msg.senderNexoId).toLowerCase(); from.setAttribute('role', 'button'); } // 27-11: tocarlo abre su tarjeta (member_card.js)
      var av = personAvatar(msg.senderNexoId, who.textContent, 22);
      av.classList.add('msg-group-av');
      from.appendChild(av);
      from.appendChild(who);
      div.appendChild(from);
    }
    // 3242 (dueño 18-11: «agregar un comentario al sacar una foto, subir una imagen y compartir un archivo»): el comentario va con el
    // adjunto (meta.caption) y se ve debajo, como texto (nunca HTML). En «ver una vez» no se muestra fuera de la vista única.
    if (attachment && attachment.meta && typeof attachment.meta.caption === 'string' && attachment.meta.caption.trim() && !attachment.meta.once) {
      var capEl = document.createElement('div');
      capEl.className = 'msg-caption';
      capEl.textContent = corta(attachment.meta.caption, 1000);
      contentDiv.appendChild(capEl);
    }
    // 27-11 (dueño): un adjunto que responde a un mensaje (nota de voz, foto, archivo…) lleva la cita arriba, como el texto
    if (attachment && attachment.meta && _validRp(attachment.meta.rp) && !attachment.meta.once) {
      var qA = _replyQuoteEl(attachment.meta.rp);
      qA.style.margin = '4px 4px 4px 4px';
      contentDiv.insertBefore(qA, contentDiv.firstChild);
    }
    div.appendChild(contentDiv);
    var metaDiv = document.createElement('div');
    metaDiv.className = 'msg-meta';
    var timeSpan = document.createElement('span');
    timeSpan.className = 'msg-time';
    timeSpan.textContent = horaBurbuja(msg.timestamp || Date.now());
    if (msg.starred && !msg.deleted) metaDiv.appendChild(starMark()); // 3219: destacado (antes de la hora, como WhatsApp)
    metaDiv.appendChild(timeSpan);
    if (msg.late && !msg.deleted && !isOwn) metaDiv.appendChild(_lateMark(msg.rxTs)); // F-11a: escrito a esta hora, llegó después
    if (msg.edited && !msg.deleted) metaDiv.appendChild(_editedMark()); // 3195: «Editado» (la misma marca que al editar en su sitio)
    if (isOwn) {
      var statusClass = 'status-pending', statusIcon = '○', st = msg.callSt || msg.status; // F-283: la línea de una llamada dice si llegó
      if (st === 'queued') { statusClass = 'status-queued'; statusIcon = '°'; }
      else if (st === 'sending') { statusClass = 'status-sending'; statusIcon = '○'; }
      // Palomitas como WhatsApp e IGUALES en todas las redes (BT/Wi-Fi/internet): el símbolo depende solo del estado,
      // no del transporte. Enviado una palomita; entregado y leído, dos (se distinguen por color en el CSS). Antes
      // 'entregado' era una sola (igual que 'enviado'): por Bluetooth, que suele quedarse en 'entregado', parecía
      // distinto que por internet (que llega a 'leído').
      else if (st === 'sent') { statusClass = 'status-sent'; statusIcon = '✓'; }
      else if (st === 'delivered') { statusClass = 'status-delivered'; statusIcon = '✓✓'; }
      else if (st === 'read') { statusClass = 'status-read'; statusIcon = '✓✓'; }
      else if (st === 'failed') { statusClass = 'status-failed'; statusIcon = '✕'; }
      var statusSpan = document.createElement('span');
      statusSpan.className = 'msg-status ' + statusClass;
      statusSpan.dataset.msgId = msgId;
      statusSpan.textContent = statusIcon;
      metaDiv.appendChild(statusSpan);
    }
    div.appendChild(metaDiv);
    if (isOwn && msg.rej) paintRejected(div);   // dueño 05-12: mensaje de grupo que no se aceptó (solo admins escriben)
    if (msg.reactions) _renderReactions(div, msg.reactions, isOwn);   // ronda 2783: reacciones (emoji) bajo la burbuja
    // v9.9.34: se busca la posición desde el final (un mensaje nuevo casi siempre va al final). Antes
    // se recorrían TODAS las burbujas por cada mensaje: abrir un chat de 400 mensajes = ~100.000
    // lecturas del DOM. Mismo orden: delante del primer mensaje posterior (los marcadores sin fecha se
    // ignoran).
    var msgTs = msg.timestamp || Date.now();
    var msgSeq = (typeof msg.seq === 'number') ? msg.seq : 0;
    var before = null;
    // Anterior a todo lo dibujado (cargar mensajes antiguos al subir): directamente al principio
    var firstReal = container.firstElementChild;
    while (firstReal && !(firstReal.dataset && firstReal.dataset.timestamp)) firstReal = firstReal.nextElementSibling;
    if (firstReal) {
      var fTs = parseInt(firstReal.dataset.timestamp, 10), fSeq = parseInt(firstReal.dataset.seq || '0', 10);
      if (msgTs < fTs || (msgTs === fTs && msgSeq < fSeq)) before = firstReal;
    }
    for (var child = before ? null : container.lastElementChild; child; child = child.previousElementSibling) {
      if (!child.dataset || !child.dataset.timestamp) continue;
      var childTs = parseInt(child.dataset.timestamp, 10);
      var childSeq = parseInt(child.dataset.seq || '0', 10);
      var childId = child.dataset.msgId || '';
      if (msgTs < childTs ||
          (msgTs === childTs && msgSeq < childSeq) ||
          (msgTs === childTs && msgSeq === childSeq && msgId.localeCompare(childId) < 0)) {
        before = child;
      } else break;
    }
    if (before) container.insertBefore(div, before);
    else container.appendChild(div);
    if (isOwn) _armRetry(div, _getCurrentContactId(), msgId, msg.status || 'pending');
    chatLayoutSchedule(); // 28-11: separadores de día y burbujas juntas (una vez por tanda)
    if (!_suppressAutoScroll) _scheduleScrollToBottom(isOwn && Date.now() - (Number(msg.timestamp) || 0) < 15000); // lo que YO acabo de mandar sí baja aunque esté arriba
    _renderedMessageCount++;
    // v9.9.31: antes cada 50 mensajes se revocaban TODAS las URL (vídeos/archivos visibles dejaban de
    // funcionar); se liberan al salir del chat
  } catch (e) {
    console.warn('[MAIN] _renderMessage error:', e);
    // 3247 (zona 2): no queda marcado como dibujado si no se pintó (un reenvío o reabrir el chat lo vuelve a intentar)
    try { var fid = msg && (msg.msgId || msg.messageId || msg.id); if (fid && !document.querySelector('.message[data-msg-id="' + fid + '"]')) _renderedMessageIds.delete(fid); } catch (e2) {}
  }
}

export function _removeIncomingPlaceholder(fileId) {
  var ph = document.querySelector('[data-progress-id="' + fileId + '"]');
  if (ph && ph.parentNode) ph.parentNode.removeChild(ph);
}

// v9.9.27: progreso de transferencias de archivos (eventos 'nexo:ble:fileProgress' de ble_ack.js)
export var _hdProgress = {};

export function _onFileProgress(d) {
  if (!d || !d.fileId) return;
  var pct = Math.max(0, Math.min(99, d.percent || 0));
  // v9.9.30: progreso del HD dentro de la burbuja del vídeo (emisor: fileId '<msgId>_hd')
  var hdBase = d.hdFor || (/_hd$/.test(d.fileId) ? d.fileId.replace(/_hd$/, '') : null);
  if (hdBase) {
    if (d.status === 'failed') return;
    // v9.9.35: tiempo restante estimado (el HD tarda minutos por Bluetooth: que se vea que avanza)
    var pr = _hdProgress[hdBase] || (_hdProgress[hdBase] = { t0: Date.now(), p0: pct });
    var eta = '';
    if (pct - pr.p0 >= 5) {
      var left = (Date.now() - pr.t0) / (pct - pr.p0) * (100 - pct) / 1000;
      eta = left >= 90 ? ' · ~' + Math.round(left / 60) + ' min' : ' · ~' + Math.max(5, Math.round(left / 5) * 5) + ' s';
    }
    _setHdBadge(hdBase, 'HD ' + pct + '%' + eta);
    if (pct >= 99) delete _hdProgress[hdBase];
    return;
  }
  if (d.direction === 'in') {
    if (d.status === 'failed' || d.status === 'done') { _removeIncomingPlaceholder(d.fileId); return; }
    var activeId = _getCurrentContactId();
    if (!activeId || !d.senderNexoId || _normId(activeId) !== _normId(d.senderNexoId)) return;
    if (_renderedMessageIds.has(d.fileId)) return;
    var container = document.getElementById('messages-container');
    if (!container) return;
    var kind = String(d.mime || '').split('/')[0];
    var label = (d.fileType === 'image' || kind === 'image') ? t('chat_receiving_photo', '📷 Recibiendo foto')
      : (d.fileType === 'video' || kind === 'video') ? t('chat_receiving_video', '🎬 Recibiendo vídeo')
      : (d.fileType === 'audio' || d.fileType === 'voice' || kind === 'audio') ? t('chat_receiving_audio', '🎤 Recibiendo audio')
      : t('chat_receiving_file', '📄 Recibiendo ') + (d.name || t('chat_file_generic', 'archivo'));
    var ph = document.querySelector('[data-progress-id="' + d.fileId + '"]');
    if (!ph) {
      ph = document.createElement('div');
      ph.className = 'message other progress-placeholder';
      ph.dataset.progressId = d.fileId;
      var c = document.createElement('div');
      c.className = 'msg-content';
      ph.appendChild(c);
      container.appendChild(ph);
      _scheduleScrollToBottom();
    }
    ph.firstChild.textContent = label + '… ' + pct + '%';
    return;
  }
  var statusEl = document.querySelector('.msg-status[data-msg-id="' + d.fileId + '"]');
  if (!statusEl) return;
  var m = (statusEl.className || '').match(/status-(pending|queued|sending|sent)\b/);
  if (!m) return;
  statusEl.textContent = (m[1] === 'sent' ? '✓' : '○') + ' ' + pct + '%';
  statusEl.classList.add('nx-pct'); // con porcentaje se ve el número, no el círculo (styles/envio_estado.css)
  if (m[1] !== 'sent') envioProgress(d.fileId); // avanza: se ve el porcentaje, no el envio
}

// Prueba destructiva 3247 (zona 2): ANTES cada envío armaba en app_setup un temporizador de 12 s que ponía «enviado» SIN mirar el estado:
// un «fallido» puesto por otro camino (ble_messages: NEXO_updateMessageStatus, sin nexo:ble:ackStatus que lo cancelara) pasaba a ✓ en
// pantalla y en el vault (tras reiniciar seguía ✓). Ahora el temporizador vive aquí: se cancela en cuanto el mensaje pasa a fallido /
// entregado / leído, y al vencer solo sube a «enviado» lo que sigue en curso (enviando/en cola/esperando), en pantalla y en el vault.
var SENT_FALLBACK_MS = 12000, _SF_INFLIGHT = ['sending', 'queued', 'pending'];
function _sfTimers() { window._sentFallbackTimers = window._sentFallbackTimers || {}; return window._sentFallbackTimers; }
export function clearSentFallback(msgId) {
  var tm = _sfTimers();
  if (tm[msgId]) { clearTimeout(tm[msgId]); delete tm[msgId]; }
}
export function armSentFallback(msgId, contactId) {
  clearSentFallback(msgId);
  var tm = _sfTimers();
  tm[msgId] = setTimeout(function() {
    delete tm[msgId];
    var cur = _getDomMessageStatus(msgId);
    if (cur && _SF_INFLIGHT.indexOf(cur) < 0) return;
    if (cur) _updateMessageStatus(msgId, 'sent');
    var cid = contactId || _msgContactMap[msgId] || _getCurrentContactId();
    vaultUpdateMessageStatus(cid || null, msgId, 'sent', { onlyFrom: _SF_INFLIGHT }).catch(function() {});
  }, (typeof window.NEXO_SENT_FALLBACK_MS === 'number') ? window.NEXO_SENT_FALLBACK_MS : SENT_FALLBACK_MS);
}

export function _updateMessageStatus(messageId, status, nuevoIntento) {
  try {
    if (!messageId || !status) return;
    if (status === 'failed' || status === 'delivered' || status === 'read') clearSentFallback(messageId);
    if (typeof document === 'undefined' || !document) return;   // 3231: la app ya se cerró (un aviso tardío; CI 3095, Estados v3)
    var statusEl = document.querySelector('.msg-status[data-msg-id="' + messageId + '"]');
    if (!statusEl || statusEl.closest('.nx-rej')) return;   // dueño 05-12: «No se entregó» no lo pisa un ✓/✓✓ tardío
    var current = null;
    var cls = statusEl.className || '';
    var m = cls.match(/status-(pending|queued|sending|sent|delivered|read|failed)/);
    if (m) current = m[1];
    // #dueño 07-11: 'pending' («esperando», store-and-forward) tiene rango 1 para no pisar un 'sent'/'delivered' tardío,
    // pero SÍ debe VERSE cuando reemplaza a un envío en curso: un audio/archivo a un contacto AUSENTE se quedaba en ○
    // («clavado») hasta el tope global de 10 min. Se permite pending sobre sending/queued (nunca sobre sent/delivered/read).
    // 24-11 (dueño, 3b-a): la ✓✓ del puntero de un archivo grande que aún no llegó se queda en ✓ hasta que llegue el archivo
    status = bigTickCap(messageId, status);
    var allowPending = status === 'pending' && (current === 'sending' || current === 'queued');
    if (!allowPending && !_canUpgradeStatus(current, status, nuevoIntento)) {
      return;
    }
    statusEl.classList.remove('status-pending', 'status-queued', 'status-sending', 'status-sent', 'status-delivered', 'status-read', 'status-failed', 'nx-pct');
    statusEl.classList.add('status-' + status);
    if (status === 'queued') statusEl.textContent = '°';
    else if (status === 'pending') statusEl.textContent = '⏳'; // #dueño 07-11: reloj de espera (se enviará solo al reconectar)
    else if (status === 'sending') statusEl.textContent = '○';
    else if (status === 'sent') statusEl.textContent = '✓';
    else if (status === 'delivered') statusEl.textContent = '✓✓';
    else if (status === 'read') statusEl.textContent = '✓✓';
    else if (status === 'failed') statusEl.textContent = '✕'; // dueño 07-12: si no se pudo, una ✕
    var msgDiv = statusEl.closest('.message');
    if (msgDiv) {
      msgDiv.classList.remove('status-pending', 'status-queued', 'status-sending', 'status-sent', 'status-delivered', 'status-read', 'status-failed');
      msgDiv.classList.add('status-' + status);
      if (msgDiv.classList.contains('own')) _armRetry(msgDiv, _getCurrentContactId(), messageId, status);
      if (msgDiv.classList.contains('nx-blk')) chatLayoutSchedule(); // 28-11: las palomitas del bloque (las del más atrasado)
    }
  } catch (e) {
    console.warn('[MAIN] _updateMessageStatus error:', e);
  }
}

// Ronda 2780 → dueño 07-12: un mensaje propio que no sale ya no lleva «↻ Reintentar»: la app lo reintenta sola y en lugar de las
// palomitas se ve un envio girando (tocarlo explica y deja «Intentar ya»). Todo eso vive en envio_estado.js.
var _armRetry = armEnvio;
setEnvioLayout(chatLayoutSchedule);

bigTicksSetApply(function(id, st) { _updateMessageStatus(id, st); }); // al llegar el archivo grande, la ✓✓ que se retuvo
