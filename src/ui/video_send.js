/**
 * NEXO — Enviar vídeos (sacado de main.js en la ronda 2752, sin cambios en su código): previa 240p primero y el HD
 * después (Wi-Fi Direct o Bluetooth), insignia de progreso del HD, reanudar el HD pendiente y cambiar la previa por
 * el HD cuando llega. Lo que usa del resto de la app se lo da main.js con videoSendUse().
 */
import { MAX_BLE_B64_BYTES, MAX_BLE_FILE_BYTES, WD_MAX_B64_BYTES, _maxB64For, _objectURLRegistry, _tooBigMessage } from './media_limits.js';
import { cleanVideoBlob, originalFits } from './video_clean.js';
import { PREVIEW_MAX_SECONDS, _b64ToBlob, _blobToB64, _makeVideoPreview, _makeVideoThumb, _videoFormat } from './video_tools.js';
import { _normId } from './chat_format.js';
import { _isBLEContact } from './ble_helpers.js';
import { rxApunta } from './rx_disco.js'; import { idxDe } from '../core/id_autor.js'; // S-29
import { _showPermissionError, _wdReach } from './ui_bits.js';
import { isGroupWire, registerGroupHd, videoGroupChatOf } from './group_media.js'; import { esNotas } from './notas.js'; // D-2
import { vaultBorradoPorMi, vaultHdFileName, vaultLoadContacts, vaultLoadFile, vaultLoadMessages, vaultReplaceAttachment, vaultSaveFile, vaultSetMessageFields } from '../vault/vault_manager.js';
import { t } from './i18n.js';
import { videoNeedsAsk, askVideoQuality } from './video_calidad.js'; // F29: selector Original / Ahorro
import { _fixChat } from './chat_actions.js'; // cola 13-12: chat y cita fijos desde que empieza

// [pegamento] Lo que usa del resto de la app (main.js lo da al arrancar)
var _handleIncomingMessage, _sendAttachment, _sendFileFor, _updateMessageStatus, _updateMessageStorageStatus;
export function videoSendUse(d) { _handleIncomingMessage = d._handleIncomingMessage; _sendAttachment = d._sendAttachment; _sendFileFor = d._sendFileFor; _updateMessageStatus = d._updateMessageStatus; _updateMessageStorageStatus = d._updateMessageStorageStatus; } // [/pegamento]


export var MAX_HD_B64_BYTES = 8000000;      // original de hasta ~6 MB (en segundo plano)

export var _videoTimes = {};                // msgId -> tiempos de previa/HD (registro de diagnóstico)

export var _hdOutbox = {};                  // msgId -> { cid, mime, b64 } (emisor, en memoria)

export var _hdInFlight = {};

// G1 (F-3): «Preparando vídeo… N %» real mientras el respaldo en canvas recodifica (pct < 0: sin número)
export function _setOwnPreparingPct(pct) {
  var c = document.querySelector('#video-preparing .msg-content');
  if (c) c.textContent = t('media_video_preparing', '🎬 Preparando vídeo…') + (pct >= 0 ? ' ' + pct + ' %' : '');
}
export function _showOwnPreparing(show) {
  var container = document.getElementById('messages-container');
  var ph = document.getElementById('video-preparing');
  if (!show) { if (ph) ph.remove(); return; }
  if (!container || ph) return;
  ph = document.createElement('div');
  ph.id = 'video-preparing';
  ph.className = 'message own progress-placeholder';
  ph.innerHTML = '<div class="msg-content">' + t('media_video_preparing', '🎬 Preparando vídeo…') + '</div>';
  container.appendChild(ph);
}

// r2 (1): el HD que sale es el recodificado (ya limpio) o el original LIMPIO (sin ubicación ni datos de aparato); jamás el original
// crudo. Si no se puede limpiar (formato no MP4/MOV, cajas raras, pista de metadatos temporizados, demasiado grande), null = sin HD.
function _hdBlobOf(preview, blob) {
  if (preview && preview.hd) return Promise.resolve(preview.hd);
  return cleanVideoBlob(blob);
}

// Envía un vídeo: previa rápida + HD automático (o el original si no se puede recodificar)
// 3163 (dueño 16-11: «hay que aplicar lo de una sola vista a vídeos también»): meta.once = «ver una vez». La marca viaja en la
// meta de TODO lo que sale (previa, original por Wi-Fi Direct, el HD aparte y el de cada miembro de un grupo) y el vídeo de una vez
// va SIN miniatura (sería un fotograma que queda en el otro teléfono después de abrirlo).
export function _sendVideo(blob, meta, chat) {
  chat = chat || _fixChat();
  var contactId = chat && chat.cid;
  if (!contactId || !blob) return;
  meta = Object.assign({}, meta || {});
  var once = !!meta.once;
  if (!once) delete meta.once;
  var ready = !!meta.ready; delete meta.ready;   // 03-12: foto con música (editor de fotos): ya es corto y liviano, va tal cual
  var thumbOf = function(src) { return once ? Promise.resolve(null) : _makeVideoThumb(src, 320); };
  var mime = (blob.type || meta.mime || 'video/webm').split(';')[0];
  _showOwnPreparing(true);
  var makePreview = (typeof window.NEXO_makeVideoPreview === 'function') ? window.NEXO_makeVideoPreview : _makeVideoPreview;
  console.log('[VIDEO] Enviar vídeo ' + Math.round(blob.size / 1024) + ' KB ' + mime + ' dur=' + (meta.duration || '?'));
  var tStart = Date.now();
  // v9.9.39: con Wi-Fi Direct el original va directo en segundos (sin previa ni HD aparte)
  // v9.9.42: si Wi-Fi Direct falla, el mismo mensaje sigue como previa + HD por Bluetooth (_videoViaBle)
  // F29: si Wi-Fi Direct es posible Y el original cabe, se pregunta Original / Ahorro (sin respuesta: Original, lo de siempre); sin Wi-Fi Direct no se pregunta
  var wdOk = _wdReach(contactId) && Math.ceil(blob.size / 3) * 4 <= WD_MAX_B64_BYTES;
  // G1 (CAMBIOS validador 16-12 18:20): «Ahorro» = SOLO la previa recodificada (sin origP ni HD), por la MISMA ruta: Wi-Fi Direct
  // primero y, si falla, esa misma previa por _sendFileFor (BT/LAN/internet). Sin previa (null/largo/error) → el Original de siempre.
  var askQ = (typeof window.NEXO_askVideoQuality === 'function') ? window.NEXO_askVideoQuality : askVideoQuality;
  var wdFirst = !wdOk ? Promise.resolve(null)
    : (videoNeedsAsk({ wdReach: true, fits: true }) ? askQ() : Promise.resolve('original')).then(function(q) {
      if (q !== 'ahorro') return cleanVideoBlob(blob);
      return makePreview(blob, meta.duration, { onProgress: _setOwnPreparingPct }).then(function(p) {
        if (p && !p.tooLong && p.size > 0) return _sendAhorro(p).catch(function(e) { // 1b2f224 (1): si Ahorro falla antes de salir, va el Original
          console.warn('[VIDEO] Ahorro falló (' + (e && e.message) + '): va el Original');
          return cleanVideoBlob(blob);
        });
        console.log('[VIDEO] Ahorro sin previa (' + (p && p.tooLong ? 'largo' : 'no salió') + '): va el Original');
        return cleanVideoBlob(blob);
      }, function() { return cleanVideoBlob(blob); });
    });
  function _sendAhorro(p) {
    var pMime = (p.type || 'video/webm').split(';')[0];
    return Promise.all([_blobToB64(p), p.thumb ? Promise.resolve(once ? null : p.thumb) : thumbOf(blob)]).then(function(r) {
      _showOwnPreparing(false);
      var pm = Object.assign({}, meta, { mime: pMime, format: _videoFormat(pMime), thumb: r[1] || null, wdOnly: true });
      console.log('[VIDEO] Ahorro: previa ' + Math.round(p.size / 1024) + ' KB por Wi-Fi Direct (respaldo: la misma por los demás caminos)');
      _sendAttachment('video', r[0], pm, {
        chat: chat,
        onWdFail: function(msgId) { _sendFileFor(contactId, msgId, 'video', r[0], Object.assign({}, pm, { wdOnly: false })); }
      });
      return 'ahorro';
    });
  }
  return wdFirst.then(function(cb) {
    if (cb === 'ahorro') return;
    // r2 (2): por Wi-Fi Direct solo va el original LIMPIO; si no se pudo limpiar (null) sigue la previa recodificada, nunca el crudo
    if (!cb) return _sendVideoPreviewPath();
    console.log('[VIDEO] Original limpio por Wi-Fi Direct (' + Math.round(cb.size / 1024) + ' KB)');
    return Promise.all([_blobToB64(cb), thumbOf(blob)]).then(function(r) {
      _showOwnPreparing(false);
      _sendAttachment('video', r[0], Object.assign({}, meta, { mime: mime, format: _videoFormat(mime), thumb: r[1] || null, wdOnly: true }), {
        chat: chat,
        onWdFail: function(msgId) { _videoViaBle(contactId, msgId, blob, meta, mime, makePreview, tStart); }
      });
    }).catch(function(e) { _showOwnPreparing(false); console.warn('[VIDEO] Error preparando vídeo:', e && e.message); _showPermissionError(t('media_video_fail_a', 'No se pudo preparar el vídeo (') + ((e && e.message) || 'error') + t('media_video_fail_b', '). Prueba con uno más corto, o envía una foto.')); });
  });
  function _sendVideoPreviewPath() {
  if (esNotas(contactId)) { // D-2: en mis notas, el original entero (nada de previa y HD aparte); limpio, por si luego se reenvía
    if (Math.ceil(blob.size / 3) * 4 > _maxB64For(contactId)) { _showOwnPreparing(false); _showPermissionError(_tooBigMessage(blob.size, contactId)); return Promise.resolve(); }
    return cleanVideoBlob(blob).catch(function() { return null; }).then(function(cl) {
      if (!cl && /mp4|quicktime/i.test(mime)) throw new Error('sin limpiar'); // i18n-ok: registro
      return Promise.all([_blobToB64(cl || blob), thumbOf(blob)]);
    }).then(function(r) {
      _showOwnPreparing(false);
      _sendAttachment('video', r[0], Object.assign({}, meta, { mime: mime, format: _videoFormat(mime), thumb: r[1] || null }), { chat: chat });
    }).catch(function(e) {
      _showOwnPreparing(false); console.warn('[VIDEO] Nota:', e && e.message); // i18n-ok: registro
      _showPermissionError(t('media_video_fail_a', 'No se pudo preparar el vídeo (') + ((e && e.message) || 'error') + t('media_video_fail_b', '). Prueba con uno más corto, o envía una foto.'));
    });
  }
  if (ready && blob.size <= MAX_BLE_FILE_BYTES) {
    console.log('[VIDEO] Foto con música: va tal cual (' + Math.round(blob.size / 1024) + ' KB)');
    return Promise.all([_blobToB64(blob), thumbOf(blob)]).then(function(r) {
      _showOwnPreparing(false);
      _sendAttachment('video', r[0], Object.assign({}, meta, { mime: mime, format: _videoFormat(mime), thumb: r[1] || null }), { chat: chat });
    }).catch(function(e) { _showOwnPreparing(false); console.warn('[VIDEO] Error preparando vídeo:', e && e.message); });
  }
  // P3·F3 (interino): por Wi-Fi/internet (el camino aguanta más que Bluetooth) un original que cabe en el tope del camino y en el de
  // vídeo va TAL CUAL, sin la previa 240p (que tardaba lo que el vídeo), pero solo tras quitarle ubicación y datos de aparato (c1).
  // Si el limpiador no reconoce el formato o algo no cuadra (null), NO sale el original y sigue la previa de siempre. Grupos y
  // Bluetooth solos siguen con previa + HD.
  var gsO = window.bleInterface && window.bleInterface.groups, maxO = _maxB64For(contactId);
  var origP = (maxO > MAX_BLE_B64_BYTES && !(gsO && gsO.isGroup(contactId)) && originalFits(blob.size, maxO, MAX_HD_B64_BYTES) && /mp4|quicktime/i.test(mime))
    ? cleanVideoBlob(blob) : Promise.resolve(null);
  return origP.then(function(clean) {
    if (!clean) return makePreview(blob, meta.duration, { onProgress: _setOwnPreparingPct });
    console.log('[VIDEO] Original limpio por Wi-Fi/internet sin previa (' + Math.round(clean.size / 1024) + ' KB)');
    return Promise.all([_blobToB64(clean), thumbOf(blob)]).then(function(r) {
      _showOwnPreparing(false);
      _sendAttachment('video', r[0], Object.assign({}, meta, { mime: mime, format: _videoFormat(mime), thumb: r[1] || null }), { chat: chat });
      return 'enviado';
    });
  }).then(function(preview) {
    if (preview === 'enviado') return;
    _showOwnPreparing(false);
    if (preview && preview.tooLong) {
      _showPermissionError(t('media_video_long_a', 'Vídeo demasiado largo para Bluetooth (') + Math.round(preview.duration) + t('media_video_long_b', ' s). Máximo ') + PREVIEW_MAX_SECONDS + ' s.');
      return;
    }
    if (!preview) {
      // Sin previa: el original SOLO si se puede limpiar (r2 3); si no, error al usuario (nunca el crudo con ©xyz)
      if (blob.size > MAX_BLE_FILE_BYTES) { _showPermissionError(_tooBigMessage(blob.size, contactId)); return; }
      return cleanVideoBlob(blob).then(function(cl) {
        if (!cl) throw new Error('sin limpiar');
        console.log('[VIDEO] Enviando el original limpio sin previa (' + Math.round(cl.size / 1024) + ' KB)');
        return Promise.all([_blobToB64(cl), thumbOf(blob)]).then(function(r) {
          _sendAttachment('video', r[0], Object.assign({}, meta, { mime: mime, format: _videoFormat(mime), thumb: r[1] || null }), { chat: chat });
        });
      });
    }
    var pMime = (preview.type || 'video/webm').split(';')[0];
    // HD: el recodificado a 720p si el original era grande; si no, el original
    return _hdBlobOf(preview, blob).then(function(hdBlob) {
    var hdMime = ((hdBlob && hdBlob.type) || mime).split(';')[0];
    var withHd = !!hdBlob && Math.ceil(hdBlob.size / 3) * 4 <= MAX_HD_B64_BYTES;
    // Ronda 2764: en un grupo el HD va a cada miembro cuando le llega la previa (group_media.js)
    var gsV = window.bleInterface && window.bleInterface.groups, inGroupV = !!(gsV && gsV.isGroup(contactId));
    if (!withHd) console.log('[VIDEO] Sin HD: ' + (hdBlob ? Math.round(hdBlob.size / 1024) + ' KB supera el límite' : 'el original no se pudo limpiar'));
    var thumbP = once ? Promise.resolve(null) : (preview.thumb ? Promise.resolve(preview.thumb) : _makeVideoThumb(blob, 320));
    return Promise.all([_blobToB64(preview), withHd ? _blobToB64(hdBlob) : Promise.resolve(null), thumbP]).then(function(r) {
      preview.thumb = r[2] || null;
      // v9.9.35: la burbuja propia se pinta desde una URL del archivo (antes decodificaba el base64 del
      // original en el hilo de la interfaz: ~1 s bloqueado al enviar)
      var displayUrl = null;
      try { if (hdBlob) { displayUrl = URL.createObjectURL(hdBlob); _objectURLRegistry.push(displayUrl); } } catch (e) {}
      var msgId = _sendAttachment('video', r[0], Object.assign({}, meta, { mime: pMime, format: _videoFormat(pMime), preview: !!r[1], hdSize: r[1] ? hdBlob.size : 0, thumb: preview.thumb || null }),
        r[1] ? { chat: chat, displayUrl: displayUrl, displayMime: hdMime } : { chat: chat });
      if (msgId && r[1] && inGroupV) registerGroupHd(contactId, msgId, r[1], hdMime, once);
      else if (msgId && r[1]) {
        _videoTimes[msgId] = { t0: tStart, previewKB: Math.round(preview.size / 1024), hdKB: Math.round(hdBlob.size / 1024) };
        _registerHd(contactId, msgId, r[1], hdMime, once);
      }
    });
    });
  }).catch(function(e) {
    _showOwnPreparing(false);
    console.warn('[VIDEO] Error preparando vídeo:', e && e.message);
    _showPermissionError(t('media_video_fail_a', 'No se pudo preparar el vídeo (') + ((e && e.message) || 'error') + t('media_video_fail_b', '). Prueba con uno más corto, o envía una foto.'));
  });
  }
}

// v9.9.42: el original no pudo ir por Wi-Fi Direct: el mensaje ya mostrado pasa a previa + HD por Bluetooth
export function _videoViaBle(cid, msgId, blob, meta, mime, makePreview, tStart) {
  console.log('[VIDEO] Wi-Fi Direct no funcionó: previa + HD por Bluetooth');
  var fail = function(txt) {
    _updateMessageStatus(msgId, 'failed');
    _updateMessageStorageStatus(msgId, 'failed', cid);
    if (txt) _showPermissionError(txt);
  };
  makePreview(blob, meta.duration).then(function(preview) {
    if (preview && preview.tooLong) { fail(t('media_video_long_a', 'Vídeo demasiado largo para Bluetooth (') + Math.round(preview.duration) + t('media_video_long_b', ' s). Máximo ') + PREVIEW_MAX_SECONDS + ' s.'); return; }
    if (!preview) {
      if (blob.size > MAX_BLE_FILE_BYTES) { fail(_tooBigMessage(blob.size, cid)); return; }
      // r2 (3): sin previa el original solo va limpio; si no se puede, el mensaje falla con el aviso de siempre (nunca el crudo)
      return cleanVideoBlob(blob).then(function(cl) {
        if (!cl) throw new Error('sin limpiar');
        return _blobToB64(cl);
      }).then(function(b64) {
        var m0 = Object.assign({}, meta, { mime: mime, format: _videoFormat(mime), wdOnly: false });
        _sendFileFor(cid, msgId, 'video', b64, m0);
      });
    }
    var pMime = (preview.type || 'video/webm').split(';')[0];
    return _hdBlobOf(preview, blob).then(function(hdBlob) {
    var hdMime = ((hdBlob && hdBlob.type) || mime).split(';')[0];
    var withHd = !!hdBlob && Math.ceil(hdBlob.size / 3) * 4 <= MAX_HD_B64_BYTES;
    var onceV = !!(meta && meta.once);   // 3163: el «ver una vez» sigue siéndolo por Bluetooth (y sin miniatura)
    var thumbP = onceV ? Promise.resolve(null) : (preview.thumb ? Promise.resolve(preview.thumb) : _makeVideoThumb(blob, 320));
    return Promise.all([_blobToB64(preview), withHd ? _blobToB64(hdBlob) : Promise.resolve(null), thumbP]).then(function(r) {
      var pm = Object.assign({}, meta, { mime: pMime, format: _videoFormat(pMime), preview: !!r[1], hdSize: r[1] ? hdBlob.size : 0, thumb: r[2] || null, wdOnly: false });
      return vaultReplaceAttachment(cid, msgId, r[0], pm).then(function() {
        _sendFileFor(cid, msgId, 'video', r[0], pm);
        if (r[1]) {
          _videoTimes[msgId] = { t0: tStart, previewKB: Math.round(preview.size / 1024), hdKB: Math.round(hdBlob.size / 1024) };
          _registerHd(cid, msgId, r[1], hdMime, onceV);
        }
      });
    });
    });
  }).catch(function(e) {
    console.warn('[VIDEO] Error preparando la previa:', e && e.message);
    fail(t('media_video_fail_a', 'No se pudo preparar el vídeo (') + ((e && e.message) || 'error') + t('media_video_fail_b', '). Prueba con uno más corto, o envía una foto.'));
  });
}

export function _registerHd(cid, msgId, hdB64, mime, once) {
  var ref = vaultHdFileName(msgId);
  _hdOutbox[msgId] = { cid: cid, mime: mime, b64: hdB64, once: !!once };
  vaultSaveFile(ref, hdB64);
  vaultSetMessageFields(cid, msgId, { hdRef: ref, hdStatus: 'pending', hdMime: mime });
  _setHdBadge(msgId, t('media_hd_waiting', 'HD en espera'));
}

// Emisor: manda el original cuando la previa ya llegó (o al reconectar si quedó a medias)
// 3163: once = el vídeo es «ver una vez» (de la memoria o, al reanudar, del mensaje guardado): el HD lleva la marca
export function _startHd(cid, msgId, once) {
  var bi = window.bleInterface || (window.NEXO.app && window.NEXO.app.bleInterface);
  if (!cid || !msgId || _hdInFlight[msgId] || !bi || typeof bi.sendFile !== 'function') return;
  _hdInFlight[msgId] = true;
  var entry = _hdOutbox[msgId] || {};
  var hdOnce = !!(once || entry.once);
  var getB64 = entry.b64 ? Promise.resolve(entry.b64) : vaultLoadFile(vaultHdFileName(msgId));
  getB64.then(function(b64) {
    if (!b64) { delete _hdInFlight[msgId]; return; }
    var mime = entry.mime || 'video/webm';
    console.log('[VIDEO] Enviando HD de ' + msgId + ' (' + Math.round(b64.length / 1024) + ' KB)');
    vaultSetMessageFields(cid, msgId, { hdStatus: 'sending' });
    if (_videoTimes[msgId]) _videoTimes[msgId].hdStart = Date.now();
    _setHdBadge(msgId, 'HD 0%');
    var hm = { type: 'video', hdFor: msgId, mime: mime, format: _videoFormat(mime), size: b64.length };
    if (hdOnce) hm.once = true;
    return bi.sendFile(cid, msgId + '_hd', b64, hm)
      .then(function() { _onHdSent(cid, msgId); })
      .catch(function(err) {
        delete _hdInFlight[msgId];
        console.warn('[VIDEO] HD interrumpido, se reintenta al reconectar:', err && err.message);
        vaultSetMessageFields(cid, msgId, { hdStatus: 'pending' });
        _setHdBadge(msgId, t('media_hd_waiting', 'HD en espera'));
      });
  }).catch(function() { delete _hdInFlight[msgId]; });
}

export function _onHdSent(cid, msgId) {
  var vt = _videoTimes[msgId];
  if (vt && vt.hdStart && !vt.done) {
    vt.done = true;
    var hdS = Math.max(1, Math.round((Date.now() - vt.hdStart) / 1000));
    console.log('[VIDEO] HD entregado en ' + hdS + ' s (' + vt.hdKB + ' KB, ' + Math.round(vt.hdKB * 4 / 3 / hdS * 10) / 10 + ' KB/s por radio); total ' + Math.round((Date.now() - vt.t0) / 1000) + ' s');
  }
  delete _hdInFlight[msgId];
  if (_hdOutbox[msgId]) delete _hdOutbox[msgId];
  vaultSetMessageFields(cid, msgId, { hdStatus: 'sent' });
  _setHdBadge(msgId, 'HD ✓');
}

// La previa se entregó por un reenvío (p.ej. tras reabrir la app): buscar si tiene HD pendiente
// F-191: corre con CADA ✓✓. Se mira solo el chat de ese mensaje (de); sin saberlo (la app se reabrió), uno por uno y hasta dar con él.
// Antes leía del disco el historial de todos los contactos cada vez (la caché guarda 20 chats).
export async function _resumeHdForMsg(msgId, de) {
  if (_hdInFlight[msgId]) return;
  var cs = de ? [{ nexoId: de }] : (typeof vaultLoadContacts === 'function' && vaultLoadContacts()) || [];
  for (var i = 0; i < cs.length; i++) {
    var cid = _normId(cs[i].nexoId || cs[i].deviceUUID), msgs = null;
    if (!cid) continue;
    try { msgs = await vaultLoadMessages(cid); } catch (e) { continue; }
    var m = (msgs || []).find(function(x) { return x.msgId === msgId; });
    if (!m) continue;
    if (m._own && m.hdRef && m.hdStatus !== 'sent') _startHd(cid, msgId, !!(m.attachmentMeta && m.attachmentMeta.once));
    return;
  }
}

export function _resumeHdTransfers(cid) {
  if (!cid) return;
  vaultLoadMessages(cid).then(function(msgs) {
    (msgs || []).forEach(function(m) {
      if (m._own && m.hdRef && (m.hdStatus === 'pending' || m.hdStatus === 'sending') &&
          (m.status === 'delivered' || m.status === 'read')) _startHd(cid, m.msgId, !!(m.attachmentMeta && m.attachmentMeta.once));
    });
  }).catch(function() {});
}

// Receptor: el HD sustituye a la previa del mismo mensaje
// Ronda 2764: el HD de un vídeo de grupo (msgId = la copia 'gm…_xxxxxxxx') va al chat del grupo
// 3163: un vídeo «ver una vez» conserva la marca con el HD (vaultReplaceAttachment mezcla la meta); si ya se ABRIÓ, el HD que llega
// tarde se tira (no se guarda: no revive), y un HD «ver una vez» sin su previa no se guarda como vídeo (se vio o se borró)
// rxId (S-29): el id con que llegó el HD; su ✓✓ espera a que esté en el disco
export function _applyHdUpgrade(cid, msgId, payload, meta, rxId, de) {
  var mime = (meta.mime || 'video/webm').split(';')[0];
  var chat = cid, bi = window.bleInterface;
  var p = (isGroupWire(msgId) ? videoGroupChatOf(cid, msgId) : Promise.resolve(null)).then(function(gid) {
    chat = gid || cid;
    return gid ? vaultLoadMessages(gid) : null;
  }).then(function(l) {
    // F-84: en un grupo todos conocen el id de un mensaje: el HD solo lo pone quien mandó ese vídeo
    var m = l && l[idxDe(l, msgId, de || cid)], autor = m ? _normId(m.senderNexoId || '') : '';
    if (m && (m._own || (autor && autor !== _normId(de || cid)))) { console.warn('[VIDEO] HD de ' + msgId + ' que no es de quien mandó el vídeo: descartado'); return 'ajeno'; } // i18n-ok: registro
    if (m) msgId = m.msgId; // F-84c: el suyo, aunque otro ocupara antes ese id
    return vaultReplaceAttachment(chat, msgId, payload, { mime: mime, format: _videoFormat(mime), hd: true, preview: false });
  }).then(function(ok) {
    if (ok === 'onceSeen') { console.log('[VIDEO] HD de ' + msgId + ' descartado: era «ver una vez» y ya se abrió'); return; }
    if (ok === 'quitado') { console.log('[VIDEO] HD de ' + msgId + ' descartado: su archivo se quitó para liberar espacio'); return; } // D-13 · i18n-ok: registro
    if (ok === 'ajeno') return;
    if (ok === 'deleted') { console.log('[VIDEO] HD de ' + msgId + ' descartado: el otro lo eliminó para todos'); return; } // 3175
    if (!ok && meta.once) { console.log('[VIDEO] HD «ver una vez» de ' + msgId + ' sin su previa: no se guarda'); return 'fuera'; }
    if (!ok && isGroupWire(msgId) && bi && bi.groups && bi.groups.all().some(function(g) { return vaultBorradoPorMi(g.id, msgId); })) return; // S-29: borré ese vídeo del grupo
    if (!ok && isGroupWire(msgId) && !_isBLEContact(cid)) return; // F-84: de un miembro que no es contacto: sin su previa no abre un chat 1 a 1 (queda sin ✓✓)
    if (!ok) {
      // Sin la previa guardada: se guarda como vídeo normal
      _handleIncomingMessage({ msgId: msgId, messageId: msgId, attachmentType: 'video', attachmentPayload: payload,
        attachmentMeta: Object.assign({}, meta, { mime: mime, format: _videoFormat(mime), hd: true, hdFor: null }),
        senderNexoId: cid, senderName: meta.f || 'NEXO', _own: false, status: 'delivered', timestamp: meta.rxTs || meta.ts || Date.now() });
      return;
    }
    console.log('[VIDEO] HD recibido para ' + msgId);
    _swapVideoInBubble(msgId, payload, mime);
    _setHdBadge(msgId, 'HD');
  });
  if (rxId && bi) rxApunta(bi, rxId, p.then(function(v) { return v === 'fuera' || window.vaultMessagesDurable(chat, msgId); }), de); // 'fuera': no se va a guardar nunca: se confirma, o el otro lo repetiría sin fin
  else p.catch(function() {});
}

export function _swapVideoInBubble(msgId, payload, mime) {
  var bubble = document.querySelector('.message[data-msg-id="' + msgId + '"]');
  var wrap = bubble && bubble.querySelector('.video-attachment');
  if (!wrap) return;
  try {
    var src = URL.createObjectURL(_b64ToBlob(payload, mime));
    _objectURLRegistry.push(src);
    wrap.dataset.src = src;
    wrap.dataset.fullscreenSrc = src;
  } catch (e) { console.warn('[VIDEO] No se pudo poner el HD en la burbuja:', e && e.message); }
}

export function _setHdBadge(msgId, text) {
  var bubble = document.querySelector('.message[data-msg-id="' + msgId + '"]');
  var wrap = bubble && bubble.querySelector('.video-attachment');
  if (!wrap) return;
  var b = wrap.querySelector('.hd-badge');
  if (!b) {
    b = document.createElement('span');
    b.className = 'hd-badge';
    b.style.cssText = 'position:absolute;top:6px;left:6px;padding:2px 6px;border-radius:8px;background:rgba(0,0,0,0.6);color:#fff;font-size:11px;pointer-events:none;';
    wrap.appendChild(b);
  }
  b.textContent = text;
}
