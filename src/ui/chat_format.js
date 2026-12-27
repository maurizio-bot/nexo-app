/**
 * NEXO — Formato de los mensajes del chat (sacado de main.js en la ronda 2752, sin cambios): NEXO ID normalizado,
 * chat abierto, tipo de mensaje (respuesta, reenviado, acción), texto plano y vista previa sin partir emojis, nombres,
 * buscar un mensaje en pantalla y orden de los estados (enviando → enviado → entregado → leído).
 */
import { nombreO } from './sin_nombre.js'; // F-222
import { vistaInterna } from '../core/interno.js';
import { corta } from './corta.js';
import { vaultLoadContacts, vaultLoadMessages } from '../vault/vault_manager.js';
import { t } from './i18n.js';


export var _STATUS_RANK = {
  pending: 1, queued: 2, sending: 3, sent: 4, delivered: 5, read: 6, failed: 0
};

export function _statusRank(s) {
  return _STATUS_RANK[s] || 0;
}

export function _canUpgradeStatus(fromStatus, toStatus, nuevoIntento) {
  if (!toStatus) return false;
  // 3236 (diagnóstico del dueño 18-11: tres textos a Jhonnatan «entregado» y 8 s después «fallido»): un mensaje que el otro ya confirmó
  // (entregado/leído) no puede pasar a fallido porque el envío se rindió tarde; el vault ya lo respetaba, la pantalla no
  if (toStatus === 'failed') return !fromStatus || _statusRank(fromStatus) < _statusRank('delivered');
  if (!fromStatus) return true;
  // L6 F31c / P-32c (16-12): «fallido» es terminal para un envío viejo (sending/sent/pending/queued); solo un acuse REAL
  // (entregado/leído) lo corrige, porque entonces el mensaje sí llegó
  // «Intentar ya» (retryNow) es un intento NUEVO pedido por el usuario: sí vuelve a «enviando» (c1 de la revisora, F10/F29)
  if (fromStatus === 'failed') return _statusRank(toStatus) >= _statusRank('delivered') || (nuevoIntento === true && toStatus === 'sending');
  // Nunca degradar delivered/read a sent/sending/pending/failed
  return _statusRank(toStatus) >= _statusRank(fromStatus);
}

export function _getDomMessageStatus(messageId) {
  try {
    var el = document.querySelector('.msg-status[data-msg-id="' + messageId + '"]');
    if (!el) return null;
    var cls = el.className || '';
    var m = cls.match(/status-(pending|queued|sending|sent|delivered|read|failed)/);
    return m ? m[1] : null;
  } catch (e) { return null; }
}

export function _normId(id) {
  return (id || '').toString().toLowerCase().trim();
}

export function _getCurrentContactId() {
  if (window.NEXO.app && window.NEXO.app.activeContact) {
    return window.NEXO.app.activeContact.nexoId || window.NEXO.app.activeContact.id;
  }
  return null;
}

// F-203 (dueño 26-12): el latigazo viaja con el texto en el idioma de quien lo da; cada quien lo lee en el suyo
export function _chatKind(content) {
  if (typeof content !== 'string' || content.charAt(0) !== '{' || content.indexOf('"nexo_') < 0) return null;
  try { var p = JSON.parse(content); return (p && (p.type === 'nexo_txt' || p.type === 'nexo_act' || p.type === 'nexo_sticker' || p.type === 'nexo_cita' || p.type === 'nexo_diag')) ? (p.type === 'nexo_txt' && p.lat === 1 && (p.t = t('lat_txt', '🐙 ¡Sacudida!')), p) : null; } catch (e) { return null; }
}

export function _plainText(content) { var k = _chatKind(content); return k ? String(k.t || '') : String(content || ''); }

export function _myNexoId() { var bi = window.bleInterface; return _normId(bi && bi.localNexoId); }

export function _contactName(nx) {
  var c = (vaultLoadContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === _normId(nx); });
  return nombreO(c && c.name);
}

export function _peerUnderstands(cid) {
  var c = (vaultLoadContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === _normId(cid); });
  return !!(c && c.fx) || (!!_myNexoId() && _normId(cid) === _myNexoId()); // D-2: mis notas las entiende este teléfono
}

// Recortar texto sin partir un emoji ni otro carácter de dos unidades (quedaría "�")
export { corta as _cut }; // corta.js

// Etiqueta de vista previa de un adjunto. Para un ARCHIVO se usa su NOMBRE (meta.name, como lo lee file_card.js), no la
// palabra genérica «Archivo» (informe del dueño 29-10: al responder a un archivo salía «Archivo» en vez del nombre).
function _attachLabel(at, meta) {
  if (at === 'file') {
    var fn = meta && (meta.name || meta.fileName);
    return fn ? '📎 ' + String(fn) : t('chat_file', '📎 Archivo');
  }
  return _PREVIEW_BY_TYPE[at] || t('chat_file', '📎 Archivo');
}

export function _msgSummary(msg) {
  // 1) Adjunto en campos (lo normal en el vault): foto, vídeo, audio, ubicación, archivo…
  if (msg.attachmentType) return { k: msg.attachmentType, s: _attachLabel(msg.attachmentType, msg.attachmentMeta) };
  // 2) Un adjunto puede venir codificado DENTRO de content ({"type":"attachment","attachmentType":"…","meta":{…}}).
  //    Sin esto, responder a una ubicación o a un archivo guardado así mostraba el JSON crudo («código») en vez de
  //    «📍 Ubicación» o «📎 <nombre>» (informes del dueño 28/29-10).
  if (typeof msg.content === 'string' && msg.content.indexOf('"attachmentType"') > -1) {
    try {
      var p = JSON.parse(msg.content);
      if (p && p.type === 'attachment' && p.attachmentType) return { k: p.attachmentType, s: _attachLabel(p.attachmentType, p.meta) };
    } catch (e) {}
  }
  // 3) Texto normal (nexo_txt / nexo_act) → su texto plano, recortado sin partir emojis. Un sticker (nexo_sticker, 2829)
  //    muestra «🎟️ Sticker», nunca el JSON crudo.
  var k = _chatKind(msg.content);
  if (k && k.type === 'nexo_sticker') return { k: 'sticker', s: t('chat_sticker', '🎟️ Sticker') };
  if (k) return { k: 'text', s: corta(String(k.t || ''), 100) };
  // 4) Cualquier OTRO JSON de protocolo (descriptor de archivo, trozo, control…): NUNCA mostrar el «código» crudo. Se
  //    intenta sacar un nombre de archivo; si no, etiqueta genérica. (El archivo del dueño caía aquí y salía como código.)
  if (typeof msg.content === 'string' && msg.content.charAt(0) === '{') {
    try {
      var o = JSON.parse(msg.content);
      var fn2 = o && ((o.meta && (o.meta.name || o.meta.fileName)) || o.name || o.fileName || o.fn);
      if (fn2) return { k: 'file', s: '📎 ' + String(fn2) };
    } catch (e2) {}
    return { k: 'file', s: t('chat_file', '📎 Archivo') };
  }
  // 5) Texto suelto (sin envoltorio).
  return { k: 'text', s: corta(_plainText(msg.content), 100) };
}

export function _findMessage(cid, id) {
  return vaultLoadMessages(cid).then(function(list) {
    return (list || []).find(function(m) { return (m.msgId || m.messageId) === id; }) || null;
  }).catch(function() { return null; });
}

// v9.9.29: la lista de contactos se ordena por el último mensaje enviado o recibido
export var _PREVIEW_BY_TYPE = { contact: t('chat_prev_contact', '👤 Contacto'), image: t('chat_prev_photo', '📷 Foto'), video: t('chat_prev_video', '🎬 Vídeo'), audio: t('chat_prev_audio', '🎤 Audio'), voice: t('chat_prev_audio', '🎤 Audio'), location: t('chat_prev_location', '📍 Ubicación'), file: t('chat_file', '📎 Archivo'), sticker: t('chat_sticker', '🎟️ Sticker'), poll: t('chat_prev_poll', '📊 Encuesta') };

// F-137 (dueño 23-12, captura): el último mensaje para la lista de chats y el aviso. Un adjunto puede venir DENTRO del texto (tarjeta de
// contacto): se dice qué es, nunca su código.
export function _vista(msg, n) {
  if (msg.attachmentType) return _PREVIEW_BY_TYPE[msg.attachmentType] || t('chat_file', '📎 Archivo');
  return _sinCodigo(corta(_plainText(msg.content), n));
}
// Un texto ya recortado (así quedó guardado en los teléfonos), solo o tras «Ana: » en un grupo. Un texto normal con llaves no se toca.
export function _sinCodigo(s) {
  if (vistaInterna(s)) return ''; // F-209
  return String(s == null ? '' : s).replace(/\{"type":"attachment"(?:,"attachmentType":"([a-z]*)"?)?[\s\S]*$/, function(_, k) { return _PREVIEW_BY_TYPE[k] || t('chat_file', '📎 Archivo'); });
}

// Gancho para las pruebas (tests/sim/chatactions.js): comprobar el resumen de respuesta de un adjunto codificado en
// content (ubicación/foto) sin depender del GPS. Es una función pura de solo lectura.
try { if (typeof window !== 'undefined') window.__nexoMsgSummary = _msgSummary; } catch (e) {}
