/**
 * NEXO — Enviar mensajes (sacado de main.js en la ronda 2752, sin cambios en su código): texto a cualquier chat,
 * adjuntos (foto, vídeo, audio, ubicación, contacto, archivo) por el mejor camino, esperar al Bluetooth tras la
 * cámara y anotar el último mensaje de cada chat.
 */
import { nombreO } from './sin_nombre.js'; // F-222
import { gwAvisoArchivo } from './gw_aviso.js';
import { grupoEspera, grupoEsperaInicia, grupoSale } from './grupo_espera.js'; // F-178
import { rndId } from '../core/rnd_id.js'; // 3247: ids con crypto.getRandomValues
import { MAX_BLE_FILE_BYTES, _maxB64For, _tooBigMessage } from './media_limits.js';
import { _PREVIEW_BY_TYPE, _canUpgradeStatus, _cut, _getCurrentContactId, _getDomMessageStatus, _normId } from './chat_format.js';
import { _msgContactMap } from './chat_state.js';
import { _renderMessage, _updateMessageStatus, _updateMessageStorageStatus } from './render.js';
import { _fastReach, _showPermissionError, _wdReach } from './ui_bits.js';
import { vaultAppendMessage, vaultSetMessageFields } from '../vault/vault_manager.js';
import { bigToGroup } from './group_media.js';
import { bigPipeOffer, bigActH } from './big_pipe.js'; // F13a-2: archivo grande por tubería (se manda mientras se cifra)
import { _failStatus } from './ble_helpers.js';
import { blobMailboxEligible, MAILBOX_MAX_BYTES as BLOB_MAILBOX_MAX_BYTES } from '../net/blob_mailbox.js'; // Fase C (2971): adjuntos de grupo por referencia
import { t } from './i18n.js'; import { esNotas } from './notas.js'; // D-2
import { _takeReplyFor, _takeChatReply } from './chat_actions.js'; // 27-11: responder con un adjunto (nota de voz, foto…)
import { miraTexto } from '../net/gw_texto.js';
import { feHoldSends } from '../fenix/fenix_entorno.js'; import { hayNet } from '../net/net_oida.js';

// Fénix Entorno fase 2 (07-12, punto 4): la llave anterior de este contacto sigue hablando tras recuperar su cuenta en otro teléfono
// (uno de los dos puede ser un impostor) → lo sensible (fotos, vídeos, audios, archivos, ubicación, contacto, cobro) no sale hasta
// comparar el número de seguridad en persona o hasta que su teléfono de siempre lo resuelva; el texto sí sale (con el aviso rojo)
function _feHeld(contactId) {
  var bi = window.bleInterface, nx = _normId(contactId);
  if (!bi || typeof bi.getBLEContacts !== 'function' || (bi.groups && bi.groups.isGroup(contactId))) return false;
  var c = (bi.getBLEContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
  if (!feHoldSends(c)) return false;
  console.warn('[FENIX-E] Envío sensible a ' + nx + ' retenido: conflicto de llaves sin resolver');
  _showPermissionError(t('fe_hold_send', 'No se envió: el teléfono anterior de {name} sigue hablando después de recuperar su cuenta. Comparen el número de seguridad en persona antes de mandar fotos, archivos, ubicación o cobros.').replace('{name}', nombreO(c && c.name)));
  return true;
}


/**
 * Espera robusta a que BLE esté listo tras cerrar la cámara.
 * Evita race conditions que provocaban failed prematuro.
 */
export function _waitForBLEReady(maxMs) {
  maxMs = maxMs || 8000;
  return new Promise(function(resolve) {
    var start = Date.now();
    function check() {
      var ble = window.bleInterface || (window.NEXO && window.NEXO.app && window.NEXO.app.bleInterface);
      var ready = false;
      try {
        if (ble) {
          // Criterios de "listo" (compatibles con distintas implementaciones)
          if (typeof ble.isReadyToChat === 'function') ready = ble.isReadyToChat();
          else if (ble._state === 'READY_TO_CHAT' || ble.state === 'READY_TO_CHAT') ready = true;
          else if (ble._activeChatDeviceId || ble.activeChatDeviceId) ready = true;
          else if (typeof ble.isConnected === 'function' && ble.isConnected()) ready = true;
        }
      } catch (e) {}
      if (ready || (Date.now() - start) >= maxMs) {
        resolve(ready);
        return;
      }
      setTimeout(check, 120);
    }
    check();
  });
}

// Ronda 2758: tope de un adjunto en un grupo (va una vez a cada miembro dentro del sobre, como texto largo)
var GROUP_MAX_CHARS = 1400000;
export var GROUP_MAX_BYTES = Math.floor(GROUP_MAX_CHARS * 3 / 4) - 4096; // lo que cabe en el sobre (con su JSON)
// Fase C (2971): con internet propio, una foto/vídeo/archivo al grupo se sube UNA vez al buzón de archivos (hasta 5 MB) y cada
// miembro recibe un puntero dentro del sobre; por debajo de este tamaño sigue yendo dentro del sobre (más barato que los relés).
var GROUP_BLOB_MIN_CHARS = 60000;
// F-178: con solo internet prestado, los adjuntos de un grupo van también al buzón de archivos, del tamaño que sean: se sube UNA vez y se cuenta como
// archivo. Dentro del sobre iría entero a cada miembro, como si fuera texto
function _soloPrestado(net) { return typeof net.gwOnly === 'function' && net.gwOnly() && !!net.gw && !!net.gw.mb; }
export function _groupBlobCap() {
  var bi = window.bleInterface, ack = bi && bi.ackSystem, net = bi && bi.net;
  if (!ack || typeof ack.stageBlobFor !== 'function' || !hayNet(net) || window.NEXO_BLOB_MAILBOX === false) return 0;
  if (_soloPrestado(net)) return Math.floor(net.gw.fileMaxB64() * 3 / 4); // F-178
  return BLOB_MAILBOX_MAX_BYTES;
}

// Fase C (2971): se cifra y sube UNA vez al buzón de archivos; cada miembro recibe dentro del sobre un puntero chiquito
// (antes: el archivo entero dentro del sobre, una vez POR MIEMBRO, tope ~1 MB). Un adjunto con puntero vigente (reenvío)
// va por referencia: 0 subidas. Si no hay relés, lo que cabe en el sobre va como siempre; lo demás, ✗ con aviso.
// F-178: con solo internet prestado no va nunca en el sobre; lo que no sale espera (grupo_espera.js).
function _grupoBlob(contactId, msgId, type, payload, meta) {
  var bi = window.bleInterface, gsA = bi.groups, gObj = gsA.get(contactId), gMe = typeof gsA._me === 'function' ? gsA._me() : null;
  if (_soloPrestado(bi.net) && payload.length > bi.net.gw.fileMaxB64()) { grupoEspera(contactId, msgId); return Promise.resolve(); }
  var gMembers = ((gObj && gObj.members) || []).filter(function(m) { return m !== gMe; });
  var gMeta = Object.assign({ type: type }, meta || {}); delete gMeta.to;
  return bi.ackSystem.stageBlobFor(msgId, payload, gMeta, gMembers).then(function(ptr) {
    grupoSale(msgId);
    try { vaultSetMessageFields(contactId, msgId, { metaMerge: { blobPtr: ptr } }).catch(function() {}); } catch (e) {}
    var wireMeta = Object.assign({}, gMeta, { ptr: 1, size: ptr.raw }); delete wireMeta.blobPtr;
    gsA.sendText(contactId, JSON.stringify({ type: 'attachment', attachmentType: type, payload: 'ptr', meta: wireMeta, ptr: ptr }), msgId);
  }).catch(function(e) {
    if (e && e.sinMegas || _soloPrestado(bi.net)) { grupoEspera(contactId, msgId); return; }
    var gstr = JSON.stringify({ type: 'attachment', attachmentType: type, payload: payload, meta: meta || {} }), cabe = gstr.length <= GROUP_MAX_CHARS;
    console.warn('[BLOB] grupo ' + msgId + ': ' + (e && e.message) + (cabe ? ' → va dentro del sobre como siempre' : ' → no se pudo subir'));
    grupoSale(msgId);
    if (cabe) { gsA.sendText(contactId, gstr, msgId); return; }
    _grupoNo(contactId, msgId);
    _showPermissionError(t('chat_group_blob_fail', 'No se pudo subir el archivo al grupo (sin relés): prueba de nuevo con internet'));
  });
}
function _grupoNo(cid, id) { _updateMessageStatus(id, 'failed'); _updateMessageStorageStatus(id, 'failed', cid); }
grupoEsperaInicia(function(m, x) { return m ? _grupoBlob(x.cid, x.id, m.attachmentType, m.attachmentPayload, m.attachmentMeta) : _grupoNo(x.cid, x.id); });

// 3170 (usuarios 17-11: «las fotos se ven mal»): ¿la foto a este chat sale por un camino rápido? (cámara.js _photoTarget: 1600 px
// si sí, 1280 px si no). Un contacto: _fastReach. Un GRUPO: si va al buzón de archivos (internet propio: una subida a los relés),
// sí; si no, va dentro del sobre a cada miembro por su camino y manda el PEOR miembro (uno solo por Bluetooth → 1280).
export function _photoFast(cid) {
  var gs = window.bleInterface && window.bleInterface.groups;
  if (esNotas(cid)) return true; // D-2
  if (!cid || !gs || typeof gs.isGroup !== 'function' || !gs.isGroup(cid)) return _fastReach(cid);
  if (_groupBlobCap() > 0) return true;
  var g = gs.get(cid), me = typeof gs._me === 'function' ? gs._me() : null;
  var others = ((g && g.members) || []).filter(function(m) { return m && m !== me; });
  return others.length > 0 && others.every(function(m) { return _fastReach(m); });
}
// 3170b: sin internet propio (solo el de otro teléfono por Bluetooth: el puente) una foto a quien no tengo por Bluetooth ni Wi-Fi solo
// sale por el puente, que lleva hasta GW_FILE_MAX_B64 (~300 KB): a 1280 px una foto real con mucho detalle se pasaría y quedaría ⏳.
// Ahí sigue a 800 px y 65 % (lo de antes, que cabe). En un grupo, basta un miembro así.
export function _photoBridgeOnly(cid) {
  var bi = window.bleInterface, net = bi && bi.net, gs = bi && bi.groups;
  if (!net || typeof net.gwOnly !== 'function' || !net.gwOnly()) return false;
  var ids = [cid];
  if (cid && gs && typeof gs.isGroup === 'function' && gs.isGroup(cid)) {
    var g = gs.get(cid), me = typeof gs._me === 'function' ? gs._me() : null;
    ids = ((g && g.members) || []).filter(function(m) { return m && m !== me; });
  }
  return ids.some(function(m) {
    var nx = (m || '').toString().toLowerCase();
    if (!nx || _wdReach(nx)) return false;
    try { return !(typeof bi._bleReadyFor === 'function' && bi._bleReadyFor(nx)); } catch (e) { return true; }
  });
}

export function _sendAttachment(type, payload, meta, opts) {
  // FIX v9.9.26: meta.type llega con el MIME del archivo ('image/jpeg', 'text/plain'...) y pisaba
  // el tipo de adjunto en Object.assign({type}, meta): el receptor no sabía dibujarlo.
  // El tipo de adjunto va en meta.type y el MIME en meta.mime.
  meta = Object.assign({}, meta || {});
  if (meta.type && meta.type !== type) {
    if (!meta.mime && meta.type.indexOf('/') > 0) meta.mime = meta.type;
    meta.type = type;
  }
  // v9.9.45: opts.contactId = otro chat (reenviar): se guarda y envía allí sin dibujarlo en el abierto
  // Cola 13-12: opts.chat = { cid, rp } fijado al empezar (_fixChat): va a ESE chat con ESA cita aunque ya se esté en otro
  var fixed = opts && !opts.contactId && opts.chat && opts.chat.cid ? opts.chat : null;
  var contactId = (opts && opts.contactId) || (fixed && fixed.cid) || _getCurrentContactId();
  if (!contactId) {
    console.log('[ATTACH] No hay contacto seleccionado');
    return;
  }
  if (_feHeld(contactId)) return;
  var showHere = _normId(contactId) === _normId(_getCurrentContactId());
  if (!payload || (typeof payload === 'string' && payload.length === 0)) {
    console.warn('[ATTACH] Payload vacío, no se envía');
    return;
  }
  if (showHere && _photoBridgeOnly(contactId)) gwAvisoArchivo(typeof payload === 'string' ? payload.length : 0); // F-150: se escribe igual y queda esperando
  // 27-11 (dueño): deslizar para responder y mandar una nota de voz (o foto, archivo…) → el adjunto va como respuesta a ese
  // mensaje (meta.rp, la misma cita que el texto) y se quita la barra «Respondiendo a». Un reenvío (opts.contactId) no lleva cita.
  if (!(opts && opts.contactId) && !meta.hdFor) { var rpA = fixed ? _takeChatReply(fixed) : _takeReplyFor(contactId); if (rpA) meta.rp = rpA; }

  // Ronda 2758: en un grupo va dentro del sobre a cada miembro (groups.js); id 'gm…' para juntar las confirmaciones
  var gsA = window.bleInterface && window.bleInterface.groups, inGroup = !!(gsA && gsA.isGroup(contactId));
  var msgId = (inGroup ? 'gm' : 'msg') + Date.now() + rndId(5);
  _msgContactMap[msgId] = contactId;
  _noteContactMessage(contactId, type, Date.now());

  var attachmentData = {
    type: 'attachment',
    attachmentType: type,
    payload: payload,
    meta: meta || {}
  };

  var localMsg = {
    msgId: msgId,
    messageId: msgId,
    content: JSON.stringify(attachmentData),
    _own: true,
    status: 'pending',
    timestamp: Date.now(),
    attachmentType: type,
    attachmentPayload: payload,
    attachmentMeta: meta || {}
  };

  if (inGroup) {
    var gstr = JSON.stringify(attachmentData);
    // 3348 (diag. 26-11: un adjunto de grupo de ~260 KB ENTERO dentro del sobre, a cada miembro, por internet en 45 trozos de 8000 con
    // reintentos de ventana → los relés limitaron y castigaron la dirección): la nota de voz también va al buzón (antes no entraba aquí)
    var prest = _soloPrestado(window.bleInterface.net) && _photoBridgeOnly(contactId); // F-178: alguno solo por el internet de otro: nunca dentro del sobre
    var viaBlob = (type === 'image' || type === 'video' || type === 'file' || type === 'audio') && (prest || (_groupBlobCap() > 0 && (gstr.length > GROUP_BLOB_MIN_CHARS || !!(meta && meta.blobPtr)))) && blobMailboxEligible(payload, meta);
    if (!viaBlob && gstr.length > GROUP_MAX_CHARS) {
      _showPermissionError(t('chat_too_big_group', 'Demasiado grande para un grupo (') + (gstr.length * 3 / 4 / 1048576).toFixed(1) + t('chat_max_mb', ' MB). Máximo ~') + (GROUP_MAX_CHARS * 3 / 4 / 1048576).toFixed(1) + t('chat_mb_for_now', ' MB por ahora.'));
      return;
    }
    if (showHere) _renderMessage(localMsg, true);
    try { if (window.vaultAppendMessage) vaultAppendMessage(contactId, localMsg); } catch (e) {}
    if (viaBlob) {
      _grupoBlob(contactId, msgId, type, payload, meta);
      return msgId;
    }
    gsA.sendText(contactId, gstr, msgId);
    return msgId;
  }

  // Tope BLE: video/archivo/imagen grandes → failed limpio (sin romper flujo)
  if ((type === 'video' || type === 'file' || type === 'image') && typeof payload === 'string' && payload.length > _maxB64For(contactId)) {
    console.warn('[ATTACH] Payload demasiado grande para BLE:', type, payload.length);
    localMsg.status = 'failed';
    if (showHere) _renderMessage(localMsg, true);
    try {
      if (window.vaultAppendMessage) vaultAppendMessage(contactId, localMsg);
    } catch (e) {}
    _showPermissionError(_tooBigMessage(Math.floor(payload.length * 3 / 4), contactId));
    return;
  }

  // v9.9.30: el vídeo con HD se ve en el propio teléfono en calidad original (se envía la previa)
  var shownMsg = (opts && (opts.displayPayload || opts.displayUrl))
    ? Object.assign({}, localMsg, { attachmentPayload: opts.displayPayload || localMsg.attachmentPayload, attachmentDisplayUrl: opts.displayUrl || null, attachmentMeta: Object.assign({}, meta || {}, { mime: opts.displayMime || (meta && meta.mime) }), hdStatus: 'pending' })
    : localMsg;
  if (showHere) _renderMessage(shownMsg, true);
  try {
    if (window.vaultAppendMessage) vaultAppendMessage(contactId, localMsg);
  } catch (e) {}

  // 3015 (dueño 12-11, diagnósticos S24 + S23): la nota de voz también va como ARCHIVO (binario, trozos grandes, Wi-Fi/Wi-Fi Direct
  // si se puede). Como texto troceado una de 22 s eran 1761 trozos de 360 letras: minutos por Bluetooth, tapaba el enlace y cada
  // reintento la cifraba de nuevo y el otro tiraba lo recibido. (La ubicación y lo pequeño siguen como texto.)
  if ((type === 'image' || type === 'video' || type === 'file' || type === 'audio') && window.bleInterface && window.bleInterface.sendFile) {
    _sendFileFor(contactId, msgId, type, payload, meta, opts);
    return msgId;
  }

  // Ruta de mensajes de texto / location / audio (JSON)
  var payloadStr = JSON.stringify(attachmentData);
  if (window.bleInterface && window.bleInterface.sendChatMessage) {
    _updateMessageStatus(msgId, 'sending');
    _updateMessageStorageStatus(msgId, 'sending', contactId);

    window.bleInterface.sendChatMessage(contactId, payloadStr, msgId)
      .then(function() {
        var current = _getDomMessageStatus(msgId);
        if (_canUpgradeStatus(current, 'sent')) {
          _updateMessageStatus(msgId, 'sent');
          _updateMessageStorageStatus(msgId, 'sent', contactId);
        }
      })
      .catch(function(err) {
        console.warn('[ATTACH] sendChatMessage failed:', err && err.message);
        _updateMessageStatus(msgId, 'failed');
        _updateMessageStorageStatus(msgId, 'failed', contactId);
      });
  } else if (window.NEXO.app && window.NEXO.app.sendMessage) {
    window.NEXO.app.sendMessage({ content: payloadStr });
  } else {
    console.log('[ATTACH] Sistema de mensajes no disponible');
  }
}

// Ronda 2756: archivo grande (big_file.js). Se cifra a disco por trozos, luego va un mensaje normal con nombre,
// tamaño y la clave del archivo, y el archivo cifrado sigue por el mismo Wi-Fi o Wi-Fi Direct (la tarjeta enseña el %)
// Ronda 2764: en un grupo el mensaje va en el sobre del grupo (con quién lo manda, big.from: a él se le pide) y el
// archivo a cada miembro (group_media.js)
export function _sendBigFile(contactId, file, mime) {
  var bi = window.bleInterface, bigs = bi && bi.bigFiles;
  if (!bigs || !contactId || esNotas(contactId)) return null;
  if (_feHeld(contactId)) return null;
  var gs = bi.groups, inGroup = !!(gs && gs.isGroup(contactId));
  var msgId = (inGroup ? 'gm' : 'msg') + Date.now() + rndId(5);
  _msgContactMap[msgId] = contactId;
  _noteContactMessage(contactId, 'file', Date.now());
  var meta = { name: file.name, size: file.size, type: 'file', mime: mime, big: { id: msgId, size: file.size } };
  if (inGroup) meta.big.from = _normId(bi.localNexoId);
  var rpB = _takeReplyFor(contactId); if (rpB) meta.rp = rpB; // 27-11: también un archivo grande responde a un mensaje
  var localMsg = { msgId: msgId, messageId: msgId, content: JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'big', meta: meta }),
    _own: true, status: 'sending', timestamp: Date.now(), attachmentType: 'file', attachmentPayload: 'big', attachmentMeta: meta };
  if (_normId(contactId) === _normId(_getCurrentContactId())) _renderMessage(localMsg, true);
  try { vaultAppendMessage(contactId, localMsg); } catch (e) {}
  console.log('[BIG] Archivo grande ' + msgId + ': ' + Math.round(file.size / 1048576) + ' MB a ' + contactId);
  // La oferta (mensaje E2E con la meta sellada): en serie, con el h ya sabido; por tubería (F13a-2), en cuanto el .enc se abre, con la
  // clave, el largo, los registros y el token de corrida, y el h después por la acción 'bh'
  var pipeOffer = !inGroup && typeof bigs.pipeWith === 'function' && bigs.pipeWith(contactId) ? bigPipeOffer(file.size) : null;
  var oferta = function(key) {
    meta.big.key = key;
    if (pipeOffer) Object.assign(meta.big, pipeOffer);
    // S10 (P-29, p2): SHA-256 del .enc DENTRO de la meta cifrada E2E (un puente o relé no lo pone ni lo cambia)
    else { var h = (bigs.state(msgId) || {}).h; if (h) meta.big.h = h; }
    vaultSetMessageFields(contactId, msgId, { metaMerge: { big: meta.big } }).catch(function() {});
    var wire = JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'big', meta: meta });
    if (inGroup) { gs.sendText(contactId, wire, msgId); return Promise.resolve(); }
    return bi.sendChatMessage(contactId, wire, msgId).then(function() {
      var current = _getDomMessageStatus(msgId);
      if (_canUpgradeStatus(current, 'sent')) { _updateMessageStatus(msgId, 'sent'); _updateMessageStorageStatus(msgId, 'sent', contactId); }
    }, function(err) { console.warn('[BIG] Mensaje de ' + msgId + ' no enviado aún: ' + (err && err.message)); });
  };
  var envio = null;
  var opts = pipeOffer ? { pipe: pipeOffer, onBegun: function(key) {
    envio = oferta(key).then(function() { return bigs.transfer(contactId, msgId).catch(function() {}); }); // se manda mientras se cifra
  } } : null;
  bigs.prepare(file, msgId, opts).then(function(key) {
    if (!pipeOffer) return oferta(key);
    var hF = (bigs.state(msgId) || {}).h;
    if (!hF) throw new Error('sin h'); // i18n-ok: registro (el nativo siempre lo da al cerrar el último registro)
    meta.big.h = hF;
    vaultSetMessageFields(contactId, msgId, { metaMerge: { big: meta.big } }).catch(function() {});
    _sendTextTo(contactId, bigActH(msgId, hF), '', true); // F13a-2: el h al otro, E2E y callado
  }).then(function() {
    if (envio) return envio;
    if (inGroup) return bigToGroup(contactId, msgId);
    return bigs.transfer(contactId, msgId).catch(function() {}); // la tarjeta dice "Toca para reintentar"
  }).catch(function(e) {
    // F13a-2: si cifrar falla a medias, el nativo corta también el envío en curso (BigTail.fail): no hace falta más aquí
    console.warn('[BIG] ' + msgId + ': ' + (e && e.message));
    _updateMessageStatus(msgId, 'failed'); _updateMessageStorageStatus(msgId, 'failed', contactId);
    _showPermissionError(t('chat_file_prep_fail', 'Archivo: no se pudo preparar (') + ((e && e.message) || t('chat_error_lc', 'error')) + ')');
  });
  return msgId;
}

// v9.9.42: envío de un adjunto ya guardado (también lo reusa el vídeo cuando falla Wi-Fi Direct)
export function _sendFileFor(contactId, msgId, type, payload, meta, opts) {
  // Marcar como sending de forma inmediata
  _updateMessageStatus(msgId, 'sending');
  _updateMessageStorageStatus(msgId, 'sending', contactId);

  // 2995: avisa al que espera (reenviar un adjunto grande a varios chats, de a uno) cuando este envío termina o queda pendiente
  var _settle = function() { var f = opts && opts.onSettled; if (typeof f === 'function') { opts.onSettled = null; try { f(); } catch (e) {} } };
  // 3004: freno de bucle de arranque — un envío grande se anota antes de empezar y se borra al terminar sin morir
  var bigTry = typeof payload === 'string' && payload.length > 2000000 && typeof window.vaultBigSendBegin === 'function';
  var endTry = function() { if (bigTry && typeof window.vaultBigSendEnd === 'function') window.vaultBigSendEnd(msgId).catch(function() {}); };
  // 3197 (hallazgo del ayudante de la 3193, 17-11): mientras se anota el envío grande ya cuenta como en vuelo (el reenvío de pendientes
  // no lo manda por otro camino); bleInterface.sendFile lo marca a su vez desde que empieza
  var bi0 = window.bleInterface, preHeld = (bigTry && bi0 && typeof bi0._holdOut === 'function') ? bi0._holdOut(msgId) : null;
  (bigTry ? window.vaultBigSendBegin(msgId, (bi0 && typeof bi0._resendCamino === 'function') ? (function() { try { return bi0._resendCamino(contactId); } catch (e) { return null; } })() : null).catch(function() {}) : Promise.resolve())
    .then(function() { try { return window.bleInterface.sendFile(contactId, msgId, payload, Object.assign({}, meta, { type: type })); } finally { if (preHeld) preHeld(); } })
    .then(function(v) { endTry(); return v; }, function(err) { endTry(); throw err; })
    .then(function() {
      _settle();
      // Solo subir a 'sent' si aún no ha llegado un ack superior
      var current = _getDomMessageStatus(msgId);
      if (_canUpgradeStatus(current, 'sent')) {
        _updateMessageStatus(msgId, 'sent');
        _updateMessageStorageStatus(msgId, 'sent', contactId);
      }
    })
    .catch(function(err) {
      _settle();
      var msg = (err && err.message) ? err.message : String(err || '');
      console.warn('[ATTACH] sendFile rejected:', msg);
      // v9.9.42: Wi-Fi Direct falló y no cabe por Bluetooth: el vídeo sigue como previa + HD; un archivo
      // queda fallido con aviso (antes se quedaba "enviando" en 1 % para siempre)
      if (err && err.code === 'WD_FAILED') {
        if (opts && typeof opts.onWdFail === 'function') { opts.onWdFail(msgId); return; }
        // #dueño 02-11 (diagnóstico coche): un archivo que no cabe por el camino de ahora (Wi-Fi caído → solo Bluetooth
        // MTU chico) NO se marca ✗ ni se pierde: queda PENDIENTE (⏳) y resumeOutgoingTransfers lo reenvía cuando vuelva
        // Wi-Fi/internet (el registro sigue en el vault). Antes se marcaba 'failed' con un aviso de «demasiado grande».
        console.log('[ATTACH] Archivo no cabe por el camino actual — queda pendiente (se reenvía al volver Wi-Fi/internet)');
        _updateMessageStatus(msgId, 'pending');
        _updateMessageStorageStatus(msgId, 'pending', contactId);
        return;
      }

      // No marcar failed ante errores transitorios / timeouts leves (incl. #dueño 02-11: cola BLE llena / max window
      // retries / «no cabe» → el archivo queda pendiente y lo reenvía resumeOutgoingTransfers, no se pierde)
      var isTransient =
        /timeout|abort|network|disconnected|not ready|busy|interrupted|temporary|no disponible|window retries|cola de escritura|no cabe/i.test(msg) ||
        (err && (err.code === 'BLE_BUSY' || err.code === 'PEER_ABSENT' || err.code === 'NO_KEY' || err.code === 'NOT_CONNECTED'));

      if (isTransient) {
        // Dejar en 'sending' o 'sent' y dejar que el ackSystem / resumeOutgoingTransfers
        // se encargue. Nunca poner "!" por una interrupción leve.
        console.log('[ATTACH] Rechazo transitorio — no se marca failed');
        // Parte 3 del puente (13-11; regla del dueño 07-11: «esperando» ⏳ pronto, no ○ clavado): «Contacto no disponible: queda
        // pendiente» (p. ej. un archivo grande sin internet propio, que no pasa por un puente) se muestra ⏳ y lo reenvían los pendientes
        // 13-12 (colacruzada, cond. 5): «sin enlace con esa dirección» tampoco es fallo final: espera camino (⏳) como PEER_ABSENT
        if (err && (err.code === 'PEER_ABSENT' || err.code === 'NOT_CONNECTED')) { _updateMessageStatus(msgId, 'pending'); _updateMessageStorageStatus(msgId, 'pending', contactId); }
        return;
      }

      // Error definitivo → failed
      _updateMessageStatus(msgId, 'failed');
      _updateMessageStorageStatus(msgId, 'failed', contactId);
    });
}

// Texto a cualquier chat (el abierto u otro). hidden: acción del chat (no se muestra ni cuenta como último)
export function _sendTextTo(cid, wire, plain, hidden, conId) { // conId (D-5): el id ya fijado de un mensaje programado
  if (hidden && esNotas(cid)) return null; // D-2: editar, borrar o fijar una nota no se le manda a nadie
  var bi = window.bleInterface;
  if (!cid || !bi || typeof bi.sendChatMessage !== 'function') return null;
  var msgId = conId || 'msg' + Date.now() + '' + rndId(9);
  var seq = typeof bi.getNextSeq === 'function' ? bi.getNextSeq() : 0;
  _msgContactMap[msgId] = cid;
  var vm = { msgId: msgId, messageId: msgId, contactNexoId: cid, content: wire, _own: true, status: 'sending', timestamp: Date.now(), seq: seq };
  if (hidden) vm.hidden = true;
  // v9.9.52: una acción (borrar para todos) no es un mensaje nuevo: sin notificación en el otro teléfono
  if (hidden) { bi._quietOut = bi._quietOut || new Set(); bi._quietOut.add(msgId); miraTexto(bi, msgId, wire); }
  if (!hidden && _normId(cid) === _normId(_getCurrentContactId())) _renderMessage(vm);
  else vaultAppendMessage(cid, vm).catch(function() {});
  if (!hidden) _noteContactMessage(cid, plain, vm.timestamp);
  if (!hidden) { try { window.dispatchEvent(new CustomEvent('nexo:msg:sent', { detail: { cid: _normId(cid) } })); } catch (e) {} } // DOC2 #4: tras el 1.er mensaje, los avisos
  bi.sendChatMessage(cid, wire, msgId, seq).then(function() {
    if (_canUpgradeStatus(_getDomMessageStatus(msgId), 'sent')) _updateMessageStatus(msgId, 'sent');
    _updateMessageStorageStatus(msgId, 'sent', cid);
  }).catch(function(err) {
    var st = _failStatus(err); // ronda 2767: también con el Wi-Fi cortado (se espera a que vuelva): pendiente
    _updateMessageStatus(msgId, st);
    _updateMessageStorageStatus(msgId, st, cid);
  });
  return msgId;
}

export function _noteContactMessage(contactId, textOrType, ts, msgId) {
  var bi = window.bleInterface || (window.NEXO && window.NEXO.app && window.NEXO.app.bleInterface);
  if (!contactId || !bi || typeof bi.noteContactMessage !== 'function') return;
  bi.noteContactMessage(contactId, _PREVIEW_BY_TYPE[textOrType] || _cut(textOrType, 50), ts, msgId); // 3183: msgId = llegó de otro teléfono
}
