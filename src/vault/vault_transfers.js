import { VAULT_TRANSFERS_PREFIX, _normId, _transferCache, _nativePlugin, _safeNativeCall, _msgCache, VAULT_OUTGOING_PREFIX, _outgoingCache, _withOutLock } from './vault_shared.js';
import { vaultLoadMessages, vaultAppendMessage } from './vault_messages.js';
// vault_manager.js — TRANSFERENCIAS: archivos que llegan a trozos y registro de los que salen.
// Reestructuración 15-11: movido TAL CUAL desde vault_manager.js (que lo sigue exportando).
function _transferFileName(contactNexoId) {
  return VAULT_TRANSFERS_PREFIX + _normId(contactNexoId) + '.json';
}
// 07-12 (pérdida de datos, mismo patrón que A2): ANTES un registro de transferencias que no se podía LEER (Keystore aún no listo, E/S)
// se tomaba como vacío y el siguiente cambio lo escribía encima (las transferencias en curso, perdidas). AHORA queda «sin leer»: lo
// cambiado espera en memoria (_unread) y, al poder leerlo (reintento solo), se une con lo del disco (lo de memoria manda) y se guarda.
// Una lista sacada mientras estaba sin leer lleva la marca _nxUnread: si se guarda después, se une con lo ya leído. Prueba ajustespisados.js.
var _unread = new Map(), _unreadT = new Map(); // archivo → lista en memoria; archivo → { timer, n }
var TR_RETRY_MS = [1000, 3000, 10000, 30000, 60000];
function _union(disk, mem) {
  var out = (disk || []).slice(), pos = {};
  out.forEach(function(t, i) { if (t && t.transferId) pos[t.transferId] = i; });
  (mem || []).forEach(function(t) { var i = t && t.transferId ? pos[t.transferId] : undefined; if (i === undefined) { if (t && t.transferId) pos[t.transferId] = out.length; out.push(t); } else out[i] = t; });
  return out;
}
function _flag(list) { try { Object.defineProperty(list, '_nxUnread', { value: true }); } catch (e) {} return list; }
// → lista | null (no hay). LANZA si no se pudo leer. Lo que no es JSON cuenta como vacío (no se arregla reintentando).
async function _readList(file, field) {
  var r = await _safeNativeCall(_nativePlugin(), 'loadFromFile', { filename: file });
  if (!(r && r.exists && r.content)) return null;
  try { var d = JSON.parse(r.content); return Array.isArray(d && d[field]) ? d[field] : []; } catch (e) { return []; }
}
function _unreadFail(file, e, retry) {
  if (!_unread.has(file)) { _unread.set(file, []); console.warn('[VaultManager] ' + file + ' NO LEÍDO (' + ((e && e.message) || e) + '): no se escribe encima; reintento'); } // i18n-ok: registro
  var st = _unreadT.get(file) || { n: 0 };
  if (st.timer) return;
  st.timer = setTimeout(function() { st.timer = null; retry(); }, TR_RETRY_MS[Math.min(st.n++, TR_RETRY_MS.length - 1)]);
  _unreadT.set(file, st);
}
async function _loadTransfers(contactNexoId) {
  if (!contactNexoId) return [];
  var cid = _normId(contactNexoId), file = _transferFileName(cid);
  var cached = _transferCache.get(cid);
  if (cached !== undefined) return cached.slice();
  var plugin = _nativePlugin();
  if (!plugin) return [];
  var transfers;
  try { transfers = await _readList(file, 'transfers'); } catch (e) {
    _unreadFail(file, e, function() { _loadTransfers(cid); });
    return _flag(_unread.get(file).slice());
  }
  if (_unread.has(file)) { // se pudo leer: se une con lo cambiado entretanto
    var mem = _unread.get(file); _unread.delete(file); _unreadT.delete(file);
    transfers = _union(transfers || [], mem);
    if (mem.length) _persistTransfers(cid, transfers); else _transferCache.set(cid, transfers.slice());
    return transfers.slice();
  }
  if (!transfers) { if (_transferCache.get(cid) === undefined) _transferCache.set(cid, []); return []; } // F-275: que no hay nada también se recuerda; se releía cada vez
  _transferCache.set(cid, transfers.slice());
  return transfers;
}
function _persistTransfers(contactNexoId, transfers) {
  var plugin = _nativePlugin();
  if (!plugin) return;
  var cid = _normId(contactNexoId), file = _transferFileName(cid);
  if (_unread.has(file)) { _unread.set(file, transfers.slice(-100)); _unreadFail(file, null, function() { _loadTransfers(cid); }); return; } // 07-12
  if (transfers._nxUnread) transfers = _union(_transferCache.get(cid) || [], transfers);
  var toSave = transfers.slice(-100);
  _transferCache.set(cid, toSave.slice());
  _safeNativeCall(plugin, 'saveToFile', {
    filename: _transferFileName(cid),
    content: JSON.stringify({ transfers: toSave, savedAt: Date.now() })
  }).catch(function(e) { console.warn('[VaultManager] fallo al guardar transferencias (R2) de ' + cid + ': ' + ((e && e.message) || e)); }); // R2: no tragar en silencio
}
export async function vaultCreateTransfer(contactNexoId, transferId, type, totalChunks, meta) {
  if (!contactNexoId || !transferId || !type || !totalChunks) return null;
  // Robustez (auditoría 2805, misma clase que el DoS de ble_ack.js): un totalChunks disparatado haría un array/
  // cadena de miles de millones (congelación/OOM). Igual que MAX_CHUNKS: el mensaje más grande son ~158k trozos.
  if (totalChunks > 300000) return null;
  var cid = _normId(contactNexoId);
  var transfers = await _loadTransfers(cid);
  var existing = transfers.find(function(t) { return t.transferId === transferId; });
  if (existing) return existing;
  var now = Date.now();
  var maskArr = [];
  for (var i = 0; i < totalChunks; i++) maskArr.push('0');
  var transfer = {
    transferId: transferId, type: type, status: 'receiving',
    totalChunks: totalChunks, receivedChunks: 0, receivedMask: maskArr.join(''),
    chunks: [], meta: meta || {},
    senderNexoId: (meta && meta.senderNexoId) ? meta.senderNexoId : ((meta && meta.from) ? meta.from : ''),
    createdAt: now, updatedAt: now, expiresAt: now + 86400000
  };
  transfers.push(transfer);
  _persistTransfers(cid, transfers);
  return transfer;
}
export async function vaultAppendChunk(contactNexoId, transferId, index, data, totalChunks, meta) {
  if (!contactNexoId || !transferId || typeof index !== 'number' || data === undefined || data === null) return false;
  var cid = _normId(contactNexoId);
  var transfers = await _loadTransfers(cid);
  var t = transfers.find(function(tr) { return tr.transferId === transferId; });
  if (!t) {
    if (!totalChunks || totalChunks <= 0) return false;
    if (totalChunks > 300000) return false; // Robustez 2805: mismo tope que MAX_CHUNKS (evita array/cadena gigante → ANR)
    var now = Date.now();
    var maskArr = [];
    for (var i = 0; i < totalChunks; i++) maskArr.push('0');
    t = {
      transferId: transferId, type: 'chat', status: 'receiving',
      totalChunks: totalChunks, receivedChunks: 0, receivedMask: maskArr.join(''),
      chunks: [], meta: meta || {}, senderNexoId: cid,
      createdAt: now, updatedAt: now, expiresAt: now + 86400000
    };
    transfers.push(t);
  }
  var already = t.chunks.some(function(c) { return c.idx === index; });
  if (already) return true;
  t.chunks.push({ idx: index, data: String(data) });
  t.receivedChunks++;
  var maskArr = t.receivedMask.split('');
  if (index >= 0 && index < maskArr.length) maskArr[index] = '1';
  t.receivedMask = maskArr.join('');
  t.updatedAt = Date.now();
  if (t.receivedChunks >= t.totalChunks) t.status = 'complete';
  _persistTransfers(cid, transfers);
  return true;
}
export async function vaultGetTransfer(contactNexoId, transferId) {
  if (!contactNexoId || !transferId) return null;
  var cid = _normId(contactNexoId);
  var transfers = await _loadTransfers(cid);
  return transfers.find(function(tr) { return tr.transferId === transferId; }) || null;
}
export async function vaultGetIncompleteTransfers(contactNexoId) {
  if (!contactNexoId) return [];
  var cid = _normId(contactNexoId);
  var transfers = await _loadTransfers(cid);
  return transfers.filter(function(t) { return t.status !== 'complete'; });
}
export async function vaultGetAllTransfers(contactNexoId) {
  if (!contactNexoId) return [];
  return _loadTransfers(_normId(contactNexoId));
}
export async function vaultCompleteTransfer(contactNexoId, transferId) {
  if (!contactNexoId || !transferId) return null;
  var cid = _normId(contactNexoId);
  var transfers = await _loadTransfers(cid);
  var idx = transfers.findIndex(function(t) { return t.transferId === transferId; });
  if (idx < 0) return null;
  var t = transfers[idx];
  if (t.status !== 'complete' && t.receivedChunks < t.totalChunks) {
    console.warn('[VaultManager] CompleteTransfer: incompleta', transferId, t.receivedChunks + '/' + t.totalChunks);
    return null;
  }
  t.chunks.sort(function(a, b) { return a.idx - b.idx; });
  var assembled = '';
  for (var i = 0; i < t.chunks.length; i++) assembled += t.chunks[i].data || '';
  var msg = {
    msgId: t.transferId, messageId: t.transferId,
    text: assembled, content: assembled,
    senderNexoId: t.senderNexoId || (t.meta && t.meta.from) || '',
    senderName: (t.meta && t.meta.fromName) || (t.meta && t.meta.senderName) || 'NEXO',
    timestamp: (t.meta && t.meta.ts) ? t.meta.ts : t.createdAt,
    seq: (t.meta && typeof t.meta.seq === 'number') ? t.meta.seq : 0,
    status: 'delivered', _own: false,
    type: t.type === 'file' ? 'file' : 'text',
    attachmentType: null, attachmentPayload: null, attachmentMeta: null
  };
  if (t.type === 'file') {
    msg.attachmentPayload = assembled; msg.text = '[Archivo]'; msg.content = '[Archivo]';
    msg.attachmentMeta = {
      fileName: (t.meta && t.meta.fileName) ? t.meta.fileName : 'archivo',
      mimeType: (t.meta && t.meta.mimeType) ? t.meta.mimeType : 'application/octet-stream',
      totalSize: (t.meta && t.meta.totalSize) ? t.meta.totalSize : assembled.length,
      checksum: (t.meta && t.meta.checksum) ? t.meta.checksum : ''
    };
  }
  // FIX v2.2.3: main.js ya guarda el adjunto completo (fileComplete); no pisarlo con '[Archivo]'
  var currentMsgs = _msgCache.has(cid) ? _msgCache.get(cid) : (await vaultLoadMessages(cid));
  var alreadySaved = currentMsgs.some(function(m) { return m.msgId === t.transferId; });
  if (!alreadySaved) await vaultAppendMessage(contactNexoId, msg);
  transfers.splice(idx, 1);
  _persistTransfers(cid, transfers);
  console.log('[VaultManager] Transferencia completada y movida al historial:', transferId);
  return msg;
}
export async function vaultCancelTransfer(contactNexoId, transferId) {
  if (!contactNexoId || !transferId) return false;
  var cid = _normId(contactNexoId);
  var transfers = await _loadTransfers(cid);
  var idx = transfers.findIndex(function(t) { return t.transferId === transferId; });
  if (idx < 0) return false;
  transfers.splice(idx, 1);
  _persistTransfers(cid, transfers);
  return true;
}
export async function vaultCleanupTransfers(contactNexoId, maxAgeMs) {
  if (!contactNexoId) return 0;
  var cid = _normId(contactNexoId);
  var transfers = await _loadTransfers(cid);
  var now = Date.now();
  var limit = maxAgeMs || 86400000;
  var before = transfers.length;
  transfers = transfers.filter(function(t) {
    var age = now - (t.updatedAt || t.createdAt || 0);
    var expired = t.expiresAt && t.expiresAt < now;
    return age < limit && !expired;
  });
  var removed = before - transfers.length;
  if (removed > 0) _persistTransfers(cid, transfers);
  return removed;
}
function _outgoingFileName(contactNexoId) {
  return VAULT_OUTGOING_PREFIX + _normId(contactNexoId) + '.json';
}
// 3004 (investigación de fondo 11-11, cierre del S24 con un APK de 25,9 MB): el registro de salientes de un contacto es UN
// archivo JSON que se reescribe ENTERO por el puente de Capacitor en cada cambio. Con el contenido de un archivo grande dentro
// (35 M caracteres por APK; 71 M con dos) el nativo lo analiza en el hilo principal y la app muere sin rastro (OutOfMemoryError,
// MessageHandler.java:54). Regla: el contenido de un ARCHIVO DEL USUARIO (id msg… sin sufijo) que no quepa en OUT_INLINE_MAX
// caracteres NO se guarda aquí: ya está en su adjunto (nexo_att_…) y en el historial como pendiente, y lo reenvía el reenvío de
// pendientes. Los registros así que ya existan en el teléfono se purgan al leer, igual que los caducados (expiresAt, que se
// escribía y nunca se aplicaba).
export var OUT_INLINE_MAX = 2000000;
function _isUserFileTransferId(id) { return /^msg[0-9a-z]+$/i.test(String(id || '')); }
function _chunksChars(chunks) {
  var n = 0;
  (chunks || []).forEach(function(c) { n += String(typeof c === 'string' ? c : ((c && (c.data || c.d)) || '')).length; });
  return n;
}
function _purgeOutgoing(cid, list) {
  var now = Date.now(), keep = [], drop = [];
  list.forEach(function(o) {
    if (!o) return;
    var big = o.type === 'file' && _isUserFileTransferId(o.transferId) && _chunksChars(o.chunks) > OUT_INLINE_MAX;
    var expired = o.expiresAt && o.expiresAt < now;
    if (big || expired) drop.push((big ? 'grande ' : 'caducado ') + String(o.transferId || '?').slice(-10)); else keep.push(o);
  });
  if (drop.length) console.log('[VaultManager] Salientes de ' + cid + ': se quitan ' + drop.length + ' registro(s) (' + drop.join(', ') + '); los archivos siguen pendientes en el historial');
  return { keep: keep, purged: drop.length };
}
async function _loadOutgoingTransfers(contactNexoId) {
  if (!contactNexoId) return [];
  var cid = _normId(contactNexoId);
  var cached = _outgoingCache.get(cid);
  if (cached !== undefined) return cached.slice();
  var plugin = _nativePlugin();
  if (!plugin) return [];
  var file = _outgoingFileName(cid), out;
  try { out = await _readList(file, 'outgoing'); } catch (e) { // 07-12: sin leer (ver _loadTransfers)
    _unreadFail(file, e, function() { _withOutLock(cid, function() { return _loadOutgoingTransfers(cid); }); });
    return _flag(_unread.get(file).slice());
  }
  var mem = _unread.get(file), joined = !!mem;
  if (joined) { _unread.delete(file); _unreadT.delete(file); out = _union(out || [], mem); }
  if (!out) { if (_outgoingCache.get(cid) === undefined) _outgoingCache.set(cid, []); return []; }
  var pg = _purgeOutgoing(cid, out);
  if (pg.purged || (joined && mem.length)) { _persistOutgoingTransfers(cid, pg.keep); return pg.keep.slice(); }
  _outgoingCache.set(cid, out.slice());
  return out;
}
function _persistOutgoingTransfers(contactNexoId, outgoing) {
  var plugin = _nativePlugin();
  if (!plugin) return;
  var cid = _normId(contactNexoId), file = _outgoingFileName(cid);
  if (_unread.has(file)) { _unread.set(file, outgoing.slice(-50)); _unreadFail(file, null, function() { _withOutLock(cid, function() { return _loadOutgoingTransfers(cid); }); }); return; } // 07-12
  if (outgoing._nxUnread) outgoing = _union(_outgoingCache.get(cid) || [], outgoing);
  var toSave = outgoing.slice(-50);
  _outgoingCache.set(cid, toSave.slice());
  _safeNativeCall(plugin, 'saveToFile', {
    filename: _outgoingFileName(cid),
    content: JSON.stringify({ outgoing: toSave, savedAt: Date.now() })
  }).catch(function(e) { console.warn('[VaultManager] fallo al guardar transferencias salientes (R2) de ' + cid + ': ' + ((e && e.message) || e)); }); // R2: no tragar en silencio
}
export async function vaultCreateOutgoingTransfer(contactNexoId, transferId, type, totalChunks, chunks, meta, deviceId) {
  if (!contactNexoId || !transferId || !type || !totalChunks || !chunks) return null;
  var cid = _normId(contactNexoId);
  // 3004: un archivo grande del usuario no entra en el registro (ver OUT_INLINE_MAX): lo cubre el reenvío de pendientes
  if (type === 'file' && _isUserFileTransferId(transferId) && _chunksChars(chunks) > OUT_INLINE_MAX) return null;
  return _withOutLock(cid, async function() {
    var outgoing = await _loadOutgoingTransfers(cid);
    var existing = outgoing.find(function(o) { return o.transferId === transferId; });
    if (existing) return existing;
    var now = Date.now();
    var mask = [];
    for (var i = 0; i < totalChunks; i++) mask.push('0');
    var zeroMask = mask.join('');
    var record = {
      transferId: transferId, type: type, status: 'sending',
      totalChunks: totalChunks, chunks: chunks.slice(),
      sentMask: zeroMask, ackMask: zeroMask,
      meta: meta || {}, deviceId: deviceId || '',
      createdAt: now, updatedAt: now, expiresAt: now + 86400000,
      blockAckTimeouts: 0
    };
    outgoing.push(record);
    _persistOutgoingTransfers(cid, outgoing);
    return record;
  });
}
export async function vaultSetOutgoingChunkAcked(contactNexoId, transferId, sentMask, ackMask) {
  if (!contactNexoId || !transferId) return false;
  var cid = _normId(contactNexoId);
  return _withOutLock(cid, async function() {
    var outgoing = await _loadOutgoingTransfers(cid);
    var o = outgoing.find(function(x) { return x.transferId === transferId; });
    if (!o) return false;
    if (sentMask !== undefined) o.sentMask = sentMask;
    if (ackMask !== undefined) o.ackMask = ackMask;
    o.updatedAt = Date.now();
    _persistOutgoingTransfers(cid, outgoing);
    return true;
  });
}
export async function vaultIncrementOutgoingTimeout(contactNexoId, transferId) {
  if (!contactNexoId || !transferId) return false;
  var cid = _normId(contactNexoId);
  return _withOutLock(cid, async function() {
    var outgoing = await _loadOutgoingTransfers(cid);
    var o = outgoing.find(function(x) { return x.transferId === transferId; });
    if (!o) return false;
    o.blockAckTimeouts = (o.blockAckTimeouts || 0) + 1;
    o.updatedAt = Date.now();
    _persistOutgoingTransfers(cid, outgoing);
    return true;
  });
}
export async function vaultGetOutgoingTransfer(contactNexoId, transferId) {
  if (!contactNexoId || !transferId) return null;
  var cid = _normId(contactNexoId);
  var outgoing = await _loadOutgoingTransfers(cid);
  return outgoing.find(function(o) { return o.transferId === transferId; }) || null;
}
export async function vaultGetPendingOutgoingTransfers(contactNexoId) {
  if (!contactNexoId) return [];
  var cid = _normId(contactNexoId);
  var outgoing = await _loadOutgoingTransfers(cid);
  return outgoing.filter(function(o) { return o.status !== 'complete' && o.status !== 'failed'; });
}
export async function vaultRemoveOutgoingTransfer(contactNexoId, transferId) {
  if (!contactNexoId || !transferId) return false;
  var cid = _normId(contactNexoId);
  return _withOutLock(cid, async function() {
    var outgoing = await _loadOutgoingTransfers(cid);
    var idx = outgoing.findIndex(function(o) { return o.transferId === transferId; });
    if (idx < 0) return false;
    outgoing.splice(idx, 1);
    _persistOutgoingTransfers(cid, outgoing);
    return true;
  });
}
/** Se borró el mensaje: fuera su envío a medias, y el del original en HD de un vídeo. */
export function sinEnvio(cid, id) { [id, id + '_hd'].forEach(function(x) { vaultRemoveOutgoingTransfer(cid, x).catch(function() {}); }); }
export async function vaultSetOutgoingStatus(contactNexoId, transferId, status) {
  if (!contactNexoId || !transferId) return false;
  var cid = _normId(contactNexoId);
  return _withOutLock(cid, async function() {
    var outgoing = await _loadOutgoingTransfers(cid);
    var o = outgoing.find(function(x) { return x.transferId === transferId; });
    if (!o) return false;
    o.status = status;
    o.updatedAt = Date.now();
    _persistOutgoingTransfers(cid, outgoing);
    return true;
  });
}
// 3004 — FRENO DE BUCLE DE ARRANQUE (investigación 11-11): si la app muere mientras manda un archivo grande, el mensaje sigue
// pendiente y cada arranque lo vuelve a intentar a los ~3 s, y vuelve a morir. Antes de cada intento grande se anota el intento
// (archivo pequeño, esperando a que llegue al disco) y al terminar el intento (bien o mal, sin morir) se borra. Si al arrancar un
// mensaje acumula BIGSEND_MAX_TRIES intentos sin terminar en los últimos BIGSEND_WINDOW_MS, no se reintenta solo: queda para que
// el usuario toque «reintentar» (que borra la cuenta).
export var BIGSEND_MIN_CHARS = 2000000;
export var BIGSEND_MAX_TRIES = 2;
export var BIGSEND_WINDOW_MS = 600000;
// (a) 15-12 (diag 3434, 4 pendientes de 51 h): en vez de ventana fija y «falló» para siempre, retroceso acotado tipo Signal
// JobManager: tras BIGSEND_MAX_TRIES intentos muertos espera 1 → 5 → 30 min (tope 30) y se reintenta solo; un cambio de camino
// (o reconexión) salta la espera. Final: BIGSEND_TOPE_MS (7 días, TTL del buzón) → «no entregado» visible (cond. t4 del validador).
// 14 E7a: los escalones 1 → 5 → 30 min viven en el calendario común (src/core/ruta/calendario.js esperaGrande)
export var BIGSEND_TOPE_MS = 7 * 24 * 3600000;

// Para las otras piezas de vault_manager.js
export { _loadOutgoingTransfers, _persistOutgoingTransfers };
