// vault_olvida.js — F-90 (dueño 23-12): eliminar a un contacto borra TODO lo suyo de este teléfono: la conversación (vivo, bloques, índice y
// pendientes), sus archivos y miniaturas, lo que iba a medias en los dos sentidos y lo que se guardaba de su perfil. Quedan solo los ids
// (marcas de «eliminar para mí»), para que la sincronía no devuelva la conversación si se le vuelve a agregar.
// Se queda: (a) la copia para él de lo que escribí en un grupo que compartimos (groups.js la guarda, oculta, en su chat) y (b) si ya se le
// volvió a agregar mientras se borraba, lo llegado después de eliminarlo.
// No se usa al unir un contacto reinstalado con su NEXO ID nuevo: allí los archivos pasan al otro chat.
import { VAULT_MESSAGES_PREFIX, VAULT_OUTGOING_PREFIX, VAULT_TRANSFERS_PREFIX, _msgCache, _msgLoading, _nativePlugin, _normId, _outgoingCache, _safeNativeCall, _transferCache, _withMsgLock, _withOutLock } from './vault_shared.js';
import { TOMB_FILE, _deleteMessageFiles, _msgRetry, _noteGone, _persistTimers, _segs, _tombPut, _tombsLoad, _unsaved, _wChain, vaultLoadMessages, vaultSaveFile, vaultSaveMessages } from './vault_messages.js';
import { pendOlvida, pendWasBad } from './vault_msgs_pend.js';
import { pendIdxNote } from './vault_pend_idx.js';
import { miosOlvida } from './vault_mios.js';
import { vaultBigxOlvida } from './vault_big.js';
import { vaultLoadContacts } from './vault_contacts.js';
import { vaultGetPendingOutgoingTransfers, vaultRemoveOutgoingTransfer } from './vault_transfers.js';

var NX_RE = /^nx[0-9a-z]{8}$/, COPIA_RE = /^gm[0-9a-z]+_[0-9a-z]{8}(?:_hd)?$/, SYNC_RE = /^msg_?\d{13}/;
// Archivos que llevan su NEXO ID y son solo suyos
var SUYOS = ['nexo_prof_', 'nexo_psi_', 'nexo_status_', 'nexo_wp_c_', 'nexo_av_', 'nexo_avb_'];

function _borra(pl, f) { return _safeNativeCall(pl, 'deleteFile', { filename: f }).catch(function() {}); }
function _contactos() { return vaultLoadContacts() || []; }
function _esta(cid) { return _contactos().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === cid; }); }
// nada de lo que esperaba a escribirse, ni una lectura en marcha, vuelve a crear los archivos
function _memoria(cid) {
  var t = _persistTimers.get(cid); if (t) { clearTimeout(t); _persistTimers.delete(cid); }
  var r = _msgRetry.get(cid); if (r) { clearTimeout(r.timer); _msgRetry.delete(cid); }
  _unsaved.delete(cid); _msgCache.delete(cid); _segs.delete(cid); _msgLoading.delete(cid);
}
function _marcas(cid, ids) { // en una sola escritura (un chat puede tener miles)
  ids = ids.filter(function(id) { return SYNC_RE.test(id); });
  return !ids.length ? Promise.resolve() : _tombsLoad().then(function(t) {
    if (!t) return;
    ids.forEach(function(id) { _tombPut(t, cid, id); });
    return vaultSaveFile(TOMB_FILE, JSON.stringify(t));
  }).catch(function() {});
}

// at: cuándo se eliminó. grupo: comparte un grupo conmigo
export function vaultOlvidaChat(nexoId, at, grupo) {
  var cid = _normId(nexoId), pl = _nativePlugin(), n = 0, sigue = function(id) { return !!grupo && COPIA_RE.test(String(id || '')); };
  if (!NX_RE.test(cid) || !pl) return Promise.resolve(false);
  return _withMsgLock(cid, async function() {
    var msgs = await vaultLoadMessages(cid), malo = pendWasBad(cid), otra = _esta(cid);
    var queda = msgs.filter(function(m) { return (m._own && sigue(m.msgId)) || (otra && at && (m.timestamp || 0) > at); }), fuera = msgs.filter(function(m) { return queda.indexOf(m) < 0; });
    n = fuera.length;
    fuera.slice(-200).forEach(function(m) { _noteGone(m.msgId); });
    fuera.forEach(function(m) { if (m.attachmentType || m.attachmentRef || m.hdRef || m.attachmentMeta) _deleteMessageFiles(m, m.msgId); });
    await _marcas(cid, fuera.filter(function(m) { return !m.hidden; }).map(function(m) { return m.msgId; }));
    if (_wChain.has(cid)) await _wChain.get(cid);
    if (!otra) miosOlvida(cid);
    var l = await _safeNativeCall(pl, 'listFiles', {}).catch(function() { return null; }), pre = VAULT_MESSAGES_PREFIX + cid + '.', suyos = SUYOS.map(function(p) { return p + cid + '.json'; });
    // un chat que no se pudo leer: sus adjuntos se conocen por el nombre (si no se unió a otro contacto, que ahora los tendría)
    var adj = malo && !_contactos().some(function(c) { return _normId(c.mergedFrom) === cid; }) ? new RegExp('^nexo_[a-z]+_msg.*_' + cid + '\\.') : null;
    var fs = ((l && l.files) || []).map(function(f) { return String((f && f.name) || f); }).filter(function(f) { return (!queda.length && f.indexOf(pre) === 0) || (!otra && suyos.indexOf(f) >= 0) || (adj && adj.test(f)); });
    if (!queda.length) { await pendOlvida(cid); _memoria(cid); }
    await Promise.all(fs.map(function(f) { return _borra(pl, f); }));
    if (!queda.length) { _memoria(cid); pendIdxNote(cid, []); }
    return queda;
  }).then(function(queda) {
    // con algo que se queda: el chat pasa a ser solo eso (los bloques vacíos se borran al escribirlo)
    return queda.length ? vaultSaveMessages(cid, queda) : null;
  }).then(async function() {
    if (grupo) {
      var tx = await vaultGetPendingOutgoingTransfers(cid);
      for (var i = 0; i < tx.length; i++) if (!sigue(tx[i].transferId)) await vaultRemoveOutgoingTransfer(cid, tx[i].transferId);
    } else await _withOutLock(cid, function() {
      _outgoingCache.delete(cid); _transferCache.delete(cid);
      return Promise.all([_borra(pl, VAULT_OUTGOING_PREFIX + cid + '.json'), _borra(pl, VAULT_TRANSFERS_PREFIX + cid + '.json')]);
    });
    await vaultBigxOlvida(cid, sigue);
    console.log('[VaultManager] ' + cid + ' eliminado: ' + n + ' mensaje(s) y sus archivos borrados'); // i18n-ok: registro
    return true;
  });
}
