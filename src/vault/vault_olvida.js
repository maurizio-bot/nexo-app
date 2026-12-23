// vault_olvida.js — F-90 (dueño 23-12): eliminar a un contacto borra TODO lo suyo de este teléfono: la conversación (vivo, bloques, índice y
// pendientes), sus archivos y miniaturas, lo que iba a medias en los dos sentidos y lo que se guardaba de su perfil. Quedan solo los ids
// (marcas de «eliminar para mí»), para que la sincronía no devuelva la conversación si se le vuelve a agregar.
// No se usa al unir un contacto reinstalado con su NEXO ID nuevo: allí los archivos pasan al otro chat.
import { VAULT_MESSAGES_PREFIX, VAULT_OUTGOING_PREFIX, VAULT_TRANSFERS_PREFIX, _msgCache, _nativePlugin, _normId, _outgoingCache, _safeNativeCall, _transferCache, _withMsgLock, _withOutLock } from './vault_shared.js';
import { _deleteMessageFiles, _msgRetry, _noteGone, _persistTimers, _segs, _tombAdd, _unsaved, _wChain, vaultLoadMessages } from './vault_messages.js';
import { pendOlvida } from './vault_msgs_pend.js';
import { pendIdxNote } from './vault_pend_idx.js';
import { miosOlvida } from './vault_mios.js';
import { vaultBigxOlvida } from './vault_big.js';

var NX_RE = /^nx[0-9a-z]{8}$/;
// Archivos que llevan su NEXO ID y son solo suyos (los adjuntos se borran por su mensaje: los de un grupo también lo llevan en el nombre)
var SUYOS = ['nexo_prof_', 'nexo_psi_', 'nexo_status_', 'nexo_wp_c_', 'nexo_av_', 'nexo_avb_'];

function _borra(pl, f) { return _safeNativeCall(pl, 'deleteFile', { filename: f }).catch(function() {}); }

export function vaultOlvidaChat(nexoId) {
  var cid = _normId(nexoId), pl = _nativePlugin();
  if (!NX_RE.test(cid) || !pl) return Promise.resolve(false);
  return _withMsgLock(cid, async function() {
    var msgs = await vaultLoadMessages(cid);
    msgs.forEach(function(m) {
      var id = m.msgId || m.messageId;
      if (!id) return;
      _noteGone(id);
      if (!m.hidden) _tombAdd(cid, id, m);
      _deleteMessageFiles(m, id);
    });
    // nada de lo que esperaba a escribirse vuelve a crear los archivos
    var t = _persistTimers.get(cid); if (t) { clearTimeout(t); _persistTimers.delete(cid); }
    var r = _msgRetry.get(cid); if (r) { clearTimeout(r.timer); _msgRetry.delete(cid); }
    _unsaved.delete(cid); _msgCache.delete(cid);
    if (_wChain.has(cid)) await _wChain.get(cid);
    await pendOlvida(cid);
    r = _msgRetry.get(cid); if (r) { clearTimeout(r.timer); _msgRetry.delete(cid); }
    _unsaved.delete(cid); _msgCache.delete(cid); _segs.delete(cid);
    miosOlvida(cid);
    var l = await _safeNativeCall(pl, 'listFiles', {}).catch(function() { return null; }), pre = VAULT_MESSAGES_PREFIX + cid + '.', adj = new RegExp('^nexo_[a-z]+_msg.*_' + cid + '\\.'); // adj: un adjunto suyo de 1 a 1 sin mensaje (el chat no se pudo leer)
    var fs = ((l && l.files) || []).map(function(f) { return String((f && f.name) || f); }).filter(function(f) { return f.indexOf(pre) === 0 || adj.test(f); });
    [pre + 'json', pre + 'idx.json', pre + 'tail.json', pre + 'pend.json'].concat(SUYOS.map(function(p) { return p + cid + '.json'; }))
      .forEach(function(f) { if (fs.indexOf(f) < 0) fs.push(f); });
    await Promise.all(fs.map(function(f) { return _borra(pl, f); }));
    pendIdxNote(cid, []);
    return msgs.length;
  }).then(function(n) {
    return _withOutLock(cid, async function() {
      _outgoingCache.delete(cid); _transferCache.delete(cid);
      await Promise.all([_borra(pl, VAULT_OUTGOING_PREFIX + cid + '.json'), _borra(pl, VAULT_TRANSFERS_PREFIX + cid + '.json')]);
      await vaultBigxOlvida(cid);
      console.log('[VaultManager] ' + cid + ' eliminado: ' + n + ' mensaje(s) y sus archivos borrados'); // i18n-ok: registro
      return true;
    });
  });
}
